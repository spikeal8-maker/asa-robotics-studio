"""Rebuild embedded, attributed CAD geometry for the robotics prototype.

Dependencies: cadquery 2.7, numpy, trimesh.
Source assets are retained in cad/ with source URLs and licenses in manifest.json.
STEP display copies preserve the original BRep topology. No decimation, vertex
welding, dimensional scaling, or inferred replacement geometry is applied.
"""
from pathlib import Path
import json, math, zipfile, hashlib, xml.etree.ElementTree as ET
from collections import defaultdict
import numpy as np
import cadquery as cq
try:
    import trimesh
except ImportError:
    trimesh = None  # STEP/BRep-only conversion does not need this optional reader.
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.XCAFDoc import XCAFDoc_DocumentTool, XCAFDoc_ColorType
from OCP.TDF import TDF_LabelSequence
from OCP.Quantity import Quantity_Color
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Tool
from OCP.BRepLib import BRepLib_ToolTriangulatedShape
from OCP.BRepTools import BRepTools
from OCP.TopLoc import TopLoc_Location
from OCP.TopAbs import TopAbs_Orientation

BASE=Path(__file__).resolve().parent
CAD=BASE/'cad'
IDENT=np.eye(3)
Z_UP=np.array([[1,0,0],[0,0,1],[0,-1,0]])
TT_ROT=np.array([[0,1,0],[-1,0,0],[0,0,1]])
METAL_ROT=np.array([[0,0,1],[0,-1,0],[1,0,0]])
UNO_ROT=np.array([[0,1,0],[0,0,1],[1,0,0]])
SERVO_ROT=np.array([[0,0,1],[-1,0,0],[0,-1,0]])
LINEAR_DEFLECTION_MM=.065
ANGULAR_DEFLECTION_RAD=.22
ADA_COMMIT='9f2a89f3d5c3491886d58cb7fe83385417563cf4'

def face_mesh(face):
    """Use native CAD surface normals; keep face seams for sharp BRep edges."""
    location=TopLoc_Location()
    tri=BRep_Tool.Triangulation_s(face.wrapped,location)
    if tri is None:return None
    BRepLib_ToolTriangulatedShape.ComputeNormals_s(face.wrapped,tri)
    tr=location.Transformation()
    reverse=face.wrapped.Orientation()==TopAbs_Orientation.TopAbs_REVERSED
    v=np.array([tri.Node(i).Transformed(tr).Coord() for i in range(1,tri.NbNodes()+1)])
    n=np.array([tri.Normal(i).Transformed(tr).Coord() for i in range(1,tri.NbNodes()+1)])
    f=np.array([tri.Triangle(i).Get() for i in range(1,tri.NbTriangles()+1)],dtype=np.int64)-1
    if reverse:f=f[:,[0,2,1]];n=-n
    return v,f,n

def srgb_hex(rgb, linear=False):
    if linear:
        rgb=[12.92*v if v<=.0031308 else 1.055*v**(1/2.4)-.055 for v in rgb]
    return '#'+''.join(f'{round(max(0,min(1,float(v)))*255):02x}' for v in rgb)

