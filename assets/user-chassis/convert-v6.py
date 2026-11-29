"""Manufacturing revision 6, built from the preserved author CAD and v5 union.

The narrow author plate receives explicit mounting holes and the KCD1 window.
The wide derivative adds 5 mm of material per side without scaling holes.
Each variant's two decks use one solid/one set of files. The oval plate keeps its
separate v5 datum set; we do not silently force author coordinates onto it.
STL and STEP are in millimetres. Browser meshes use metres, Y up, front -Z.

Run with the same CadQuery / Manifold / trimesh dependencies as convert.py.
"""
from pathlib import Path
import base64
import contextlib
import copy
import gzip
import hashlib
import io
import json
import runpy
import subprocess
import xml.etree.ElementTree as ET

import cadquery as cq
import ezdxf
import manifold3d as manifold
import numpy as np
from shapely import union_all
from shapely.affinity import translate
from shapely.geometry import LineString, Point, Polygon, box
import trimesh

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent.parent
original_hashes = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in (ROOT / 'original').iterdir()}
with contextlib.redirect_stdout(io.StringIO()):
    v5 = runpy.run_path(str(ROOT / 'convert.py'))
models, meshes, files, profiles = [v5[k] for k in ('models', 'meshes', 'files', 'profiles')]
validate_mesh, model_from_mesh, stl_bytes, write_laser = [v5[k] for k in ('validate_mesh', 'model_from_mesh', 'stl_bytes', 'write_laser')]
validation, laser_metadata = v5['validation'], v5['laser_metadata']
contract = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
    "import {ASSEMBLY_V6 as a,controllerMountingHolesV6 as h,assemblyMountPointsV6 as m,AUTHOR_VARIANTS_V6 as v} from './src/assembly-layout-v6.js';"
    "console.log(JSON.stringify({assembly:a,unoDefault:h(false),unoAlternate:h(true),wideMounts:m('chassis-user-platform-wide'),variants:v}));"], cwd=REPO, text=True))
a = contract['assembly']
component_datums = json.loads((REPO / 'assets/cad/component-datums-v6.json').read_text())


def mm(points):
    return [[float(x) * 1000, float(z) * 1000] for x, z in points]


def to_manifold(mesh):
    solid = manifold.Manifold(manifold.Mesh64(np.asarray(mesh.vertices, dtype=np.float64), np.asarray(mesh.faces, dtype=np.uint64)))
    assert solid.status() == manifold.Error.NoError
    return solid


def from_manifold(solid):
    assert solid.status() == manifold.Error.NoError
    m = solid.to_mesh64()
    return trimesh.Trimesh(np.asarray(m.vert_properties)[:, :3], np.asarray(m.tri_verts), process=True)


def cut_cylinder(x, z, diameter, thickness):
    mesh = trimesh.creation.cylinder(diameter / 2, thickness + 4, sections=48)
    mesh.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, [1, 0, 0]))
    mesh.apply_translation([x, thickness / 2, z])
    return to_manifold(mesh)


