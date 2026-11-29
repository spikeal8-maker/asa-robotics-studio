"""Boolean STL fabrication variants of the v6 TT display wheels.
Run export-visual-meshes.mjs first, then this file with numpy, trimesh,
manifold3d and shapely. Source display surfaces are preserved; overlapping
render primitives are united and the TT socket is adapted for FDM fitting.
"""
from pathlib import Path
import base64, gzip, hashlib, json
import numpy as np
import trimesh
import manifold3d as md
from shapely.geometry import Point, box
ROOT=Path(__file__).resolve().parent
inputs=json.loads((ROOT/'visual-meshes.json').read_text())
reports={}; downloads={}; assembly={}

def mesh_to_solid(vertices, faces):
 mesh=trimesh.Trimesh(vertices,faces,process=True)
 mesh.merge_vertices(digits_vertex=6)
 mesh.remove_unreferenced_vertices()
 if mesh.volume<0: mesh.invert()
 assert mesh.is_watertight, ('input not closed',mesh.euler_number)
 solid=md.Manifold(md.Mesh64(mesh.vertices,np.asarray(mesh.faces,dtype=np.uint64)))
 assert solid.status()==md.Error.NoError,solid.status()
 return solid

def merged(parts):
 solid=None
 for p in parts:
  v=np.asarray(p['positions']).reshape(-1,3)*1000
  v=v[:,[1,2,0]]  # wheel axle X -> manufacturing Z, proper cyclic rotation
  f=np.asarray(p['indices']).reshape(-1,3) if p['indices'] else np.arange(len(v)).reshape(-1,3)
  m=mesh_to_solid(v,f)
  solid=m if solid is None else solid+m
 assert solid.status()==md.Error.NoError
 return solid

def double_d(diameter, flats, depth=100):
 p=Point(0,0).buffer(diameter/2,quad_segs=48).intersection(box(-flats/2,-10,flats/2,10))
 contour=np.asarray(p.exterior.coords[:-1])
 if not p.exterior.is_ccw: contour=contour[::-1].copy()
 return md.CrossSection([contour]).extrude(depth).translate([0,0,-depth/2])

def to_trimesh(solid):
 raw=solid.to_mesh64()
 return trimesh.Trimesh(np.asarray(raw.vert_properties)[:,:3],raw.tri_verts,process=True)

def save(solid,filename,kind,nominal):
 assert solid.status()==md.Error.NoError,(filename,solid.status())
 m=to_trimesh(solid)
 # Put every individual printing part on the XY build plate.
 shift=-m.bounds[0,2];m.vertices[:,2]+=shift
 data=m.export(file_type='stl');(ROOT/filename).write_bytes(data)
 reread=trimesh.load(ROOT/filename,force='mesh',process=True)
 counts=np.bincount(reread.edges_unique_inverse)
 report={'file':filename,'kind':kind,'nominal':nominal,'triangles':len(reread.faces),'volumeMm3':round(float(reread.volume),6),'boundsMm':reread.bounds.round(6).tolist(),'dimensionsMm':reread.extents.round(6).tolist(),'watertight':bool(reread.is_watertight),'windingConsistent':bool(reread.is_winding_consistent),'connectedBodies':len(reread.split(only_watertight=False)),'allEdgesHaveTwoFaces':bool(np.all(counts==2)),'buildPlateMinZ':float(reread.bounds[0,2]),'assemblyOffsetZMm':-shift,'sha256':hashlib.sha256(data).hexdigest()}
 assert report['watertight'] and report['windingConsistent'] and report['connectedBodies']==1 and report['allEdgesHaveTwoFaces'],report
 reports[filename]=report
 return {'filename':filename,'mime':'model/stl','gzipBase64':base64.b64encode(gzip.compress(data,mtime=0)).decode(),'sha256':report['sha256']}