def read_step(file, fallback=None, face_color_override=None, linear_deflection=None, angular_deflection=None):
    doc=TDocStd_Document(TCollection_ExtendedString('MDTV-XCAF'))
    reader=STEPCAFControl_Reader();reader.SetColorMode(True)
    reader.ReadFile(str(CAD/file));reader.Transfer(doc)
    shapes=XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    colors=XCAFDoc_DocumentTool.ColorTool_s(doc.Main())
    seq=TDF_LabelSequence();shapes.GetFreeShapes(seq)
    parts=[];index=0
    for i in range(1,seq.Length()+1):
        shape=cq.Shape.cast(shapes.GetShape_s(seq.Value(i)))
        BRepTools.Clean_s(shape.wrapped)
        BRepMesh_IncrementalMesh(shape.wrapped,linear_deflection or LINEAR_DEFLECTION_MM,False,angular_deflection or ANGULAR_DEFLECTION_RAD,False)
        for solid in shape.Solids():
            color=Quantity_Color()
            found=colors.GetColor(solid.wrapped,XCAFDoc_ColorType.XCAFDoc_ColorSurf,color)
            rgb=srgb_hex([color.Red(),color.Green(),color.Blue()],True) if found else (fallback(index,solid) if fallback else '#8c9aaa')
            groups=defaultdict(lambda:{'v':[],'f':[],'n':[],'count':0,'faces':0})
            for face in solid.Faces():
                mesh=face_mesh(face)
                if mesh is None:continue
                face_color=Quantity_Color()
                has_color=colors.GetColor(face.wrapped,XCAFDoc_ColorType.XCAFDoc_ColorSurf,face_color)
                face_rgb=srgb_hex([face_color.Red(),face_color.Green(),face_color.Blue()],True) if has_color else rgb
                if face_color_override:
                    face_rgb=face_color_override(index,face,face_rgb)
                v,f,n=mesh;g=groups[face_rgb]
                g['v'].append(v);g['f'].append(f+g['count']);g['n'].append(n);g['count']+=len(v);g['faces']+=1
            for face_rgb,g in groups.items():
                parts.append({'name':f'CAD solid {index+1} / {face_rgb}','color':face_rgb,'solidIndex':index,'faceCount':g['faces'],'v':np.concatenate(g['v']),'f':np.concatenate(g['f']),'n':np.concatenate(g['n'])})
            index+=1
    return parts

def l298_color(i,s):
    if i==0:return '#b84b42'
    if i in [20,24,27]:return '#388fbc'
    if i in [3,19,21,22,23,25,26,28,29,48,50]:return '#b8c1c9'
    if 4<=i<=18 or i in [31,32,33,34,35,36,38,40,44,45]:return '#c2a25e'
    return '#26313c'

def legacy_json(file):
    data=json.loads((CAD/file).read_text());v=np.array(data['vertices']).reshape(-1,3)
    raw=data['faces'];at=0;groups=defaultdict(list);layers=sum(bool(x) for x in data.get('uvs',[]))
    while at<len(raw):
        flag=raw[at];at+=1;n=4 if flag&1 else 3;indices=raw[at:at+n];at+=n
        mat=raw[at] if flag&2 else 0
        if flag&2:at+=1
        if flag&4:at+=layers
        if flag&8:at+=layers*n
        if flag&16:at+=1
        if flag&32:at+=n
        if flag&64:at+=1
        if flag&128:at+=n
        groups[mat].append(indices[:3])
        if n==4:groups[mat].append([indices[0],indices[2],indices[3]])
    assert at==len(raw)
    parts=[]
    for mat,faces in groups.items():
        material=data['materials'][mat]
        parts.append({'name':material.get('DbgName',f'Material {mat}'),'color':srgb_hex(material.get('colorDiffuse',[.5,.5,.5])),'v':v.copy(),'f':np.array(faces,dtype=np.int64)})
    return parts

def imported_stl(file,color):
    m=trimesh.load(CAD/file,force='mesh',process=False)
    # STL contains facet normals, so split corners preserve the supplied edges.
    v=np.asarray(m.triangles).reshape(-1,3);n=np.repeat(m.face_normals,3,axis=0)
    return [{'name':'Original STL chassis','color':color,'v':v,'f':np.arange(len(v)).reshape(-1,3),'n':n}]