def add_file(key, filename, label, description, mime=None):
    path = ROOT / filename
    mime = mime or {'.stl': 'model/stl', '.step': 'model/step', '.svg': 'image/svg+xml', '.dxf': 'application/dxf'}[path.suffix]
    entry = {'filename': filename, 'mime': mime, 'gzipBase64': base64.b64encode(gzip.compress(path.read_bytes(), mtime=0)).decode(),
             'label': label, 'description': description, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
    files.setdefault(key, []).append(entry)


# Read the already unified source solid. Existing holes, recesses and outer
# shape remain. Only the following reviewed material removals are made.
key = 'chassis-user-platform'
source_mesh = meshes[key].copy()
new_holes = []
for role, points, diameter in [
    ('L298N', a['driver']['holes'], 3.3),
    ('UNO_USB_LEFT', contract['unoDefault'], 3.3),
    ('UNO_USB_RIGHT', contract['unoAlternate'], 3.3),
    ('BATTERY_TRAY', a['battery']['holes'], 3.3),
    ('BREADBOARD_170', a['breadboard']['holes'], 2.4),
]:
    for index, (x, z) in enumerate(mm(points)):
        new_holes.append({'id': f'{role}_{index+1}', 'role': role, 'centerMm': [x, z], 'diameterMm': diameter})
cutout = {'id': 'KCD1', 'centerMm': [a['auxSwitch']['x'] * 1000, a['auxSwitch']['z'] * 1000],
          'sizeMm': [a['auxSwitch']['width'] * 1000, a['auxSwitch']['depth'] * 1000]}
footprint_before = v5['projected_outline'](source_mesh)
solid = to_manifold(source_mesh)
for h in new_holes:
    x, z = h['centerMm']
    assert footprint_before.contains(Point(x, z)), h
    assert footprint_before.boundary.distance(Point(x, z)) > h['diameterMm'] / 2 + .8, h
    solid = solid - cut_cylinder(x, z, h['diameterMm'], 4)
cx, cz = cutout['centerMm']; cw, cd = cutout['sizeMm']
window = trimesh.creation.box([cw, 8, cd]); window.apply_translation([cx, 2, cz])
solid = solid - to_manifold(window)
revised_mesh = from_manifold(solid)
report = validate_mesh(revised_mesh, 'v6 author plate')
report.update({'operation': 'v5 Boolean union minus named v6 mounting holes and KCD1 window',
               'sourceVolumeMm3': float(source_mesh.volume), 'materialRemovedMm3': float(source_mesh.volume-revised_mesh.volume),
               'addedRoundHoles': len(new_holes), 'newHoles': new_holes, 'newWindows': [cutout]})
validation[key] = report
models[key] = model_from_mesh(revised_mesh, models[key], 'Авторская платформа · две одинаковые детали v6')
models[key]['geometryLevel'] = 'user-original-union-with-reviewed-v6-mounting-holes'
models[key]['mountingHolesV6'] = [{'center': [h['centerMm'][0]/1000, 0, h['centerMm'][1]/1000], 'diameter': h['diameterMm']/1000,
                                'role': h['role'], 'through': True, 'axis': 'Y'} for h in new_holes]
models[key]['manufacturingNote'] = ('Цельная пластина v6, одинаковая для нижнего и верхнего яруса. Новые отверстия L298N, '
    'двух ориентаций Arduino Uno, держателя 18650 и макетной платы; отдельное окно KCD1. '
    'Исходные карманы глубиной 1 мм сохранены снизу. CUT_THROUGH — резка; POCKET_1MM — выборка глубины, не сквозной рез.')
meshes[key] = revised_mesh
profiles[key]['sourceMountsV5'] = profiles[key]['mounts']
profiles[key]['mounts'] = a['mounts']
profiles[key]['revision'] = 6
profiles[key]['newMountingHoles'] = models[key]['mountingHolesV6']
profiles[key]['auxSwitchCutout'] = {'center': [cx/1000, .004, cz/1000], 'size': [cw/1000, cd/1000], 'through': True}
profiles[key]['twoIdenticalDecks'] = True


def extrude_profile(poly, height):
    """Extrude an exact planar polygon in the scene X/Z frame, with Y up."""
    contours = [np.array([(x, -z) for x, z in list(r.coords)[:-1]])
                for r in [poly.exterior, *poly.interiors]]
    return manifold.CrossSection(contours, manifold.FillRule.EvenOdd).extrude(height).transform(
        [[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0]])


def widened_author_plate():
    """Move independent source loops rigidly; no CAD loop is scaled or split.

    The outline is divided at X=±11 mm. The unchanged central strip and the
    translated outer strips are joined by two real 5-mm material strips.
    Through holes and the four blind recesses are separate complete polygons.
    Fixed groups remain in their original coordinates, avoiding doubled holes
    and thin webs at old/new caster, servo and switch locations.
    """
    wide_key = 'chassis-user-platform-wide'
    side_shift = contract['variants'][wide_key]['sideShift'] * 1000
    split = 11.0
    assert side_shift == 5
    outer = Polygon(footprint_before.exterior)
    sections = [outer.intersection(box(-split, -200, split, 200))]
    for direction in [-1, 1]:
        part = outer.intersection(box(split, -200, 200, 200) if direction > 0 else box(-200, -200, -split, 200))
        sections.append(translate(part, xoff=direction * side_shift))
        section = outer.intersection(LineString([(direction * split, -200), (direction * split, 200)]))
        assert section.geom_type == 'LineString', section
        x0, x1 = sorted([direction * split, direction * (split + side_shift)])
        sections.append(box(x0, section.bounds[1], x1, section.bounds[3]))
    wide_outer = union_all(sections, grid_size=.000001)
    assert wide_outer.geom_type == 'Polygon' and wide_outer.is_valid
    fixed = [(x, z) for x in [-15, 15] for z in [71, 94, -64, -94]]
    fixed += [(x, -37.536) for x in [-22, 22]]
    fixed += [(x, 51) for x in [-22.88604, 22.88604]]
    fixed += [(-33.25, 63.25)]  # KCD11 keeps its original cutout and location.
    holes, movements = [], []
    for index, ring in enumerate(footprint_before.interiors):
        polygon = Polygon(ring)
        x, z = polygon.centroid.x, polygon.centroid.y
        keep = abs(x) <= split or any(np.hypot(x-fx, z-fz) < .0001 for fx, fz in fixed)
        shift = 0 if keep else np.sign(x) * side_shift
        moved = translate(polygon, xoff=shift)
        assert abs(moved.area-polygon.area) < .000001
        assert wide_outer.contains(moved)
        holes.append(moved)
        movements.append({'sourceLoop': index, 'sourceCentreMm': [x, z],
            'targetCentreMm': [x+shift, z], 'translationXMm': shift,
            'areaMm2': float(polygon.area), 'geometryPreserved': True,
            'fixedCentralOrAccessoryPattern': bool(keep)})
    profile = wide_outer.difference(union_all(holes, grid_size=.000001))
    assert profile.geom_type == 'Polygon' and profile.is_valid
    assert len(profile.interiors) == len(footprint_before.interiors)
    solid = extrude_profile(profile, 4)
    pockets = []
    for original in v5['pocket_regions'](source_mesh):
        shift = np.sign(original.centroid.x) * side_shift
        pocket = translate(original, xoff=shift)
        solid = solid - extrude_profile(pocket, 1)
        pockets.append({'sourceBoundsMm': list(original.bounds), 'targetBoundsMm': list(pocket.bounds),
                        'translationXMm': shift, 'depthMm': 1,
                        'areaPreservedMm2': float(original.area)})
    for h in new_holes:
        x, z = h['centerMm']
        assert profile.contains(Point(x, z)), h
        assert profile.boundary.distance(Point(x, z)) > h['diameterMm']/2 + .8, h
        solid = solid - cut_cylinder(x, z, h['diameterMm'], 4)
    window = trimesh.creation.box([cw, 8, cd]); window.apply_translation([cx, 2, cz])
    solid = solid - to_manifold(window)
    # Intersections of independently projected pocket/slot loops can differ
    # below a float32 STL unit. Remove only sub-0.00001-mm slivers before
    # serialization, preserving every physical edge and all mounting contours.
    solid = solid.simplify(.00001)
    mesh = from_manifold(solid)
    # Match the actual browser/STL quantization before topology checks. Keep
    # one original coordinate for coincident float32 vertices, then discard
    # only faces whose vertices became identical. No physical face is filled.
    export_vertices = (mesh.vertices / 1000).round(9) * 1000
    _, representatives, inverse = np.unique(export_vertices.astype(np.float32),
                                            axis=0, return_index=True, return_inverse=True)
    mesh = trimesh.Trimesh(export_vertices[representatives], inverse[mesh.faces], process=False)
    before_faces = len(mesh.faces)
    mesh.update_faces(mesh.nondegenerate_faces())
    mesh.update_faces(mesh.unique_faces())
    mesh.remove_unreferenced_vertices()
    serialization_degenerates = before_faces - len(mesh.faces)
    assert np.allclose(mesh.extents, [source_mesh.extents[0]+10, 4, 200], atol=.000001)
    report = validate_mesh(mesh, 'v6 wide author plate')
    report.update({'operation': 'independent source-profile loops, rigid side translation and two 5-mm added strips; no scaling',
                   'sourceWidthMm': float(source_mesh.extents[0]), 'widthMm': float(mesh.extents[0]),
                   'addedWidthMm': 10, 'unchangedCentralStripWidthMm': 22,
                   'stlNumericalRepairToleranceMm': .00001,
                   'removedCollapsedSerializationFaces': serialization_degenerates,
                   'sourceThroughLoops': movements, 'pockets': pockets,
                   'newHoles': new_holes, 'newWindows': [cutout]})
    validation[wide_key] = report
    models[wide_key] = model_from_mesh(mesh, copy.deepcopy(models['chassis-user-platform']),
                                     'Авторская платформа · 148 мм · две одинаковые детали v6')
    models[wide_key]['geometryLevel'] = 'user-original-profile-widened-10mm-with-reviewed-v6-mounting-holes'
    models[wide_key]['derivedFrom'] = 'chassis-user-platform'
    models[wide_key]['widthIncreaseMm'] = 10
    models[wide_key]['sideTranslationMm'] = 5
    models[wide_key]['manufacturingNote'] = (
        'Цельная платформа 148,11×200×4 мм. Оба яруса из одного файла. Добавлено по 5 мм материала с каждой стороны; '
        'моторные пазы, карманы, парные датчики линии и четыре межъярусные стойки смещены на 5 мм наружу без изменения размеров. '
        'Отверстия L298N, Uno, батареи, макетки, SG90, дальномера, задней опоры и обоих выключателей остаются в прежних координатах. '
        'Это новая пластина: досверливанием старую 138,11-мм пластину расширить нельзя. '
        'Карманы 1 мм снизу требуют отдельной обработки; плоская лазерная резка не воспроизводит их.')
    meshes[wide_key] = mesh
    profiles[wide_key] = copy.deepcopy(profiles['chassis-user-platform'])
    profiles[wide_key]['mounts'] = contract['wideMounts']
    profiles[wide_key]['widthIncrease'] = .010
    profiles[wide_key]['sideShift'] = .005
    profiles[wide_key]['width'] = float(mesh.extents[0]) / 1000
    profiles[wide_key]['track'] += .010
    for pocket in profiles[wide_key]['motorPockets']:
        shift = np.sign(pocket['center'][0]) * .005
        pocket['center'][0] += shift
        for bound in pocket['boundsXZ']: bound[0] += shift
    for slot in profiles[wide_key]['motorBracketSlots']:
        slot['center'][0] += np.sign(slot['center'][0]) * .005
    profiles[wide_key]['derivedFrom'] = 'chassis-user-platform'
    return wide_key, mesh, report


wide_key, wide_mesh, wide_report = widened_author_plate()


def exact_cq_model(part, name, mounting_holes=None, note='', **metadata):
    """Keep declared local origin; assembly compensates preview normalization."""
    verts, faces = part.tessellate(.08, .35)
    mesh = trimesh.Trimesh(np.array([[p.x, p.z, -p.y] for p in verts]), np.array(faces), process=True)
    model = model_from_mesh(mesh, {'sourceKind': 'authored-adapter', 'geometryLevel': 'authored-fabrication', 'fabrication': True,
         'mountingHoles': mounting_holes or [], 'manufacturingNote': note, **metadata}, name)
    return model, mesh


new_parts = {}


def register_part(key, filename, part, name, holes=None, note='', laser=False, **metadata):
    models[key], meshes[key] = exact_cq_model(part.val() if hasattr(part, 'val') else part, name, holes, note, **metadata)
    new_parts[key] = {'filename': filename, 'laser': laser}
    cq.exporters.export(part, str(ROOT / (filename + '.step')))


def hole_meta(x, y, z, diameter, role, axis='Y'):
    return {'center': [x/1000, y/1000, z/1000], 'diameter': diameter/1000, 'axis': axis, 'through': True, 'role': role}


def printable_tube(key, filename, height, name, note):
    p = cq.Workplane('XY').polygon(6, 7).extrude(height).cut(cq.Workplane('XY').circle(1.65).extrude(height))
    register_part(key, filename, p, name, [hole_meta(0, height/2, 0, 3.3, 'M3')], note,
                  printQuantity=1, boreType='M3-through-no-thread', nominalHeight=height/1000)


printable_tube('line-spacer-v6', 'line-sensor-spacer-30', 30, 'Проставка датчика линии · 30 мм',
    'Под колёса 65 мм: одна проставка на каждый модуль, сквозное отверстие 3,3 мм под M3. Оптический элемент около 5 мм над полем. Не нарезанная резьба.')
printable_tube('line-spacer-small-v6', 'line-sensor-spacer-27p1', 27.1, 'Проставка датчика линии · 27,1 мм',
    'Под выбранную компоновку с колёсами 59,8 мм. Сквозное отверстие 3,3 мм под M3, одна на каждый модуль.')
printable_tube('servo-spacer-5-v6', 'servo-spacer-5', 5, 'Проставка крепления SG90 · 5 мм',
    'Четыре проставки между нижней стороной выбранной платформы и переходником SG90. Под длинные болты M3; вал сервопривода направлен вверх.')
printable_tube('range-drop-hanger-v6', 'range-hanger-spacer-27', 27, 'Подвес дальномера · проставка 27 мм',
    'Две проставки с болтами M3×40: L-кронштейн находится на 30 мм ниже верхней пластины (27 мм проставка + 3 мм основание кронштейна).')
printable_tube('board-spacer-3-v6', 'board-spacer-3', 3, 'Проставка платы · 3 мм',
    'Четыре опоры под L298N. Сквозной M3; нужны отдельные болты и гайки.')
printable_tube('board-spacer-6-v6', 'board-spacer-6', 6, 'Проставка платы · 6 мм',
    'Четыре опоры под Arduino Uno. Сквозной M3; нужны отдельные болты и гайки.')
printable_tube('range-base-spacer10-v6', 'range-base-spacer-10', 10, 'Проставка основания дальномера · 10 мм',
    'Две проставки под основание L-кронштейна на верхнем ярусе. Оставляют место для вывода штырьков и разъёмов под платой.')
printable_tube('range-breadboard-spacer39-v6', 'range-breadboard-spacer-39', 39, 'Подвес макетки дальномера · 39 мм',
    'Две проставки между дном верхнего яруса и верхом основания 3,2 мм ложемента дальномера на макетке. Болты M3×50.')
for suffix, bore, outer in [('m2',2.3,4.5),('m3',3.3,6.5)]:
    p=cq.Workplane('XY').circle(outer/2).circle(bore/2).extrude(2)
    register_part('range-sensor-spacer2-'+suffix+'-v6','range-sensor-spacer-2-'+suffix,p,'Проставка платы дальномера · 2 мм · '+suffix.upper(),
        [hole_meta(0,1,0,bore,suffix.upper())],'Две проставки между задней стороной PCB и стенкой L-кронштейна. Сквозное отверстие; можно заменить подходящими покупными шайбами.',nominalHeight=.002)


def tray(key, filename, width, depth, floor, kind, holes, label):
    # The cell/board rests on the full floor. The external rails keep it from
    # sliding; cable-tie slots are open paths, not unsupported decorative mesh.
    clearance = .5 if kind == 'battery' else .4
    inner_w, inner_d = width+clearance, depth+clearance
    outer_w, outer_d = inner_w+4, inner_d+4
    p = cq.Workplane('XY').box(outer_w, outer_d, floor, centered=(True, True, False)).edges('|Z').fillet(2)
    wall_h = 6 if kind == 'battery' else 4
    for side in [-1, 1]:
        wall = cq.Workplane('XY').box(2, inner_d, wall_h, centered=(True, True, False)).translate((side*(inner_w/2+1), 0, floor))
        p = p.union(wall)
        end = cq.Workplane('XY').box(outer_w, 2, wall_h, centered=(True, True, False)).translate((0, side*(inner_d/2+1), floor))
        p = p.union(end)
    for hx, hz, diameter in holes:
        p = p.cut(cq.Workplane('XY').center(hx, -hz).circle(diameter/2).extrude(floor))
        if kind == 'battery':
            p = p.cut(cq.Workplane('XY').workplane(offset=floor-2).center(hx, -hz).circle(3.2).extrude(2.1))
    if kind == 'battery':
        # Lift the purchased holder clear of the transverse tie runs. The
        # support pads avoid both the recessed bolt heads and the tie lanes.
        pad_z = 28 if depth > 60 else 21
        for x in [-10,10]:
            for z in [-pad_z,pad_z]:
                p=p.union(cq.Workplane('XY').workplane(offset=floor).center(x,-z).circle(2.5).extrude(2))
        # Two ties run across the held part. Each slit remains surrounded by
        # material; the floor is one connected solid after Boolean subtraction.
        for x in [-inner_w/2-1, inner_w/2+1]:
            for y in [-inner_d*.28, inner_d*.28]:
                p = p.cut(cq.Workplane('XY').box(4, 3.5, 1.5, centered=True).translate((x, y, floor+1.5)))
    note = (f'Ложемент под корпус {width:g}×{depth:g} мм, зазор {clearance:g} мм по габариту. '
        + ('Четыре M3 с низкими головками: цековки Ø6,4 глубиной 2 мм; головка должна быть ниже опорной поверхности. Четыре площадки высотой 2 мм оставляют проход для двух кабельных стяжек под держателем. Для снятия элементов стяжки необходимо ослабить или срезать.' if kind == 'battery' else
           'Два M2×20 проходят через штатные отверстия макетной платы, ложемент и платформу. Используйте гайки и широкие шайбы. Модель под плату с отверстиями 40,6 мм между центрами.'))
    register_part(key, filename, p, label, [hole_meta(x, 0, z, d, 'plate') for x,z,d in holes], note,
                  retainedPartEnvelope=[width/1000, depth/1000], floorThickness=floor/1000,
                  retainedPartLift=.002 if kind=='battery' else 0,
                  tieLanes=[{'z':s*inner_d*.28/1000,'y':(floor+1.5)/1000,'clearWidth':.0035,'clearHeight':.0015,'strapWidth':.003,'strapThickness':.0005} for s in [-1,1]] if kind=='battery' else [],
                  counterbore={'diameter': .0064, 'depth': .002} if kind == 'battery' else None)


tray('battery-tray-18650-v6', 'battery-tray-2x18650-v6', 41, 76, 3.2, 'battery',
     [(x,z,3.3) for x in [-10,10] for z in [-8,8]], 'Ложемент держателя 2 × 18650')
tray('pp3-tray-v6', 'battery-tray-pp3-v6', 30.5, 55, 3.2, 'battery',
     [(x,z,3.3) for x in [-10,10] for z in [-8,8]], 'Ложемент держателя «Крона»')
tray('breadboard-tray-170-v6', 'breadboard-tray-170-v6', 35, 47, 2, 'breadboard',
     [(0,z,2.4) for z in [-20.3,20.3]], 'Ложемент макетной платы · 170 контактов')


def range_bracket(sensor_id, key, filename, name):
    datums = component_datums[sensor_id]
    holes = datums['holes']
    board_back = 6.0 if sensor_id == 'sensor-hcsr04' else 6.6
    front = board_back + 2
    # Local frame is exactly the sensor root. The base is behind the dangling
    # pin row; side gussets are behind the PCB and clear both base bolts.
    p = cq.Workplane('XY').box(52, 14, 3, centered=(True, True, False)).translate((0, -15, 0)).edges('|Z').fillet(2)
    wall = cq.Workplane('XZ').rect(49, 27).extrude(3).translate((0, -front, 15.5))
    p = p.union(wall)
    for x in [-7.5,7.5]:
        rib = cq.Workplane('YZ').polyline([(-front-3, 3),(-21,3),(-front-3,14)]).close().extrude(2).translate((x-1,0,0))
        p = p.union(rib)
    meta = []
    for x in [-15,15]:
        p = p.cut(cq.Workplane('XY').center(x,-15).circle(1.65).extrude(3))
        meta.append(hole_meta(x,0,15,3.3,'plate'))
    for h in holes:
        x,y,z=h['center']; diameter = 2.3 if sensor_id=='sensor-hcsr04' else 3.3
        drill = cq.Workplane('XZ').center(x,y).circle(diameter/2).extrude(20).translate((0, -front+5, 0))
        p = p.cut(drill)
        meta.append(hole_meta(x,y,front+1.5,diameter,'sensor','Z'))
    note = ('Печатный L-кронштейн, основание 52×14×3 мм. Два M3 на шаге 30 мм крепят его к платформе; '
            + ('два диагональных M2' if sensor_id=='sensor-hcsr04' else 'два диагональных M3')
            + ' крепят плату дальномера. Между платой и стенкой нужны проставки 2 мм. '
              'Внизу оставлен проход для выводов. Крепёж не входит в STL.')
    register_part(key, filename, p, name, meta, note, mountingReference='sensor-local',
                  sensorId=sensor_id, sensorBackZ=board_back/1000, boardGap=.002,
                  platformAnchor=[0,0,.015], platformPattern=[[-.015,.015],[.015,.015]])


range_bracket('sensor-hcsr04','range-bracket-hcsr04-v6','range-bracket-hcsr04-v6','Кронштейн дальномера HC-SR04')
range_bracket('sensor-ping3','range-bracket-ping-v6','range-bracket-ping-v6','Кронштейн дальномера PING)))')


def range_breadboard_tray(sensor_id, centre_x, centre_z):
    # A horizontal 170-point breadboard, rotated 90 degrees, receives the
    # purchased module's downward header. The model's pins enter by 3 mm.
    iw,idepth,floor=47.5,35.5,3.2
    ow,od=iw+4,idepth+4
    p=cq.Workplane('XY').box(ow,od,floor,centered=(True,True,False)).edges('|Z').fillet(2).translate((centre_x,-centre_z,0))
    for side in [-1,1]:
        p=p.union(cq.Workplane('XY').box(2,idepth,4,centered=(True,True,False)).translate((centre_x+side*(iw/2+1),-centre_z,floor)))
        p=p.union(cq.Workplane('XY').box(ow,2,4,centered=(True,True,False)).translate((centre_x,-centre_z+side*(idepth/2+1),floor)))
    holes=[]
    for x in [-15,15]:
        p=p.cut(cq.Workplane('XY').center(x,-20).circle(1.65).extrude(floor))
        p=p.cut(cq.Workplane('XY').workplane(offset=floor-2).center(x,-20).circle(3.2).extrude(2.1))
        holes.append(hole_meta(x,0,20,3.3,'plate'))
    suffix='hcsr04' if sensor_id=='sensor-hcsr04' else 'ping'
    register_part('range-breadboard-holder-'+suffix+'-v6','range-breadboard-holder-'+suffix+'-v6',p,
        'Ложемент макетки дальномера · '+('HC-SR04' if suffix=='hcsr04' else 'PING)))'),holes,
        'Макетка 170 контактов лежит горизонтально в ложементе, модуль вставляется штырьками сверху. Два утопленных M3 крепят основание к платформе; по отверстиям макетки корпус дополнительно фиксируется или используется стяжка. Фактическую длину штырьков и зацепление контактов проверить на купленном модуле.',
        mountingReference='sensor-local',floorThickness=.0032,sensorId=sensor_id,
        breadboardCenter=[centre_x/1000,.0032,centre_z/1000],breadboardRotation=np.pi/2,
        sensorLift=.0102,pinInsertion=.003,platformPattern=[[-.015,.020],[.015,.020]])


range_breadboard_tray('sensor-hcsr04',1.27,10.61)
range_breadboard_tray('sensor-ping3',0,10.21)

# The bought SG90 horn supplies the spline and shaft screw. The printable arm
# only has ordinary clearance holes; a decorative printed spline is avoided.
arm=cq.Workplane('XY').box(8,70,3,centered=(True,True,False)).translate((0,35,0))
for y in [0,70]: arm=arm.union(cq.Workplane('XY').center(0,y).circle(4).extrude(3))
arm_holes=[]
for distance in [0,8,16,28,42,56,66]:
    arm=arm.cut(cq.Workplane('XY').center(0,distance).circle(1.1).extrude(3))
    arm_holes.append(hole_meta(0,0,-distance,2.2,'horn' if distance<=16 else 'accessory'))
register_part('pusher-arm-v6','pusher-arm-70-v6',arm,'Толкатель · одиночная планка 70 мм',arm_holes,
    'Планка 78×8×3 мм, рабочее расстояние между центрами крайних закруглений 70 мм. Центральное отверстие под крепление на покупной качалке SG90; дополнительные Ø2,2 мм на расстояниях 8 и 16 мм нужно сопоставить с конкретной качалкой. Шлицевая часть и качалка покупные; отверстия варианта качалки можно досверлить. Без переднего бампера.',
    mountingReference='servo-pivot',pivot=[0,0,0],armCentreLength=.070,boughtServoHorn=True)


def drilling_template():
    """Registration outline + ONLY new drilling/cutting features, mm 1:1."""
    outer=v5['projected_outline'](source_mesh).exterior
    d=ezdxf.new('R2010'); d.units=ezdxf.units.MM; d.header['$INSUNITS']=4
    for name,color in [('REFERENCE_DO_NOT_CUT',8),('NEW_HOLES_M3',5),('NEW_HOLES_M2',3),('NEW_WINDOW_KCD1',1)]:
        d.layers.new(name,dxfattribs={'color':color})
    m=d.modelspace();m.add_lwpolyline([(x,-z) for x,z in list(outer.coords)[:-1]],close=True,dxfattribs={'layer':'REFERENCE_DO_NOT_CUT'})
    for h in new_holes:
        x,z=h['centerMm'];layer='NEW_HOLES_M2' if h['diameterMm']<3 else 'NEW_HOLES_M3'
        m.add_circle((x,-z),h['diameterMm']/2,dxfattribs={'layer':layer})
    m.add_lwpolyline([(cx-cw/2,-cz-cd/2),(cx+cw/2,-cz-cd/2),(cx+cw/2,-cz+cd/2),(cx-cw/2,-cz+cd/2)],close=True,dxfattribs={'layer':'NEW_WINDOW_KCD1'})
    d.saveas(ROOT/'user-platform-drilling-v6.dxf')
    path='M '+' L '.join(f'{x:.6f} {z:.6f}' for x,z in list(outer.coords)[:-1])+' Z'
    xmin,zmin,xmax,zmax=outer.bounds
    svg=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{xmax-xmin:.6f}mm" height="{zmax-zmin:.6f}mm" viewBox="{xmin} {zmin} {xmax-xmin} {zmax-zmin}">',
         '<title>Шаблон новых отверстий v6 · 1:1 мм</title>',
         '<desc>Печатать без подгонки. Серый внешний контур только для совмещения. Синие окружности Ø3,3 мм, зелёные Ø2,4 мм; красный прямоугольник 13,2×19,2 мм под KCD1. Совместить обе пластины по исходным отверстиям и проверить размер контрольного отрезка 20 мм.</desc>',
         f'<g id="REFERENCE_DO_NOT_CUT" fill="none" stroke="#a0a8b0" stroke-width="0.15"><path d="{path}"/></g>',
         '<g fill="none" stroke-width="0.15">']
    for h in new_holes:
        x,z=h['centerMm'];color='#087746' if h['diameterMm']<3 else '#245bc4'
        svg += [f'<circle cx="{x}" cy="{z}" r="{h["diameterMm"]/2}" stroke="{color}"/>',
                f'<path d="M {x-2.4} {z} h 4.8 M {x} {z-2.4} v 4.8" stroke="{color}"/>']
    svg += [f'<rect x="{cx-cw/2}" y="{cz-cd/2}" width="{cw}" height="{cd}" stroke="#bb3545"/>',
            '</g><g fill="none" stroke="#333" stroke-width="0.2"><path d="M -10 61 H 10 M -10 59 V 63 M 10 59 V 63"/></g>',
            '<text x="0" y="58" text-anchor="middle" font-size="3" font-family="sans-serif">20 mm</text></svg>']
    (ROOT/'user-platform-drilling-v6.svg').write_text('\n'.join(svg)+'\n')


