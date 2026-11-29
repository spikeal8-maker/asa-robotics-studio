"""Rebuild v5 display and manufacturing geometry from the preserved uploads.

The paired Fusion/OBJ groups are one plate. Manifold performs a real Boolean
union, not triangle concatenation. Originals are never edited. No source mesh
decimation is used. STL is millimetres, XY bed/Z up; the display is metres/Y up.

Requires numpy, trimesh, manifold3d, shapely, ezdxf and cadquery.
"""
from pathlib import Path
import base64
import hashlib
import json
import struct
from xml.sax.saxutils import escape

import cadquery as cq
import ezdxf
import manifold3d as manifold
import numpy as np
from shapely import union_all
from shapely.geometry import Polygon
from shapely.geometry.polygon import orient
import trimesh

ROOT = Path(__file__).resolve().parent
PLATE = np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]])
BRACKET = np.array([[0, 1, 0], [-1, 0, 0], [0, 0, 1]])
WHITE = '#f2f3f1'
MANUFACTURING_PRECISION_MM = 0.000001
validation = {}
laser_metadata = {}


def load_obj(filename):
    vertices, normals, groups, name = [], [], {}, 'default'
    for line in (ROOT / 'original' / filename).read_text().splitlines():
        row = line.split()
        if not row:
            continue
        if row[0] == 'v':
            vertices.append([float(x) for x in row[1:4]])
        elif row[0] == 'vn':
            normals.append([float(x) for x in row[1:4]])
        elif row[0] == 'g':
            name = row[1]
            groups[name] = []
        elif row[0] == 'f':
            pts = []
            for val in row[1:]:
                vals = val.split('/')
                pts.append((int(vals[0]) - 1, int(vals[2]) - 1 if len(vals) > 2 and vals[2] else None))
            for i in range(1, len(pts) - 1):
                groups[name].append([pts[0], pts[i], pts[i + 1]])
    return np.array(vertices), np.array(normals), groups