def arduino_pcb():
    z=zipfile.ZipFile(CAD/'Arduino-official-CAD.zip')
    root=ET.fromstring(z.read('A000066-cad-files/UNO-TH_Rev3e.brd'))
    plain=root.find('./drawing/board/plain')
    segments=[x.attrib for x in plain if x.tag=='wire' and x.get('layer')=='20']
    # The EAGLE outline is a closed chain; preserve the three rounded corners.
    current=segments.pop(0);p0=(float(current['x1']),float(current['y1']))
    wp=cq.Workplane('XY').moveTo(*p0)
    for _ in range(12):
        p1=(float(current['x1']),float(current['y1']));p2=(float(current['x2']),float(current['y2']))
        if 'curve' in current:
            angle=math.radians(float(current['curve']));dx=p2[0]-p1[0];dy=p2[1]-p1[1]
            chord=math.hypot(dx,dy);h=chord/(2*math.tan(angle/2))
            cx=(p1[0]+p2[0])/2-dy/chord*h;cy=(p1[1]+p2[1])/2+dx/chord*h
            theta=math.atan2(p1[1]-cy,p1[0]-cx)+angle/2;r=math.hypot(p1[0]-cx,p1[1]-cy)
            wp=wp.threePointArc((cx+r*math.cos(theta),cy+r*math.sin(theta)),p2)
        else:wp=wp.lineTo(*p2)
        if not segments:break
        idx=next(i for i,x in enumerate(segments) if (float(x['x1']),float(x['y1']))==p2)
        current=segments.pop(idx)
    board=wp.close().extrude(1.6)
    for hole in (x for x in plain if x.tag=='hole'):
        cutter=cq.Workplane('XY').center(float(hole.get('x')),float(hole.get('y'))).circle(float(hole.get('drill'))/2).extrude(1.6)
        board=board.cut(cutter)
    shape=board.val();BRepMesh_IncrementalMesh(shape.wrapped,LINEAR_DEFLECTION_MM,False,ANGULAR_DEFLECTION_RAD,True)
    vv=[];ff=[];nn=[];count=0
    for face in shape.Faces():
        v,f,n=face_mesh(face);vv.append(v);ff.append(f+count);nn.append(n);count+=len(v)
    return [{'name':'Official UNO R3 PCB outline and mounting holes','color':'#158993','solidIndex':0,'faceCount':len(shape.Faces()),'v':np.concatenate(vv),'f':np.concatenate(ff),'n':np.concatenate(nn)}]

def normalize(parts,rot,scale):
    # Find the real extents only among vertices actually referenced by a material.
    used=[p['v'][np.unique(p['f'])]@rot.T*scale for p in parts if len(p['f'])]
    allv=np.concatenate(used);lo=allv.min(0);hi=allv.max(0)
    offset=np.array([(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2])
    output=[]
    for p in parts:
        verts=p['v']@rot.T*scale-offset
        faces=p['f'];normals=p.get('n')
        tri=verts[faces]
        usable=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)>1e-16
        # OCP poles and legacy files can contain zero-area triangles. Excluding
        # these non-surfaces changes neither an outline nor any opening.
        faces=faces[usable]
        if not len(faces):continue
        if normals is not None:normals=normals@rot.T
        else:
            # Legacy mesh sources have no BRep. Keep facets rather than smooth
            # unrelated surfaces across a common vertex.
            tri=verts[faces];normals=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);length=np.linalg.norm(normals,axis=1);normals/=np.maximum(length[:,None],1e-30)
            # Share only the exact same source vertex with the same facet normal;
            # this is indexing, not positional welding or surface smoothing.
            keys=np.column_stack((faces.flatten(),np.round(np.repeat(normals,3,axis=0),6)))
            unique,inverse=np.unique(keys,axis=0,return_inverse=True)
            verts=verts[unique[:,0].astype(np.int64)];normals=unique[:,1:];faces=inverse.reshape(-1,3)
        rounded=np.round(verts,8)
        tri=rounded[faces]
        faces=faces[np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)>1e-16]
        out={'name':p['name'],'color':p['color'],'positions':rounded.flatten().tolist(),'indices':faces.flatten().tolist(),'normals':np.round(normals,6).flatten().tolist()}
        for key in ['solidIndex','faceCount']:
            if key in p:out[key]=p[key]
        output.append(out)
    return output,np.round(hi-lo,8).tolist(),offset