drilling_template()

# Write all geometry and compressed download data once, including v5 retained
# parts. Compression does not change the delivered CAD bytes.
filenames = dict(v5['filenames'])
filenames['chassis-user-platform-wide'] = 'user-platform-200x148x4-v6'
filenames.update({k:v['filename'] for k,v in new_parts.items()})
files.clear()
for key,model in models.items():
    filename=filenames[key]
    data=stl_bytes(model)
    data=b'ASA v6; millimetres; one solid; XY bed, Z up'.ljust(80,b' ')+data[80:]
    (ROOT/(filename+'.stl')).write_bytes(data)
    readback=trimesh.load_mesh(ROOT/(filename+'.stl'),process=True)
    validation.setdefault(key,{}).update({'stlRoundTrip':validate_mesh(readback,filename)})
    add_file(key,filename+'.stl','STL · целая деталь','Одно замкнутое тело. Миллиметры, масштаб 100%, XY — стол, Z вверх.')
    # Only planar cut parts get a laser projection. A projection of a 3D holder
    # would erase walls and is deliberately not advertised as fabrication CAD.
    if key in meshes and (key not in new_parts or new_parts[key]['laser']):
        write_laser(key,filename,meshes[key],has_pockets=key in ['chassis-user-platform','chassis-user-platform-wide'])
        for ext in ['dxf','svg']:
            add_file(key,filename+'.'+ext,ext.upper()+' · акрил 1:1',laser_metadata[key]['note'])
    step=ROOT/(filename+'.step')
    if step.exists(): add_file(key,step.name,'STEP · редактируемая деталь','Твердотельная модель, миллиметры. Для изменения в CAD; крепёж покупается отдельно.')