def obj_model(filename, selected, scale, matrix, name):
    verts, normals, groups = load_obj(filename)
    all_ids = sorted({a for g in selected for f in groups[g] for a, b in f})
    positioned = (verts @ matrix.T) * scale
    lo, hi = positioned[all_ids].min(0), positioned[all_ids].max(0)
    offset = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
    positioned -= offset
    parts = []
    for g in selected:
        ids, pv, pn, pi = {}, [], [], []
        for face in groups[g]:
            for v, n in face:
                key = (v, n)
                if key not in ids:
                    ids[key] = len(pv)
                    pv.append(positioned[v])
                    pn.append(normals[n] @ matrix.T if n is not None else [0, 1, 0])
                pi.append(ids[key])
        parts.append({'name': g, 'color': WHITE, 'positions': np.round(pv, 9).flatten().tolist(),
                      'normals': np.round(pn, 7).flatten().tolist(), 'indices': pi})
    return {'name': name, 'parts': parts, 'dimensions': np.round(hi - lo, 9).tolist(),
            'sourceKind': 'user-provided', 'sourceFile': filename, 'sourceGroups': selected,
            'sourceScaleMeters': scale, 'sourceMatrix': matrix.tolist(), 'sourceOffset': offset.tolist(),
            'geometryLevel': 'user-original-mesh', 'fabrication': True,
            'triangles': sum(len(p['indices']) // 3 for p in parts)}


def mesh_from_part(part):
    return trimesh.Trimesh(np.array(part['positions']).reshape(-1, 3) * 1000,
                           np.array(part['indices']).reshape(-1, 3), process=True)


def model_from_mesh(mesh, metadata, name):
    # Split vertex-normal patches at hard creases, without moving or reducing
    # triangles. Broad plate faces stay flat; circular holes stay smoothly lit.
    display = trimesh.graph.smooth_shade(mesh, angle=np.radians(35), facet_minarea=None)
    part = {'name': name, 'color': WHITE, 'positions': (display.vertices / 1000).round(9).flatten().tolist(),
            'normals': display.vertex_normals.round(7).flatten().tolist(), 'indices': display.faces.flatten().tolist()}
    return {**metadata, 'name': name, 'parts': [part],
            'dimensions': mesh.extents.__truediv__(1000).round(9).tolist(), 'triangles': len(mesh.faces)}


def validate_mesh(mesh, label):
    counts = np.bincount(mesh.edges_unique_inverse)
    report = {'watertight': bool(mesh.is_watertight), 'windingConsistent': bool(mesh.is_winding_consistent),
              'connectedBodies': len(mesh.split(only_watertight=False)), 'volumeMm3': float(mesh.volume),
              'triangles': len(mesh.faces), 'vertices': len(mesh.vertices),
              'allEdgesHaveTwoFaces': bool(np.all(counts == 2))}
    assert report['watertight'] and report['windingConsistent'], (label, report)
    assert report['connectedBodies'] == 1 and report['volumeMm3'] > 0, (label, report)
    assert report['allEdgesHaveTwoFaces'], (label, report)
    return report


def union_plate(model, key, flip=False):
    inputs = [mesh_from_part(p) for p in model['parts']]
    solids = []
    for mesh in inputs:
        validate_mesh(mesh, key + ' input')
        solid = manifold.Manifold(manifold.Mesh64(mesh.vertices, np.asarray(mesh.faces, dtype=np.uint64)))
        assert solid.status() == manifold.Error.NoError
        solids.append(solid)
    solid = solids[0]
    for other in solids[1:]:
        solid = solid + other
    assert solid.status() == manifold.Error.NoError and len(solid.decompose()) == 1
    out = solid.to_mesh64()
    mesh = trimesh.Trimesh(np.asarray(out.vert_properties)[:, :3], out.tri_verts, process=True)
    reference_volume = sum(m.volume for m in inputs)
    assert abs(mesh.volume - reference_volume) < 0.00001
    assert not np.any(np.all(np.abs(mesh.triangles[:, :, 0]) < 0.000001, axis=1)), 'internal seam face'
    if flip:
        # Proper rotation around scene Z preserves the nose (−Z) while moving
        # the 1-mm pockets to the underside. It also moves the switch to −X.
        rotation = np.eye(4)
        rotation[0, 0] = rotation[1, 1] = -1
        rotation[1, 3] = mesh.bounds[1, 1]
        mesh.apply_transform(rotation)
        model['assemblyTransform'] = {'rotationZDegrees': 180, 'translationYMm': float(rotation[1, 3]),
                                      'formula': 'x_new=-x_old; y_new=4mm-y_old; z_new=z_old'}
    report = validate_mesh(mesh, key)
    report.update({'inputVolumeMm3': float(reference_volume), 'volumeDifferenceMm3': float(mesh.volume - reference_volume),
                   'internalSeamFaces': 0, 'operation': 'Manifold Boolean union',
                   'originalGroups': model['sourceGroups'], 'noDecimation': True})
    validation[key] = report
    model['geometryLevel'] = 'user-original-boolean-union'
    model['manufacturingNote'] = ('Цельная пластина. STL сохраняет все отверстия и выемки. '
        'Акрил 4 мм: CUT_THROUGH — сквозная резка; POCKET_1MM — отдельная выборка 1 мм снизу. '
        'Один сквозной проход лазера не создаёт глухие выемки.' if flip else
        'Цельная пластина. STL и контуры акрила 3 мм сохраняют сквозные отверстия; масштаб 1:1, мм.')
    return model_from_mesh(mesh, model, model['name']), mesh


def stl_bytes(model):
    n = sum(len(p['indices']) // 3 for p in model['parts'])
    data = bytearray(b'ASA v5; millimetres; one solid; XY bed, Z up'.ljust(80, b' ') + struct.pack('<I', n))
    for p in model['parts']:
        v = np.array(p['positions']).reshape(-1, 3) * 1000
        v = v[:, [1, 2, 0]] if model.get('sourceGroups') == ['Body7'] else np.column_stack([v[:, 0], -v[:, 2], v[:, 1]])
        v[:, 2] -= v[:, 2].min()
        for face in np.array(p['indices']).reshape(-1, 3):
            a, b, c = v[face]
            normal = np.cross(b - a, c - a)
            length = np.linalg.norm(normal)
            normal = normal / length if length else np.zeros(3)
            data.extend(struct.pack('<12fH', *normal, *a, *b, *c, 0))
    return bytes(data)


def model_from_solid(shape, name):
    verts, faces = shape.tessellate(.10, .35)
    v = np.array([[p.x, p.z, -p.y] for p in verts])
    mesh = trimesh.Trimesh(v, np.array(faces), process=True)
    mesh.vertices -= np.array([(mesh.bounds[0, 0] + mesh.bounds[1, 0]) / 2, mesh.bounds[0, 1],
                               (mesh.bounds[0, 2] + mesh.bounds[1, 2]) / 2])
    return model_from_mesh(mesh, {'sourceKind': 'authored-adapter', 'geometryLevel': 'authored-fabrication', 'fabrication': True}, name), mesh


def projected_outline(mesh):
    triangles = [Polygon(t[:, [0, 2]]) for t in mesh.triangles]
    footprint = union_all([p for p in triangles if p.area > 1e-12], grid_size=MANUFACTURING_PRECISION_MM)
    assert footprint.geom_type == 'Polygon' and footprint.is_valid
    # Fixed-precision projection can leave numerical specks far below a micron.
    # Do not simplify any meaningful source contour or close an actual hole.
    holes = [r for r in footprint.interiors if Polygon(r).area > 1e-8]
    return orient(Polygon(footprint.exterior, holes), sign=1)


def pocket_regions(mesh):
    # In the assembled orientation the bottom is Y=0, pocket floors Y=1 mm.
    tri = mesh.triangles
    selected = np.all(np.abs(tri[:, :, 1] - 1) < 0.000001, axis=1)
    polys = [Polygon(t[:, [0, 2]]) for t in tri[selected]]
    geom = union_all([p for p in polys if p.area > 1e-8], grid_size=MANUFACTURING_PRECISION_MM)
    if geom.is_empty:
        return []
    regions = list(geom.geoms) if hasattr(geom, 'geoms') else [geom]
    return [orient(p, sign=1) for p in regions]


def write_laser(key, filename, mesh, has_pockets=False):
    footprint = projected_outline(mesh)
    pockets = pocket_regions(mesh) if has_pockets else []
    rings = [footprint.exterior, *footprint.interiors]
    doc = ezdxf.new('R2010', setup=False)
    doc.units = ezdxf.units.MM
    doc.header['$INSUNITS'] = 4
    doc.header['$MEASUREMENT'] = 1
    doc.header['$LUNITS'] = 2
    doc.header['$LUPREC'] = 6
    doc.layers.new('CUT_THROUGH', dxfattribs={'color': 7})
    doc.layers.new('POCKET_1MM', dxfattribs={'color': 1})
    doc.layers.new('NOTES_DO_NOT_CUT', dxfattribs={'color': 8, 'plot': 0})
    msp = doc.modelspace()
    for ring in rings:
        # Scene X/Z → manufacturing X/Y; this is the same view as the STL.
        msp.add_lwpolyline([(x, -z) for x, z in list(ring.coords)[:-1]], close=True, dxfattribs={'layer': 'CUT_THROUGH'})
    for pocket in pockets:
        for ring in [pocket.exterior, *pocket.interiors]:
            msp.add_lwpolyline([(x, -z) for x, z in list(ring.coords)[:-1]], close=True, dxfattribs={'layer': 'POCKET_1MM'})
    doc.set_modelspace_vport(height=mesh.extents[2] + 20, center=(0, 0))
    doc.saveas(ROOT / (filename + '.dxf'))
    xmin, zmin, xmax, zmax = footprint.bounds
    width, depth = xmax - xmin, zmax - zmin
    def paths(ring):
        pts = list(ring.coords)[:-1]
        return 'M ' + ' L '.join(f'{x:.6f} {z:.6f}' for x, z in pts) + ' Z'
    note = ('Контуры 1:1, мм. Чёрный CUT_THROUGH — сквозная резка. Красный POCKET_1MM — '
            'выборка глубиной 1 мм с нижней стороны, не сквозная резка. Толщина 4 мм.' if pockets else
            f'Контуры 1:1, мм. CUT_THROUGH — сквозная резка. Толщина {mesh.extents[1]:g} мм.')
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" '
           f'width="{width:.6f}mm" height="{depth:.6f}mm" viewBox="{xmin:.6f} {zmin:.6f} {width:.6f} {depth:.6f}">',
           f'<title>{escape(models[key]["name"])}</title><desc>{escape(note)}</desc>',
           '<g id="CUT_THROUGH" inkscape:groupmode="layer" inkscape:label="CUT_THROUGH" fill="none" stroke="#111111" stroke-width="0.1" stroke-linejoin="round">']
    svg += [f'<path d="{paths(ring)}"/>' for ring in rings]
    svg.append('</g>')
    if pockets:
        svg.append('<g id="POCKET_1MM" inkscape:groupmode="layer" inkscape:label="POCKET_1MM" fill="none" stroke="#c4383d" stroke-width="0.1" data-depth-mm="1" data-operation="pocket-bottom-not-through-cut">')
        svg += [f'<path d="{paths(ring)}"/>' for pocket in pockets for ring in [pocket.exterior, *pocket.interiors]]
        svg.append('</g>')
    svg.append('</svg>')
    (ROOT / (filename + '.svg')).write_text('\n'.join(svg) + '\n')
    laser_metadata[key] = {'units': 'mm', 'scale': '1:1', 'thicknessMm': float(mesh.extents[1]),
                           'throughContours': len(rings), 'throughHoles': len(footprint.interiors),
                           'pocketContours': len(pockets), 'pocketDepthMm': 1 if pockets else 0,
                           'pocketSide': 'underside' if pockets else None,
                           'operationLayers': ['CUT_THROUGH'] + (['POCKET_1MM'] if pockets else []),
                           'projectionPrecisionMm': MANUFACTURING_PRECISION_MM,
                           'contourMethod': 'orthographic material envelope of all source triangles; no curve simplification',
                           'note': note}


models = {
    'chassis-user-platform': obj_model('platform-parts.obj', ['korpus1', 'korpus2'], .01, PLATE, 'Цельная платформа Александра'),
    'chassis-user-oval': obj_model('oval-platform.obj', ['Body1', 'Body2'], .1, PLATE, 'Цельная овальная платформа 2WD'),
    'mount-user-tt': obj_model('platform-parts.obj', ['Body7'], .01, BRACKET, 'Кронштейн TT'),
    'caster-riser-user': obj_model('platform-parts.obj', ['stoika1'], .01, PLATE, 'Печатная стойка опоры 10 мм'),
}
meshes = {}
for key in ['chassis-user-platform', 'chassis-user-oval']:
    models[key], meshes[key] = union_plate(models[key], key, flip=key == 'chassis-user-platform')

frame_mounts = [[-.022, -.037536], [.022, -.037536], [-.02288604, .051], [.02288604, .051]]
oval_mounts = [[-.0408737, -.0560095], [.0408737, -.0560095], [-.045, .045], [.045, .045]]
width, depth, thick = 110, 130, 3
shape = cq.Workplane('XY').rect(width - 10, depth).extrude(thick).union(cq.Workplane('XY').rect(width, depth - 10).extrude(thick))
for x in [-50, 50]:
    for z in [-60, 60]:
        shape = shape.union(cq.Workplane('XY').center(x, z).circle(5).extrude(thick))
holes = [(float(x), float(z), 3.2) for x in range(-40, 41, 10) for z in range(-50, 51, 10)]
for x, z in frame_mounts + oval_mounts:
    holes = [h for h in holes if (h[0] - x * 1000) ** 2 + (h[1] + z * 1000) ** 2 > 4.8 ** 2]
    holes.append((x * 1000, -z * 1000, 3.5))
uno = [(-24.13, -20.32), (24.13, -20.32), (8.89, 31.75), (-19.05, 31.75)]
for x, z in uno:
    wx, wz = z, -x - 25
    holes = [h for h in holes if (h[0] - wx) ** 2 + (h[1] + wz) ** 2 > 4.8 ** 2]
    holes.append((wx, -wz, 3.2))
for x in [-18.5, 18.5]:
    for z in [-18.5, 18.5]:
        wz = z + 33
        holes = [h for h in holes if (h[0] - x) ** 2 + (h[1] + wz) ** 2 > 4.0 ** 2]
        holes.append((x, -wz, 3.2))
for x, z, diameter in holes:
    shape = shape.cut(cq.Workplane('XY').center(x, z).circle(diameter / 2).extrude(thick))
solid = shape.val()
models['topPlate-user'], meshes['topPlate-user'] = model_from_solid(solid, 'Монтажная пластина с сеткой отверстий')
models['topPlate-user']['mountingHoles'] = [{'center': [x * .001, 0, -z * .001], 'diameter': d * .001} for x, z, d in holes]
models['topPlate-user']['manufacturingNote'] = 'Монтажный переходник 110×130×3 мм с сеткой 10 мм и отверстиями под стойки обеих исходных платформ, Arduino Uno и L298N.'
cq.exporters.export(solid, str(ROOT / 'mounting-deck-110x130x3.step'))

# The same real 30×23-mm mounting pattern occurs in both rear platforms.
# This adapter is only for the smaller two-hole ball caster, not the 2942 fork.
adapter = cq.Workplane('XY').box(45, 40, 2, centered=(True, True, False)).edges('|Z').fillet(3)
adapter_holes = [(x, z, 3.2) for x in [-15, 15] for z in [-11.5, 11.5]] + [(-7.35, 0, 2.3), (7.35, 0, 2.3)]
for x, z, diameter in adapter_holes:
    adapter = adapter.cut(cq.Workplane('XY').center(x, z).circle(diameter / 2).extrude(2))
models['caster-adapter-v5'], meshes['caster-adapter-v5'] = model_from_solid(adapter.val(), 'Переходник шаровой опоры')
models['caster-adapter-v5']['mountingHoles'] = [{'center': [x * .001, 0, -z * .001], 'diameter': d * .001} for x, z, d in adapter_holes]
models['caster-adapter-v5']['manufacturingNote'] = '45×40×2 мм: четыре M3 на сетке 30×23 мм и два M2 с шагом 14,7 мм. Для шаровой опоры; установку и прочность проверить на своём экземпляре.'
cq.exporters.export(adapter.val(), str(ROOT / 'caster-adapter-45x40x2.step'))


def add_servo_adapter(key, size, assembly_z, cutout_z, supports, filename):
    width, depth = size
    # All values here are millimetres in scene X/Z; CadQuery XY uses −Z.
    part = cq.Workplane('XY').box(width, depth, 2, centered=(True, True, False)).edges('|Z').fillet(3)
    local_supports = [(x, z - assembly_z, 3.2) for x, z in supports]
    servo_holes = [(0, cutout_z - 9.7, 2.2), (0, cutout_z + 17.5, 2.2)]
    # At the adapter's mounting-ear plane the FULL 22.5-mm servo body passes
    # through. Its centre is 3.65 mm behind the narrower gearbox/lower opening.
    body_center_z = cutout_z + 3.65
    part = part.cut(cq.Workplane('XY').center(0, -body_center_z).rect(13, 23).extrude(2))
    for x, z, diameter in local_supports + servo_holes:
        part = part.cut(cq.Workplane('XY').center(x, -z).circle(diameter / 2).extrude(2))
    models[key], meshes[key] = model_from_solid(part.val(), 'Монтажная пластина SG90')
    models[key]['assemblyCenter'] = [0, 0, assembly_z * .001]
    models[key]['mountingHoles'] = [{'center': [x * .001, 0, z * .001], 'diameter': d * .001,
                                    'role': 'chassis' if i < 4 else 'servo'}
                                   for i, (x, z, d) in enumerate(local_supports + servo_holes)]
    models[key]['servoCutout'] = {'center': [0, 0, body_center_z * .001], 'size': [.013, .023], 'target': 'full-servo-body'}
    models[key]['servoBodyCenter'] = [0, 0, body_center_z * .001]
    models[key]['lowerPlatformOpeningCenter'] = [0, 0, cutout_z * .001]
    models[key]['standOffHeight'] = .003
    models[key]['manufacturingNote'] = (f'Переходник SG90 {width}×{depth}×2 мм на стойках 3 мм. '
        'Отверстие 13×23 мм пропускает корпус SG90 длиной 22,5 мм; уши сервопривода находятся на 5 мм выше основания. '
        'Ниже, через штатный вырез платформы, проходит узкая редукторная часть. '
        'Основание пользователя не изменяется; два отверстия Ø2,2 мм под уши и четыре Ø3,2 мм под крепление.')
    cq.exporters.export(part.val(), str(ROOT / (filename + '.step')))


add_servo_adapter('servo-adapter-user-v5', (50, 48), -52, -6,
                  [(-15, -64), (15, -64), (-22, -37.536), (22, -37.536)], 'servo-adapter-user-50x48x2')
add_servo_adapter('servo-adapter-oval-v5', (60, 50), -67.6566, -6.94515,
                  [(-25.7654, -86.6688), (25.7655, -86.6688), (-25.0486, -48.6444), (25.0487, -48.6444)],
                  'servo-adapter-oval-60x50x2')

filenames = {'chassis-user-platform': 'user-platform-200x138x4', 'chassis-user-oval': 'oval-platform-212x152x3',
             'mount-user-tt': 'user-tt-bracket', 'caster-riser-user': 'user-caster-spacer-10',
             'topPlate-user': 'mounting-deck-110x130x3', 'caster-adapter-v5': 'caster-adapter-45x40x2',
             'servo-adapter-user-v5': 'servo-adapter-user-50x48x2',
             'servo-adapter-oval-v5': 'servo-adapter-oval-60x50x2'}
files, manifest = {}, []
for key, model in models.items():
    filename = filenames[key] + '.stl'
    data = stl_bytes(model)
    (ROOT / filename).write_bytes(data)
    delivered = trimesh.load_mesh(ROOT / filename, process=True)
    delivery_report = validate_mesh(delivered, filename)
    validation.setdefault(key, dict(delivery_report))['stlRoundTrip'] = delivery_report
    files[key] = [{'filename': filename, 'mime': 'model/stl', 'base64': base64.b64encode(data).decode(),
                   'label': 'STL · целая деталь', 'description': 'Одно замкнутое тело. Миллиметры, масштаб 100%, XY — стол, Z вверх.'}]
    if key in meshes:
        write_laser(key, filenames[key], meshes[key], has_pockets=key == 'chassis-user-platform')
        for ext, mime in [('dxf', 'application/dxf'), ('svg', 'image/svg+xml')]:
            file = filenames[key] + '.' + ext
            files[key].append({'filename': file, 'mime': mime, 'content': (ROOT / file).read_text(),
                               'label': ext.upper() + ' · акрил 1:1', 'description': laser_metadata[key]['note']})
    manifest.append({k: v for k, v in model.items() if k != 'parts'} | {'id': key, 'downloadFile': filename,
                    'sha256': hashlib.sha256(data).hexdigest(), 'validation': validation[key],
                    'laser': laser_metadata.get(key)})

# Old separate-half exports were an incorrect manufacturing interpretation.
# Keep all seven uploaded originals; remove only our superseded derived files.
for old in ROOT.glob('*-half-*.stl'):
    old.unlink()

profiles = {
    'chassis-user-platform': {
        'width': .13811076, 'depth': .2, 'thickness': .004, 'track': .108, 'wheelZ': -.014105706,
        'mounts': frame_mounts, 'casterZ': .0825, 'meshAssemblyTransformApplied': True,
        'motorPockets': [{'center': [s * .030, .001, .0075], 'boundsXZ': [[min(s * .020, s * .040), -.024], [max(s * .020, s * .040), .039]], 'depth': .001} for s in [-1, 1]],
        'motorBracketSlots': [{'center': [s * .0185, .004, .00649429438], 'size': [.004, .01398502375]} for s in [-1, 1]],
        'servoCutout': {'center': [0, .004, -.058], 'size': [.013, .020], 'through': True},
        'powerSwitchCutout': {'center': [-.03325, .004, .06325], 'size': [.0095, .0145], 'through': True},
        'casterMounts': [[x, z] for x in [-.015, .015] for z in [.071, .094]],
        'sourceScaleNote': 'OBJ экспортирован в сантиметрах; STL в миллиметрах. Сцена в метрах. Основание повёрнуто вокруг Z на 180°: карманы снизу, перед −Z.'},
    'chassis-user-oval': {
        'width': .152, 'depth': .212, 'thickness': .003, 'track': .144, 'wheelZ': -.0257101,
        'mounts': oval_mounts, 'casterZ': .0885, 'meshAssemblyTransformApplied': False,
        'motorBracketSlots': [{'center': [s * .0275, .003, -.0051101], 'size': [.003, .0125]} for s in [-1, 1]],
        'powerSwitchCutout': {'center': [0, .003, .0024532], 'size': [.009, .0135], 'through': True},
        'casterMounts': [[x, z] for x in [-.015, .015] for z in [.077, .100]],
        'sourceScaleNote': 'Исходный STL имеет 21.2×15.2×0.3 числовых единиц. Принят типоразмер 212×152×3 мм (STL ×10; OBJ ×100 мм); физическим измерением масштаб не подтверждён.'}
}
aliases = {'topPlate-user-copy': ('chassis-user-platform', 'Верхняя копия авторской платформы'),
           'topPlate-oval-copy': ('chassis-user-oval', 'Верхняя копия овальной платформы')}
for alias, (base, name) in aliases.items():
    manifest.append({'id': alias, 'name': name, 'derivedFrom': base, 'sameGeometryAndFiles': True,
                     'downloadFiles': [f['filename'] for f in files[base]], 'orientation': 'same as the selected lower platform'})
for path in sorted((ROOT / 'original').iterdir()):
    manifest.append({'original': path.name, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()})

header = '/* Preserved user CAD, true whole-plate Boolean unions, millimetre fabrication files. See assets/user-chassis/README.md. */\n'
js = header + 'export const userChassisModels=' + json.dumps(models, separators=(',', ':'), ensure_ascii=False) + ';\n'
js += 'export const USER_CHASSIS_FILES=' + json.dumps(files, separators=(',', ':'), ensure_ascii=False) + ';\n'
js += 'export const CHASSIS_PROFILES=' + json.dumps(profiles, separators=(',', ':'), ensure_ascii=False) + ';\n'
for alias, (base, name) in aliases.items():
    js += f'userChassisModels[{json.dumps(alias)}]={{...userChassisModels[{json.dumps(base)}],name:{json.dumps(name, ensure_ascii=False)},derivedFrom:{json.dumps(base)}}};\n'
    js += f'USER_CHASSIS_FILES[{json.dumps(alias)}]=USER_CHASSIS_FILES[{json.dumps(base)}];\n'
(ROOT.parent.parent / 'src/user-chassis.js').write_text(js)
(ROOT / 'manifest.json').write_text(json.dumps({'formatVersion': 5, 'models': manifest, 'profiles': profiles,
    'laser': laser_metadata, 'originalsPreserved': True,
    'conversionLibraries': {'manifold3d': '3.5.5', 'trimesh': trimesh.__version__, 'cadquery': cq.__version__}}, indent=2, ensure_ascii=False) + '\n')
(ROOT / 'validation.json').write_text(json.dumps(validation, indent=2, ensure_ascii=False) + '\n')
print(json.dumps({'models': [(key, model['dimensions'], model['triangles']) for key, model in models.items()],
                  'laser': laser_metadata, 'moduleBytes': len(js.encode())}, ensure_ascii=False, indent=2))