meta={
 'adafruit-tt-3777':dict(name='Adafruit TT DC Gearmotor 3777',file='3777_TT_Motor.step',sourceUrl='https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/3777%20TT%20Motor/3777%20TT%20Motor.step',license='MIT',author='Adafruit Industries',productUrl='https://www.adafruit.com/product/3777',rotation=TT_ROT,scale=.001,limit=2000,axis='X',sourceShaft=[0,0,0]),
 'adafruit-tt-metal-3802':dict(name='Adafruit TT Motor Metal Gear 3802',file='3802_TT_Motor_Metal_Gear.step',sourceUrl='https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/3802%20TT%20Motor%20Metal%20Gear/3802%20TT%20Motor%20Metal%20Gear.step',license='MIT',author='Adafruit Industries',productUrl='https://www.adafruit.com/product/3802',rotation=METAL_ROT,scale=.001,limit=2200,axis='X',sourceShaft=[0,0,0]),
 'adafruit-4aa-830':dict(name='Adafruit 4×AA Battery Holder 830',file='830_Battery_Holder_4xAA.step',sourceUrl='https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/830%20Battery%20Holder/830%20Battery%20Holder%204xAA.step',license='MIT',author='Adafruit Industries',productUrl='https://www.adafruit.com/product/830',rotation=Z_UP,scale=.001,limit=1600),
 'adafruit-9v-1321':dict(name='Adafruit 9V Battery 1321',file='1321_Battery_9V.step',sourceUrl='https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/1321%20Battery%209V/1321%20Battery%209V.step',license='MIT',author='Adafruit Industries',productUrl='https://www.adafruit.com/product/1321',rotation=Z_UP,scale=.001,limit=1800),
 'adafruit-metro-2488':dict(name='Adafruit METRO 328 2488',file='2488_Metro_328.step',sourceUrl='https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/2488%20Adafruit%20Metro%20328/2488%20Adafruit%20Metro%20328.step',license='MIT',author='Adafruit Industries',productUrl='https://www.adafruit.com/product/2488',rotation=Z_UP,scale=.001,limit=2200),
 'freecad-l298n':dict(name='L298N Dual Motor Driver Module',file='L298N.step',sourceUrl='https://github.com/FreeCAD/FreeCAD-library/blob/master/Electrical%20Parts/Motor%20Drivers/L298N/L298N.step',license='CC-BY-3.0',author='Charles Fox / FreeCAD library contributors',productUrl='https://github.com/FreeCAD/FreeCAD-library/tree/master/Electrical%20Parts/Motor%20Drivers/L298N',rotation=Z_UP,scale=.001,limit=3000),
 'sparkfun-tb6612-9457':dict(name='SparkFun TB6612FNG Motor Driver 9457',file='TB6612.json',sourceUrl='https://github.com/sparkfun/3D_Models/blob/master/products/9457/display/SparkFun_Motor_Driver-TB6612FNG.json',license='CC-BY-SA-4.0',author='SparkFun Electronics',productUrl='https://www.sparkfun.com/products/9457',rotation=IDENT,scale=.001,limit=2200),
 'sparkfun-n20-12125':dict(name='SparkFun Micro Gearmotor 12125',file='N20.json',sourceUrl='https://github.com/sparkfun/3D_Models/blob/master/products/12125/display/12125.json',license='CC-BY-SA-4.0',author='SparkFun Electronics',productUrl='https://www.sparkfun.com/products/12125',rotation=IDENT,scale=.01,limit=2200,axis='X'),
 'nvidia-jetbot-chassis':dict(name='NVIDIA JetBot printable chassis',file='jetbot-chassis.stl',sourceUrl='https://github.com/NVIDIA-AI-IOT/jetbot/blob/master/assets/chassis.stl',license='MIT',author='NVIDIA CORPORATION (2019)',productUrl='https://jetbot.org/master/bill_of_materials.html',rotation=IDENT,scale=.001,limit=3600),
 'arduino-uno-r3-pcb':dict(name='Arduino UNO R3 official PCB outline',file='Arduino-official-CAD.zip',sourceUrl='https://docs.arduino.cc/hardware/uno-rev3/',license='CC-BY-SA-4.0',author='Arduino',productUrl='https://docs.arduino.cc/hardware/uno-rev3/',rotation=UNO_ROT,scale=.001,limit=700,derived='PCB outline and holes imported from official EAGLE board; thickness assumed 1.6 mm; electronic packages are not part of this asset.'),
}