for key,parts in inputs.items():
 thin=key=='wheel-tt60';diameter=59.8 if thin else 65;width=13 if thin else 26;prefix='TT60' if thin else 'TT65'
 hub=merged([p for p in parts if p['part']=='hub'])
 tyre=merged([p for p in parts if p['part']=='tyre'])
 # A printable boss extends exactly 3 mm behind the display model's socket
 # entrance. This increases shaft engagement without moving either tyre.
 boss_radius=4.8 if thin else 6.2
 display_entry=float(to_trimesh(hub).bounds[0,2])
 print_entry=display_entry-3
 boss_depth=-width*.46-print_entry
 boss=md.Manifold.cylinder(boss_depth,boss_radius,boss_radius,48).translate([0,0,print_entry])
 hub=(hub+boss)-double_d(5.6,4.0)
 whole=(hub+tyre)-double_d(5.6,4.0)
 socket={'diameterMM':5.6,'acrossFlatsMM':4.0,'referenceShaftDiameterMM':5.4,'referenceShaftFlatsMM':3.7,'bossExtensionFromDisplayEntryMM':3,'bossProjectionBeyondTyreMM':round(float(to_trimesh(tyre).bounds[0,2])-print_entry,6),'manufacturingRole':'authored-print-variant'}
 engagement,gap=('7,47','1,53') if thin else ('7,48','1,52')
 fit=f'TT 3777: заход вала {engagement} мм, зазор до корпуса {gap} мм; положение шины как в сборке.'
 files=[]
 files.append({**save(whole,f'{prefix}-whole-wheel.stl','whole-wheel',socket),'label':'Цельное колесо · STL','description':'Печатный аналог, втулка удлинена на 3 мм. '+fit+' Жёсткий пластик даст меньше сцепления. Сначала напечатайте посадочный образец.'})
 files.append({**save(hub,f'{prefix}-hub.stl','hub',socket),'label':'Диск и втулка · STL','description':'Жёсткий диск для отдельной гибкой шины, посадка 5,6 × 4,0 мм. '+fit+' Не прижимайте втулку к корпусу.'})
 files.append({**save(tyre,f'{prefix}-TPU-tyre.stl','tyre',{'outerDiameterMM':diameter,'rimDiameterMM':55.9 if thin else 52,'tyreInnerDiameterMM':55.3 if thin else 51.6,'material':'flexible TPU/TPE','nominalRadialInterferenceMM':.3 if thin else .2}),'label':'Гибкая шина · STL','description':'Отдельная шина для гибкого TPU/TPE. Номинальный натяг предусмотрен под эластичный материал; жёсткий PLA для этой шины не подходит.'})
 downloads[key]=files
 assembly[key]={'intersectionHubTyreMm3':round((hub^tyre).volume(),6),'hubVolumeMm3':round(hub.volume(),6),'tyreVolumeMm3':round(tyre.volume(),6),'wholeVolumeMm3':round(whole.volume(),6),'axis':'Z','meshesAreBooleanUnion':True,'printSocket':socket}
 print(key,len(to_trimesh(whole).faces),'triangles',len(whole.decompose()),'body')
# One coupon, three sockets; useful because printer compensation and TT clones vary.
coupon=md.Manifold.cube([42,18,6]).translate([-21,-9,0])
coupon=coupon-md.Manifold.cube([3,3,8]).translate([-21,6,-1])
for x,diameter,flats in[(-12,5.5,3.8),(0,5.6,4.0),(12,5.7,4.2)]:coupon=coupon-double_d(diameter,flats).translate([x,0,0])
coupon_file={**save(coupon,'TT-shaft-fit-coupon.stl','fit-coupon',{'holesLeftToRightMM':[[5.5,3.8],[5.6,4.0],[5.7,4.2]],'orientation':'Start from the end with the square corner notch.'}),'label':'Образец посадки TT · STL','description':'Три отверстия от края с угловой выемкой: 5,5 × 3,8; 5,6 × 4,0; 5,7 × 4,2 мм. Проверьте без усилия; при необходимости настройте компенсацию отверстий в слайсере.'}
for files in downloads.values():files.append(coupon_file)
(ROOT/'validation.json').write_text(json.dumps({'version':6,'units':'mm','files':reports,'assemblies':assembly,'printedAndPhysicallyTested':False},ensure_ascii=False,indent=2))
(ROOT.parent.parent/'src/wheel-fabrication-v6.js').write_text('// Generated from assets/wheels-v6/convert.py. gzip payloads are original binary STL, millimetres.\nexport const WHEEL_FABRICATION_FILES_V6='+json.dumps(downloads,ensure_ascii=False,separators=(',',':'))+';\nexport const WHEEL_FABRICATION_FILES = WHEEL_FABRICATION_FILES_V6;\n')
print('Closed fabrication bodies:',len(reports),'embedded bytes:',(ROOT.parent.parent/'src/wheel-fabrication-v6.js').stat().st_size)