for ext in ['svg','dxf']:
    add_file('chassis-user-platform','user-platform-drilling-v6.'+ext,ext.upper()+' · новые отверстия 1:1',
             'Шаблон для уже изготовленной пластины: только новые отверстия и окно KCD1. Серый внешний контур — совмещение, не резка.')

# Reuse the actual v5 adapter solid, now mounted below a plate with the servo
# upright. The full-body opening and the four plate holes are unchanged in X/Z.
aliases={k:v for k,v in v5['aliases'].items()}
aliases.update({'topPlate-user-wide-copy':('chassis-user-platform-wide','Верхняя копия авторской платформы · 148 мм'),
                'servo-adapter-user-v6':('servo-adapter-user-v5','Нижнее крепление SG90 · авторская платформа'),
                'servo-adapter-oval-v6':('servo-adapter-oval-v5','Нижнее крепление SG90 · овальная платформа')})
for base in ['servo-adapter-user-v5','servo-adapter-oval-v5']:
    models[base]['manufacturingNote']='Переходник SG90 устанавливается снизу выбранной пластины на четырёх проставках 5 мм. Вал смотрит вверх через штатное окно. Полный корпус проходит отверстие 13×23 мм переходника; исходное окно платформы пропускает редукторную часть.'
    models[base]['standOffHeight']=.005