ada_sources={x['name'].split(' ')[0]:x for x in json.loads((CAD/'adafruit-sources-v3.json').read_text())}
for pid,key,name,rotation in [
 ('2941','adafruit-micro-dc-2941','Adafruit DC Motor in Micro Servo Body 2941',SERVO_ROT),
 ('770','adafruit-2aa-770','Adafruit 2×AA switched battery holder 770',Z_UP),
 ('3842','adafruit-3aa-3842','Adafruit 3×AA battery holder 3842',IDENT),
 ('875','adafruit-8aa-875','Adafruit 8×AA battery holder 875',Z_UP),
 ('67','adafruit-9v-holder-67','Adafruit 9V battery holder 67',Z_UP),
]:
 s=ada_sources[pid]
 meta[key]=dict(name=name,file=s['name'].replace(' ','_'),sourceUrl=s['html_url'],license='MIT',author='Adafruit Industries',productUrl=f'https://www.adafruit.com/product/{pid}',rotation=rotation,scale=.001)
 if pid=='2941':meta[key].update(axis='X',sourceShaft=[5.9,17.3,27.3])

for key,m in meta.items():
 source_format='STEP' if m['file'].endswith('.step') else 'STL' if m['file'].endswith('.stl') else 'EAGLE' if m['file'].endswith('.zip') else 'Three.js JSON'
 m.update(sourceFormat=source_format,manufacturable=False,physicalRole='purchased-component',geometryPurpose='CAD для компоновки покупного узла; не модель для изготовления работающего компонента.',geometryLevel='manufacturer-cad' if m['author'] in ['Adafruit Industries','SparkFun Electronics'] else 'community-cad')
 if m['author']=='Adafruit Industries':
  pid=m['file'].split('_')[0];s=ada_sources[pid]
  m.update(sourceRepository='adafruit/Adafruit_CAD_Parts',sourceCommit=ADA_COMMIT,sourceBlob=s['sha'],downloadUrl=s['download_url'].replace('/main/','/'+ADA_COMMIT+'/'),sourceUrl=s['html_url'],geometryLevel='manufacturer-step',linearDeflectionMM=LINEAR_DEFLECTION_MM,angularDeflectionRad=ANGULAR_DEFLECTION_RAD)
 elif key=='arduino-uno-r3-pcb':
  m.update(geometryLevel='official-pcb-outline-only',downloadUrl='https://docs.arduino.cc/static/6bb7a3ca51ebee82a252f60c0b418787/A000066-cad-files.zip')
 elif key=='nvidia-jetbot-chassis':
  m.update(manufacturable=True,physicalRole='printable-part',geometryPurpose='Печатная рама проекта JetBot. Исходный STL предназначен для изготовления; адаптация креплений под другую электронику требует проверки.',geometryLevel='original-printable-stl',downloadUrl='https://raw.githubusercontent.com/NVIDIA-AI-IOT/jetbot/master/assets/chassis.stl')
 else:
  m['downloadUrl']=m['sourceUrl'].replace('https://github.com/','https://raw.githubusercontent.com/').replace('/blob/','/')

for key in ['adafruit-8aa-875','adafruit-9v-holder-67']:
    meta[key]['geometryLevel']='manufacturer-envelope'
    meta[key]['geometryPurpose']='Официальный CAD внешнего габарита покупного корпуса. В исходном STEP нет внутренней оснастки, контактов и кабеля; модель предназначена только для компоновки.'
meta['adafruit-metro-2488']['geometryPurpose']='Официальный STEP платы и разъёмов для компоновки. Монтажные отверстия сохранены; большинство мелких электронных корпусов отсутствует уже в исходнике.'

