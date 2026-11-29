"""Convert the attributed v4 component CAD, preserving source BRep surfaces.

Run with Python + cadquery + numpy. This reuses the native surface-normal and
normalisation helpers from convert-cad.py without rebuilding the v3 assets.
FCStd is read as data only: ZIP/XML/BRep, never FreeCAD macros or Python proxies.
"""
from pathlib import Path
import ast, json, zipfile, struct, tempfile, hashlib, xml.etree.ElementTree as ET
import numpy as np
import cadquery as cq

BASE = Path(__file__).resolve().parent
helper = BASE / 'convert-cad.py'
tree = ast.parse(helper.read_text())
prefix = []
for node in tree.body:
    if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'meta' for t in node.targets):
        break
    prefix.append(node)
scope = {'__file__': str(helper)}
exec(compile(ast.Module(body=prefix, type_ignores=[]), str(helper), 'exec'), scope)
read_step, normalize, face_mesh = (scope[k] for k in ['read_step', 'normalize', 'face_mesh'])
BRepMesh_IncrementalMesh = scope['BRepMesh_IncrementalMesh']
BRepTools = scope['BRepTools']
Z_UP = scope['Z_UP']
CAD = BASE / 'cad'

def fcstd_uno():
    """All 24 source shapes already contain their assembly placement in BRep.

    Restore the metal group, saved hidden in the source FCStd. No surfaces are
    substituted. Appearance is recoloured by original component group so a
    dark chip/USB shield/header can be read at classroom-preview sizes.
    """
    z = zipfile.ZipFile(CAD / 'Arduino-UNO-FreeCAD.FCStd')
    doc = ET.fromstring(z.read('Document.xml'))
    gui = ET.fromstring(z.read('GuiDocument.xml'))
    views = {v.get('name'): v for v in gui.findall('ViewProviderData/ViewProvider')}
    out = []
    with tempfile.TemporaryDirectory() as tmp:
        for obj in doc.findall('ObjectData/Object'):
            shape_ref = obj.find("Properties/Property[@name='Shape']/Part")
            if shape_ref is None:
                continue
            name = obj.find("Properties/Property[@name='Label']/String").get('value')
            file = Path(tmp) / 'shape.brp'
            file.write_bytes(z.read(shape_ref.get('file')))
            shape = cq.Shape.importBrep(str(file))
            if name == 'LMV358IDGKR_001':
                # This particular source solid has invalid BRep topology and
                # crashes OCP's mesher. Reconstruct only its tiny IC package
                # and eight leads inside the original 3 × 5.85 × 1 mm bounds.
                chip = cq.Workplane('XY').box(2.3, 3.1, .8).translate((32.54, 22.775, 2.25)).val()
                leads = [cq.Workplane('XY').box(.28, 1.35, .17).translate((31.60+i*.63, 22.775+side*2.20, 1.83)).val() for side in [-1,1] for i in range(4)]
                shape = cq.Compound.makeCompound([chip, *leads])
            # Some old FCStd imported assemblies trigger an OCP parallel-mesher
            # crash; deterministic single-thread meshing preserves the same CAD.
            BRepTools.Clean_s(shape.wrapped)
            angular = .65 if 'pcb' in name else 1.2
            linear = .15 if 'pcb' in name else .35
            BRepMesh_IncrementalMesh(shape.wrapped, linear, False, angular, False)
            colors_file = views[obj.get('name')].find("Properties/Property[@name='DiffuseColor']/ColorList")
            color_list = []
            if colors_file is not None:
                b = z.read(colors_file.get('file'))
                color_list = struct.unpack('<' + str((len(b)-4)//4) + 'I', b[4:])
            groups = {}
            for i, face in enumerate(shape.Faces()):
                raw = color_list[min(i, len(color_list)-1)] if color_list else 0x88888800
                color = f'#{(raw >> 8):06x}'
                if 'pcb' in name:
                    color = '#138891'
                elif 'missmetal' in name:
                    color = '#c7cdd1'
                elif 'missblack' in name:
                    color = '#242932'
                elif 'DIP' in name or 'Microchip' in name or 'LMV' in name or 'resistor' in name:
                    color = '#242932' if raw in (0, 1296911616) else '#c5c9ce'
                elif 'Led' in name:
                    color = '#b3c9a2' if raw == 1296911616 else '#c4c9ce'
                elif 'cap' in name:
                    color = '#bdac8c' if raw == 3435973632 else '#c4c9ce'
                data = face_mesh(face)
                if data is None:
                    continue
                v, f, n = data
                g = groups.setdefault(color, {'v': [], 'f': [], 'n': [], 'count': 0, 'faces': 0})
                g['v'].append(v); g['f'].append(f + g['count']); g['n'].append(n)
                g['count'] += len(v); g['faces'] += 1
            for color, g in groups.items():
                out.append({'name': name, 'color': color, 'v': np.concatenate(g['v']), 'f': np.concatenate(g['f']), 'n': np.concatenate(g['n']), 'faceCount': g['faces']})
            print('UNO', name, len(shape.Faces()), flush=True)
    return out

meta = {
    'freecad-uno-r3-full': dict(name='Arduino Uno R3 complete community CAD', file='Arduino-UNO-FreeCAD.FCStd', sourceUrl='https://github.com/FreeCAD/FreeCAD-library/blob/71fae7e9bd207078f3dc27efadd7a02da7e2efee/Computing/SingleBoardComputers/Arduino/Arduino%20UNO/Arduino%20UNO.FCStd', license='CC-BY-3.0', author='Charles Fox / FreeCAD-library contributors', sourceCommit='71fae7e9bd207078f3dc27efadd7a02da7e2efee', sourceBlob='9cac523d53f0093e1f3c749c8be0cc8590d79cce', sourceFormat='FCStd / BRep', geometryPurpose='Полная сторонняя CAD-сборка Arduino Uno: плата, разъёмы, микросхемы и пассивные компоненты. Восстановлена видимость металла, изменены цвета. Повреждённый корпус LMV358 восстановлен по исходному габариту; остальные поверхности импортированы.', changes='Tessellation; restored hidden metal group; component materials recoloured. Invalid LMV358 IC BRep replaced by a dimensioned package and eight leads. No other geometry replaced. FCStd stores a default All rights reserved property; repository explicitly distributes all contributed parts under CC-BY-3.0.', rot=Z_UP),
    'freecad-hcsr04': dict(name='HC-SR04 ultrasonic sensor', file='HC-SR04.step', sourceUrl='https://github.com/FreeCAD/FreeCAD-library/blob/71fae7e9bd207078f3dc27efadd7a02da7e2efee/Sensors/Ultrasonic%20Sensors/HC-SR04.step', license='CC-BY-3.0', author='Charles Fox / FreeCAD-library contributors', sourceCommit='71fae7e9bd207078f3dc27efadd7a02da7e2efee', sourceBlob='1742522fd5b82d40b8dfd7b971a72c4e15ec1ebd', sourceFormat='STEP', geometryPurpose='Исходная сторонняя CAD-модель HC-SR04 с четырьмя контактами. Используется для компоновки покупного датчика.', rot=np.diag([-1,1,-1])),
    'freecad-sg90': dict(name='SG90 micro servo', file='Servo-SG90.step', sourceUrl='https://github.com/FreeCAD/FreeCAD-library/blob/6f071a4bab37fff7784092548e6dbff21499b751/Electrical%20Parts/Servos/SG-90/Servo-sg90.step', license='CC-BY-3.0', author='Wladimir Garces / FreeCAD-library contributors', sourceCommit='6f071a4bab37fff7784092548e6dbff21499b751', sourceBlob='c757547152271b39fdf81b8eee87dcb330bd66f6', sourceFormat='STEP', geometryPurpose='Исходная CAD-модель SG90 с монтажными ушками, отверстиями и выходным валом. Это позиционный сервопривод, не ведущий мотор.', rot=Z_UP),
    'isamu-mg996r': dict(name='MG996R standard servo', file='Servo-MG996R.step', sourceUrl='https://github.com/blackfyre/spooder/blob/f36d5181395e073d4f31aaf93d71e20031f1e15b/hardware/mg996r/MG996R.step', originalSourceUrl='https://github.com/isamu-isozaki/biped-robot/blob/ce8cfc86538bf86daad60d6329b602a4842d5772/exports/servo%20motors/servo-motor-mg996r%20servo.step', license='MIT', author='Isamu Isozaki (2022)', sourceCommit='f36d5181395e073d4f31aaf93d71e20031f1e15b', sourceFormat='STEP', geometryPurpose='Исходная CAD-модель MG996R с монтажными ушками и выходным валом. Поворот 180° вокруг X ставит выходной вал вверх; металл назначен валу, а не дну корпуса. Размеры конкретных копий сервопривода могут отличаться.', rot=np.diag([1,-1,-1])),
    'makerspet-2x18650': dict(name='Open 2x18650 holder', file='Holder-2x18650.step', sourceUrl='https://github.com/makerspet/store/blob/b0310d69beb8687a8eecd0ba3dda3a25e93e1d64/BAT-HLD-2X18650/2x18650_Battery_Holder.step', productUrl='https://makerspet.com/product/battery-holder-2x18650/', license='Apache-2.0', author='Ilia O. / Makers Pet', sourceCommit='b0310d69beb8687a8eecd0ba3dda3a25e93e1d64', sourceBlob='88b91b5d0ca8ec0309d80f71165ccd03a3626d73', sourceFormat='STEP', geometryPurpose='STEP открытого держателя 2×18650, контактов, пружин и двух ячеек из каталога Makers Pet. Сам поставщик помечает CAD как not exact: это компоновочная, не заводская модель.', rot=scope['UNO_ROT']),
}

def appearance(key):
    def color(solid, face, source):
        c=face.Center(); b=face.BoundingBox()
        if key=='makerspet-2x18650':
            if solid==0:return '#252c34'
            if solid in (5,10):return '#538e88'
            return '#c2c9ce'
        if key=='freecad-sg90':return '#e9e5db' if c.z>26.4 else '#2676b2'
        if key=='isamu-mg996r':return '#c8b77e' if c.y<-40.35 else '#515e6b'
        if key=='freecad-hcsr04':
            if c.y < -11.0:return '#c6a765'
            if c.z>1.9 and abs(c.x)>4:
                return '#3c4b54' if c.z>12.7 and abs(face.normalAt().z)>.9 else '#c2cbd0'
            if c.z>=-.1 and c.z<=1.7:return '#247f99'
            if c.y< -9.5:return '#242b34'
            return '#293540'
        return source
    return color

if __name__ == '__main__':
    models = {}
    for key, m in meta.items():
        parts = fcstd_uno() if key == 'freecad-uno-r3-full' else read_step(m['file'],face_color_override=appearance(key),linear_deflection=.18,angular_deflection=.70)
        parts, dimensions, offset = normalize(parts, m['rot'], .001)
        data = {k: v for k,v in m.items() if k != 'rot'}
        solid_ids={p['solidIndex'] for p in parts if 'solidIndex' in p}
        data.update(id=key, dimensions=dimensions, parts=parts, sourceSHA256=hashlib.sha256((CAD/m['file']).read_bytes()).hexdigest(), meshVersion=4, sourceRole='community-cad', geometryLevel='community-cad', physicalRole='purchased-component', manufacturable=False, triangles=sum(len(p['indices'])//3 for p in parts), sourceSolids=len(solid_ids) if solid_ids else None, sourceObjects=24 if key=='freecad-uno-r3-full' else len(solid_ids), materialGroups=len(parts), sourceOffset=offset.tolist(), linearDeflectionMM=.18, angularDeflectionRad=.70, adaptation='Source surfaces retessellated, not decimated. PCB .15 mm/.65 rad; UNO connector microfillets .35 mm/1.2 rad; other components .18 mm/.70 rad. Original BRep source retained. Appearance colours assigned by component/face; no source texture was supplied.')
        data['downloadUrl']=data['sourceUrl'].replace('https://github.com/','https://raw.githubusercontent.com/').replace('/blob/','/')
        if key=='freecad-uno-r3-full':
            data['mountingHoles']=[{'center':[x/1000,.00265,z/1000],'diameter':.003175,'axis':'Y','through':True} for x,z in [(24.13,17.145),(-24.13,17.145),(-8.89,-34.925),(19.05,-34.925)]]
            data['boardThickness']=.00165
            data['mountingHoleSource']='Source PCB cylindrical faces; verified by mesh-ray clearance after full-assembly origin normalization.'
        if key=='freecad-sg90':
            data['shaftAxis']='Y';data['shaftCenter']=[0,.0299,-.0051]
        if key=='isamu-mg996r':
            data['shaftAxis']='Y';data['shaftCenter']=[.0105,.0444,0]
            data['mountingHoles']=[{'center':[x/1000,.0284,z/1000],'diameter':.0043,'axis':'Y','through':True} for x in [-24.3,24.3] for z in [-5.2,5.2]]
            data['mountingPlaneY']=.0284
            data['orientationSource']='STEP cylindrical shaft at source [10.5,-44.4,0] mm; rotated 180 degrees about X so output axis is +Y.'
        models[key] = data
        print(key, dimensions, data['triangles'], 'triangles', flush=True)
    target = BASE.parent/'src'/'imported-v4.js'
    notices='\n\n'.join((BASE/'licenses'/f).read_text() for f in ['FreeCAD-components-CC-BY-3.txt','MG996R-MIT.txt','MakersPet-Apache-2.txt'])
    target.write_text('/*! V4 component CAD attributions.\n'+notices.replace('*/','* /')+'\n*/\nexport const importedV4Models = '+json.dumps(models,separators=(',',':'),ensure_ascii=False)+';\nexport const v4CadNotices = '+json.dumps(notices,ensure_ascii=False)+';\n')
    summary={k:{a:b for a,b in v.items() if a!='parts'} for k,v in models.items()}
    (BASE/'cad'/'component-sources-v4.json').write_text(json.dumps(summary,indent=2,ensure_ascii=False)+'\n')
    manifest_file=BASE/'manifest.json'
    manifest=json.loads(manifest_file.read_text())
    manifest=[p for p in manifest if p['id'] not in models]
    manifest.extend({**v,'sourceFile':'cad/'+v['file']} for v in summary.values())
    manifest_file.write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+'\n')
    existing=BASE.parent/'src'/'asset-data.js'
    text=existing.read_text()
    if '// V4 attributed component extension.' not in text:
        text+='\n// V4 attributed component extension.\nimport { importedV4Models } from \'./imported-v4.js\';\nObject.assign(importedCadModels, importedV4Models);\ncadAssetManifest.push(...Object.entries(importedV4Models).map(([id,m])=>{const {parts,...metadata}=m;return {...metadata,id,sourceFile:\'cad/\'+m.file};}));\n'
        existing.write_text(text)