mount_files={
    'controller-uno':['board-spacer-6-v6'], 'driver-l298n':['board-spacer-3-v6'],
    'battery-2x18650':['battery-tray-18650-v6'], 'battery-holder-9v-open':['pp3-tray-v6'],
    'breadboard-mini170':['breadboard-tray-170-v6'],
    'sensor-hcsr04':['range-bracket-hcsr04-v6','range-sensor-spacer2-m2-v6','range-base-spacer10-v6','range-drop-hanger-v6','range-breadboard-holder-hcsr04-v6','range-breadboard-spacer39-v6'],
    'sensor-ping3':['range-bracket-ping-v6','range-sensor-spacer2-m3-v6','range-base-spacer10-v6','range-drop-hanger-v6','range-breadboard-holder-ping-v6','range-breadboard-spacer39-v6'],
    'lineSensor-tcrt5000':['line-spacer-v6','line-spacer-small-v6'],
    'servo-sg90':['servo-spacer-5-v6','pusher-arm-v6'], 'caster-swivel-21':['caster-riser-user'],
}

# Exact ray paths through all newly introduced holes; nearby material remains.
hole_reports=[]
for chassis_id, mesh in [('chassis-user-platform', revised_mesh), ('chassis-user-platform-wide', wide_mesh)]:
    for h in new_holes:
        x,z=h['centerMm'];r=h['diameterMm']/2
        empty=not len(mesh.ray.intersects_location([[x,-1,z]],[[0,1,0]])[0])
        material=len(mesh.ray.intersects_location([[x+r+.35,-1,z]],[[0,1,0]])[0])>0
        assert empty and material,(chassis_id,h,empty,material)
        hole_reports.append({**h,'chassisId':chassis_id,'centreRayClear':empty,'adjacentMaterialRayHits':material})