models={};manifest=[]
for key,m in meta.items():
    filename=m['file'];rot=m['rotation']
    if key=='arduino-uno-r3-pcb':parts=arduino_pcb()
    elif filename.endswith('.step'):parts=read_step(filename,l298_color if key=='freecad-l298n' else None)
    elif filename.endswith('.json'):parts=legacy_json(filename)
    else:parts=imported_stl(filename,'#5974af')
    out,dims,offset=normalize(parts,rot,m['scale'])
    model={k:v for k,v in m.items() if k not in ['rotation','scale','limit','file','sourceShaft','axis']}
    model.update(units='m',dimensions=dims,parts=out,origin='center XZ, bottom Y=0',triangles=sum(len(p['indices'])//3 for p in out),sourceType='imported-cad' if not m.get('derived') else 'derived-official-cad',adaptation='Re-tessellated without decimation or positional welding. STEP surface normals and sharp face boundaries are preserved. Only zero-area, non-surface triangles are omitted. Oriented Y-up and centered X/Z. Use the linked original for engineering work.',meshVersion=3,sourceSolids=len(set(p['solidIndex'] for p in out if 'solidIndex' in p)))
    if m.get('axis'):model['shaftAxis']=m['axis']
    if m.get('sourceShaft'):model['shaftCenter']=np.round(np.array(m['sourceShaft'])@rot.T*m['scale']-offset,6).tolist()
    if key in ['adafruit-metro-2488','arduino-uno-r3-pcb']:
        holes=[[13.97,2.54,0],[15.24,50.8,0],[66.04,35.56,0],[66.04,7.62,0]]
        model['mountingHoles']=[{'center':np.round(np.array(point)@rot.T*m['scale']-offset,8).tolist(),'diameter':.0032,'axis':'Y','through':True} for point in holes]
        model['boardThickness']=.00164 if key=='adafruit-metro-2488' else .0016
        model['mountingHoleSource']='STEP PCB cylindrical faces' if key=='adafruit-metro-2488' else 'Official EAGLE board hole elements'
    if key=='freecad-l298n':
        model['mountingHoles']=[{'center':[x,.0014,z],'diameter':.0032,'axis':'Y','through':True} for x in [-.0185,.0185] for z in [-.0185,.0185]]
        model['boardThickness']=.0016
        model['mountingHoleSource']='Imported L298N PCB mounting holes; mesh-ray clearance checked.'
    if key in ['adafruit-2aa-770','adafruit-3aa-3842']:
        holes=[[19,-4,11],[43,-4,11],[19,37,11],[43,37,11]] if key=='adafruit-2aa-770' else [[0,0,14.986],[0,0,-14.986]]
        diameter=.004 if key=='adafruit-2aa-770' else .003048
        model['mountingHoles']=[{'center':np.round(np.array(point)@rot.T*m['scale']-offset,8).tolist(),'diameter':diameter,'axis':'Y','through':True} for point in holes]
        model['mountingHoleSource']='Full cylindrical inner faces in the original STEP; display mesh ray clearance checked.'
    models[key]=model
    manifest.append({**{k:v for k,v in model.items() if k!='parts'},'id':key,'sourceFile':'cad/'+filename,'sha256':hashlib.sha256((CAD/filename).read_bytes()).hexdigest()})
    print(key,'dims',dims,'triangles',model['triangles'],'parts',len(out),flush=True)

license_text='\n\n'.join((BASE/'licenses'/f).read_text() for f in ['Adafruit-MIT.txt','NVIDIA-MIT.txt','SparkFun-LICENSE.md','L298N-CC-BY-3.txt','Arduino-CC-BY-SA-4.txt'])
header='/*! Imported robotics CAD assets. Sources and modifications are documented in each model.\nAdafruit Industries; NVIDIA CORPORATION; SparkFun Electronics; Charles Fox / FreeCAD library contributors; Arduino.\n'+license_text.replace('*/','* /')+'\n*/\n'
js=header+'export const importedCadModels = '+json.dumps(models,separators=(',',':'),ensure_ascii=False)+';\n'
js+='export const cadAssetManifest = '+json.dumps(manifest,separators=(',',':'),ensure_ascii=False)+';\n'
js+='export const cadAssetNotices = '+json.dumps(license_text,ensure_ascii=False)+';\n'
if (BASE.parent/'src/imported-v4.js').exists():
    js+='\n// V4 attributed component extension.\nimport { importedV4Models } from \'./imported-v4.js\';\nObject.assign(importedCadModels, importedV4Models);\ncadAssetManifest.push(...Object.entries(importedV4Models).map(([id,m])=>{const {parts,...metadata}=m;return {...metadata,id,sourceFile:\'cad/\'+m.file};}));\n'
    v4_summary=BASE/'cad'/'component-sources-v4.json'
    if v4_summary.exists():
        manifest.extend({**m,'sourceFile':'cad/'+m['file']} for m in json.loads(v4_summary.read_text()).values())
(BASE.parent/'src/asset-data.js').write_text(js)
(BASE/'manifest.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False))
print('asset-data.js bytes',len(js.encode()),flush=True)