assert len(new_holes)==18
assert original_hashes=={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (ROOT/'original').iterdir()}

manifest={'formatVersion':6,'models':[], 'profiles':profiles,'laser':laser_metadata,
    'originalsPreserved':True, 'originalSha256':original_hashes,'newAuthorPlateHoles':new_holes,'newAuthorPlateWindows':[cutout],
    'assemblyContract':'src/assembly-layout-v6.js','mountFileMap':mount_files,
    'authorWideRevision': {'id':'chassis-user-platform-wide','file':'user-platform-200x148x4-v6',
        'preservedNarrowId':'chassis-user-platform','addedWidthMm':10,'sideTranslationMm':5,
        'sourceThroughLoops':wide_report['sourceThroughLoops'],'pockets':wide_report['pockets'],
        'newPlateRequired':True,'notADrillingUpgrade':True}}
for key,model in models.items():
    manifest['models'].append({k:v for k,v in model.items() if k!='parts'}|{'id':key,'downloadFiles':[{k:v for k,v in f.items() if k not in ['gzipBase64','base64','content']} for f in files[key]],'validation':validation[key]})
for alias,(base,name) in aliases.items():manifest['models'].append({'id':alias,'name':name,'derivedFrom':base,'sameGeometryAndFiles':True})

header='/* User CAD and v6 manufacturing models; all files are gzip encoded losslessly. See assets/user-chassis/README.md. */\n'
js=header+'export const userChassisModels='+json.dumps(models,separators=(',',':'),ensure_ascii=False)+';\n'
js+='export const USER_CHASSIS_FILES='+json.dumps(files,separators=(',',':'),ensure_ascii=False)+';\n'
js+='export const CHASSIS_PROFILES='+json.dumps(profiles,separators=(',',':'),ensure_ascii=False)+';\n'
js+='export const MOUNT_FILES_V6='+json.dumps(mount_files,separators=(',',':'),ensure_ascii=False)+';\n'
for alias,(base,name) in aliases.items():
    js+=f'userChassisModels[{json.dumps(alias)}]={{...userChassisModels[{json.dumps(base)}],name:{json.dumps(name,ensure_ascii=False)},derivedFrom:{json.dumps(base)}}};\n'
    js+=f'USER_CHASSIS_FILES[{json.dumps(alias)}]=USER_CHASSIS_FILES[{json.dumps(base)}];\n'
(REPO/'src/user-chassis.js').write_text(js)
(ROOT/'manifest.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+'\n')
(ROOT/'validation.json').write_text(json.dumps(validation,indent=2,ensure_ascii=False)+'\n')
(ROOT/'mounting-validation-v6.json').write_text(json.dumps({'authorPlate':hole_reports,'originalsPreserved':True,
    'authorWideRevision':manifest['authorWideRevision'],
    'sameUpperAndLowerFile':True,'allGeometryInMillimetres':True,'ovalProfileUnchanged':True},indent=2,ensure_ascii=False)+'\n')
print(json.dumps({'models':len(models),'newPrintableParts':list(new_parts),'authorHoles':len(new_holes),'moduleBytes':len(js.encode()),'originalsPreserved':True},ensure_ascii=False,indent=2))
