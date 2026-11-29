"""Minimal mounting revision from the preserved author CAD.

No v6 platform is used as an input: superseded holes, trays and adapters must
not leak into the new geometry. Source through holes and underside pockets are
retained, with explicit local operations for direct mounting. All fabrication
files use millimetres; browser meshes use metres, Y up and front -Z.
"""
from pathlib import Path
import base64, copy, gzip, hashlib, json, runpy, subprocess
import xml.etree.ElementTree as ET

import cadquery as cq
import ezdxf
import manifold3d as manifold
import numpy as np
from shapely import union_all
from shapely.affinity import translate
from shapely.geometry import LineString, Point, Polygon, box
import trimesh

ROOT=Path(__file__).resolve().parent
REPO=ROOT.parent.parent
runpy.run_path(str(ROOT/'prepare-battery-v7.py'),run_name='__main__')
original_hashes={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (ROOT/'original').iterdir()}
source_lock=json.loads((ROOT/'original-sha256.json').read_text())
assert original_hashes==source_lock['sha256'],'Preserved user originals differ from the baseline'
# Import only helper definitions. Running the historical converter would
# temporarily overwrite current meshes while another assembly task reads them.
helpers={'__file__':str(ROOT/'convert.py')}
exec((ROOT/'convert.py').read_text().split('\nmodels = {')[0],helpers)
state=json.loads(subprocess.check_output(['node','--input-type=module','-e',
 "import{userChassisModels as models,USER_CHASSIS_FILES as files,CHASSIS_PROFILES as profiles}from'./src/user-chassis.js';"
 "import{ASSEMBLY_V6 as assembly,controllerMountingHolesV6 as h,assemblyMountPointsV6 as m}from'./src/assembly-layout-v6.js';"
 "console.log(JSON.stringify({models,files,profiles,assembly,uno:[...h(false),...h(true)],wideMounts:m('chassis-user-platform-wide')}));"],cwd=REPO,text=True))
assert state['assembly']['revision']==8
a=state['assembly']
models=state['models']; profiles=state['profiles']; files=state['files']
helpers['models']=models
validate_mesh=helpers['validate_mesh']; model_from_mesh=helpers['model_from_mesh']; stl_bytes=helpers['stl_bytes']
validation={}; laser_metadata=helpers['laser_metadata']; meshes={}

def mm(points):return [[float(x)*1000,float(z)*1000] for x,z in points]
def solid_from_mesh(mesh):
 s=manifold.Manifold(manifold.Mesh64(np.asarray(mesh.vertices,dtype=np.float64),np.asarray(mesh.faces,dtype=np.uint64)))
 assert s.status()==manifold.Error.NoError
 return s
def mesh_from_solid(s):
 assert s.status()==manifold.Error.NoError
 t=s.to_mesh64(); m=trimesh.Trimesh(np.asarray(t.vert_properties)[:,:3],np.asarray(t.tri_verts),process=True)
 # The browser and binary STL use float32. Weld only coincident export vertices.
 vertices=(m.vertices/1000).round(9)*1000
 _,keep,inverse=np.unique(vertices.astype(np.float32),axis=0,return_index=True,return_inverse=True)
 m=trimesh.Trimesh(vertices[keep],inverse[m.faces],process=False)
 m.update_faces(m.nondegenerate_faces());m.update_faces(m.unique_faces());m.remove_unreferenced_vertices()
 return m
def extrude_profile(poly,height):
 contours=[np.array([(x,-z) for x,z in list(r.coords)[:-1]]) for r in [poly.exterior,*poly.interiors]]
 return manifold.CrossSection(contours,manifold.FillRule.EvenOdd).extrude(height).transform([[1,0,0,0],[0,0,1,0],[0,-1,0,0]])
def drill(x,z,diameter,height=8,start=-2):
 return manifold.Manifold.cylinder(height,diameter/2,diameter/2,64).transform([[1,0,0,x],[0,0,1,start],[0,-1,0,z]])
def cone(x,z):
 return manifold.Manifold.cylinder(1.5,1.65,3.1,64).transform([[1,0,0,x],[0,0,1,2.5],[0,-1,0,z]])
def capsule(x,z0,z1,width):
 return LineString([(x,z0),(x,z1)]).buffer(width/2,quad_segs=24)
def hole_meta(x,y,z,diameter,role,axis='Y'):
 return {'center':[x/1000,y/1000,z/1000],'diameter':diameter/1000,'through':True,'axis':axis,'role':role}

source_model=helpers['obj_model']('platform-parts.obj',['korpus1','korpus2'],.01,helpers['PLATE'],'Цельная авторская платформа')
source_model,source_mesh=helpers['union_plate'](source_model,'source-v7',True)
source_profile=helpers['projected_outline'](source_mesh)
source_pockets=helpers['pocket_regions'](source_mesh)

def source_profile_with_width(shift):
 if not shift:return source_profile,source_pockets,[]
 split=11.; outer=Polygon(source_profile.exterior)
 sections=[outer.intersection(box(-split,-200,split,200))]
 for sign in [-1,1]:
  part=outer.intersection(box(split,-200,200,200) if sign>0 else box(-200,-200,-split,200))
  sections.append(translate(part,xoff=sign*shift))
  section=outer.intersection(LineString([(sign*split,-200),(sign*split,200)]))
  assert section.geom_type=='LineString'
  x0,x1=sorted([sign*split,sign*(split+shift)])
  sections.append(box(x0,section.bounds[1],x1,section.bounds[3]))
 wide_outer=union_all(sections,grid_size=.000001)
 fixed=[(x,z)for x in [-15,15]for z in [71,94,-64,-94]]
 fixed +=[(x,-37.536)for x in [-22,22]]+[(x,51)for x in [-22.88604,22.88604]]+[(-33.25,63.25)]
 holes=[]; movements=[]
 for i,r in enumerate(source_profile.interiors):
  p=Polygon(r);x,z=p.centroid.x,p.centroid.y
  keep=abs(x)<=split or any(np.hypot(x-fx,z-fz)<.0001 for fx,fz in fixed)
  dx=0 if keep else np.sign(x)*shift
  moved=translate(p,xoff=dx);assert abs(moved.area-p.area)<.000001
  holes.append(moved);movements.append({'sourceLoop':i,'sourceCentreMm':[x,z],'targetCentreMm':[x+dx,z],'translationXMm':dx,'areaMm2':p.area})
 profile=wide_outer.difference(union_all(holes,grid_size=.000001))
 pockets=[translate(p,xoff=np.sign(p.centroid.x)*shift)for p in source_pockets]
 return profile,pockets,movements

plate_reports={}; active=[]; filenames={}; aliases={}
new_holes=[]
for role,points,diameter in [('L298N',a['driver']['holes'],3.3),('UNO',state['uno'],3.3)]:
 for i,(x,z) in enumerate(mm(points)):new_holes.append({'role':role,'id':f'{role}_{i+1}','centerMm':[x,z],'diameterMm':diameter})
battery_slots=[{'role':'AA','z0':5.,'z1':6.,'mountZ':5.},{'role':'AA','z0':38.,'z1':39.,'mountZ':39.},
 {'role':'18650','z0':26.,'z1':28.075,'mountZ':28.075},{'role':'18650','z0':45.,'z1':47.925,'mountZ':47.925}]

for key,shift in [('chassis-user-platform',0),('chassis-user-platform-wide',5)]:
 profile,pockets,movements=source_profile_with_width(shift)
 # Fill only the source servo body opening and its two ear slots before moving
 # the complete mounting pattern 10 mm toward the front. Preserve other bores.
 old_servo=[Polygon(loop) for loop in profile.interiors
   if abs(Polygon(loop).centroid.x)<1 and -82<Polygon(loop).centroid.y<-38]
 profile=union_all([profile,*old_servo])
 # A 0.10 mm manufacturing clearance prevents roundoff in the native TT mesh
 # from cutting into the measured 1 mm underside pocket.
 pockets=[p.buffer(.10,join_style=2) for p in pockets]
 solid=extrude_profile(profile,4)
 for pocket in pockets:solid=solid-extrude_profile(pocket,1)
 cuts=[]
 for h in new_holes:
  x,z=h['centerMm'];solid=solid-drill(x,z,h['diameterMm']);cuts.append(h)
 # The forward deck posts use the shared clear-of-pusher pattern. Original
 # source holes remain available; only new centres with material are drilled.
 frame_mounts=state['wideMounts'] if shift else a['mounts']
 for index,(x,z) in enumerate(mm(frame_mounts)):
  if not profile.contains(Point(x,z)):continue
  solid=solid-drill(x,z,3.3)
  cuts.append({'id':'FRAME_STANDOFF_'+str(index+1),'role':'FRAME_STANDOFF','centerMm':[x,z],'diameterMm':3.3})
 for point in [*a['line']['inset'],a['line']['insetCentre'],*a['line']['front'],a['line']['frontCentre']]:
  x=float(point['x']*1000+(np.sign(point['x'])*shift));z=float(point['z']*1000)
  solid=solid-drill(x,z,3.3)
  cuts.append({'id':'LINE_INSET_'+str(x),'role':'LINE_FRONT' if z< -50 else 'LINE_INSET','centerMm':[x,z],'diameterMm':3.3})
 for x,z in mm(a['range']['underUpperHoles']):
  solid=solid-drill(x,z,3.3)
  cuts.append({'id':f'RANGE_UNDER_{x}','role':'RANGE_UNDER','centerMm':[x,z],'diameterMm':3.3})
 # Existing central holes become deliberate short slots, never fragile webs.
 for slot in battery_slots:solid=solid-extrude_profile(capsule(0,slot['z0'],slot['z1'],4),6).translate([0,-1,0])
 # Direct SG90: its top housing enters this slightly lengthened source window.
 servo_window=box(-6.5,-79.6,6.5,-56.4)
 solid=solid-extrude_profile(servo_window,6).translate([0,-1,0])
 servo_ears=[(-81.6,-81.6),(-54.4,-54.4)]
 for mount_z,old_slot_z in servo_ears:
  solid=solid-drill(0,mount_z,2.2)
 # KCD1 goes into the existing open right rear notch, not a new central hole.
 notch=box(26.8+shift,53.5,40+shift,73.03777)
 solid=solid-extrude_profile(notch,6).translate([0,-1,0])
 for x,z in mm(a['driver']['holes']):solid=solid-cone(x,z)
 mesh=mesh_from_solid(solid.simplify(.00001));meshes[key]=mesh
 report=validate_mesh(mesh,key)
 report.update({'sourceWidthMm':138.11076,'widthMm':138.11076+2*shift,'sideTranslationMm':shift,
  'sourceThroughLoops':movements,'roundHoles':cuts,'batterySlots':battery_slots,'batterySlotWidthMm':4,
  'servoBodyWindow':{'centerMm':[0,-68],'sizeMm':[13,23.2]},
  'servoMountSlots':[{'mountCentreMm':[0,z],'connectedToSourceSlotCentreMm':[0,old],'widthMm':2.2}for z,old in servo_ears],
  'largeSwitchNotch':{'boundsMm':list(notch.bounds),'expandedInwardMm':1.2,'existingOuterNotchPreserved':True},
  'countersinks':[{'centerMm':[x,z],'throughDiameterMm':3.3,'mouthDiameterMm':6.2,'depthMm':1.5,'side':'top'}for x,z in mm(a['driver']['holes'])],
  'sourcePockets':{'count':len(pockets),'depthMm':1,'side':'underside'},'noCentralKCD1Window':True})
 validation[key]=report;plate_reports[key]=report
 model=model_from_mesh(mesh,copy.deepcopy(source_model),f'Основание {138+2*shift:g} мм · прямое крепление v8')
 model.update({'geometryLevel':'user-original-profile-minimal-mounting-v7','revision':8,'sourceWidthIncreaseMm':2*shift,
  'volumeMm3':float(mesh.volume),'massEstimateKg':float(mesh.volume)*1.24e-6,
  'mountingHolesV7':[hole_meta(h['centerMm'][0],0,h['centerMm'][1],h['diameterMm'],h['role'])for h in cuts],
  'manufacturingNote':'Два одинаковых цельных яруса. SG90 крепится ушками прямо снизу, держатель батарей и макетка — непосредственно к пластине. Зенковки L298N Ø6,2 глубиной 1,5 мм сверху; моторные карманы 1 мм снизу. Пазы батарей используют исходные отверстия и требуют широких шайб M2. Большой выключатель — в исходной правой выемке.'})
 models[key]=model
 profiles[key].update({'revision':8,'mounts':a['mounts'] if not shift else state['wideMounts'],
  'servoCutout':{'center':[0,.004,-.068],'size':[.013,.0232],'through':True},
  'servoDirectMount':{'origin':[0,0,-.06825],'earPlaneY':.0184,'earHoles':[[0,-.0816],[0,-.0544]],'fastener':'M2 pan head diameter 3.8 mm with nuts; no washer; round 2.2 mm mounting bores'},
  'auxSwitchCutout':{'center':[(33.4+shift)/1000,.004,.06325],'size':[.0132,.01953777],'through':True,'openSide':'right'},
  'twoIdenticalDecks':True,'newMountingHoles':model['mountingHolesV7'],'countersinks':report['countersinks']})
 filenames[key]=f'user-platform-200x{138+2*shift:g}x4-v8';active.append(key)
 aliases['topPlate-user-copy' if not shift else 'topPlate-user-wide-copy']=(key,f'Верхний ярус {138+2*shift:g} мм · копия основания v8')

def register_part(key,filename,part,name,holes,note,**extra):
 shape=part.val() if hasattr(part,'val')else part
 vs,fs=shape.tessellate(.07,.3)
 mesh=trimesh.Trimesh(np.array([[v.x,v.z,-v.y]for v in vs]),np.array(fs),process=True)
 mesh=mesh_from_solid(solid_from_mesh(mesh));meshes[key]=mesh
 validation[key]=validate_mesh(mesh,key)
 models[key]=model_from_mesh(mesh,{'sourceKind':'authored-adapter','geometryLevel':'authored-fabrication','fabrication':True,
  'revision':8,'mountingHoles':holes,'manufacturingNote':note,'volumeMm3':float(mesh.volume),
  'massEstimateKg':float(mesh.volume)*1.24e-6,**extra},name)
 cq.exporters.export(shape,str(ROOT/(filename+'.step')))
 filenames[key]=filename;active.append(key)

def eye_holder(ping):
 suffix='ping' if ping else 'hcsr04';cap_x=12.7 if ping else 13.;cap_y=17.6 if ping else 17.
 board_holes=[[-20.32,9.54],[20.32,25.796]]if ping else[[-20.5,8.5],[20.5,25.5]]
 sensor_bore=3.3 if ping else 2.3
 # CQ X/Y/Z => scene X/-Z/Y. A single wall joins the two U-shaped feet.
 base=cq.Workplane('XY').box(52,25.3,3,centered=(True,True,False)).translate((0,-9.35,0))
 base=base.cut(cq.Workplane('XY').box(13.6,22.3,4,centered=(True,True,False)).translate((0,-11.15,0)))
 wall=cq.Workplane('XY').box(49,3,29.5,centered=(True,True,False)).translate((0,1.8,0))
 part=base.union(wall)
 for x in [-cap_x,cap_x]:
  part=part.cut(cq.Workplane('XZ').center(x,cap_y).circle(8.35).extrude(8,both=True))
 for x,y in board_holes:
  part=part.cut(cq.Workplane('XZ').center(x,y).circle(sensor_bore/2).extrude(8,both=True))
 for x in [-15,15]:part=part.cut(cq.Workplane('XY').center(x,-15).circle(1.65).extrude(3))
 holes=[hole_meta(x,0,15,3.3,'platform')for x in [-15,15]]
 holes +=[hole_meta(x,y,-1.8,sensor_bore,'sensor','Z')for x,y in board_holes]
 register_part('range-eye-holder-'+suffix+'-v7','range-eye-holder-'+suffix+'-v7',part,
  'Кронштейн с окнами · '+('PING'if ping else'HC-SR04'),holes,
  'Одна цельная L-деталь. Глаза датчика проходят окна Ø16,7 мм спереди, плата крепится сзади двумя винтами. Основание непосредственно на пластине: без отдельных втулок. Тот же кронштейн переворачивается под верхний ярус при верхнем SG90. Центральный U-канал оставляет место выводам и корпусу SG90.',
  mountingReference='raw-sensor-front-frame',sensorId='sensor-ping3'if ping else'sensor-hcsr04',
  sensorRawPosition=[0,.007,0],platformPattern=[[-.015,.015],[.015,.015]],
  eyeOpenings=[{'center':[x/1000,cap_y/1000,-.0018],'diameter':.0167,'axis':'Z'}for x in [-cap_x,cap_x]],
  bodyHeight=.0295,footThickness=.003,boardFrontGap=.0003,threadedStandoffsRequired=False,
  reversibleMount=True,printQuantity=1)

eye_holder(False);eye_holder(True)
spacer=cq.Workplane('XY').polygon(6,7).extrude(4).cut(cq.Workplane('XY').circle(1.65).extrude(4))
register_part('board-spacer-4-v7','board-spacer-4-v7',spacer,'Изолирующая проставка L298N · 4 мм',
 [hole_meta(0,2,0,3.3,'M3')],'Четыре одинаковые изолирующие опоры между обратной стороной L298N и днищем. Можно заменить нейлоновыми проставками 4 мм. Винты M3×12 потай сверху и гайки под платой.',
 nominalHeight=.004,boreType='M3-through-no-thread',printQuantity=4)

# Retain only active manufacturing components in the current module/manifest.
# Historical v6 files remain on disk and in Git, but are not current downloads.
retained=['chassis-user-oval','mount-user-tt','caster-riser-user','topPlate-user','caster-adapter-v5','servo-adapter-oval-v5','pusher-arm-v6']
for key in retained:
 assert key in models,key
 current=files.get(key,[])
 stl=next(f for f in current if f['filename'].endswith('.stl'))
 filenames[key]=Path(stl['filename']).stem;active.append(key)
 model=models[key]
 parts=[trimesh.Trimesh(np.array(p['positions']).reshape(-1,3)*1000,np.array(p['indices']).reshape(-1,3),process=True)for p in model['parts']]
 mesh=trimesh.util.concatenate(parts);meshes[key]=mesh
 validation[key]=validate_mesh(mesh,key)
 aliases['topPlate-oval-copy']=('chassis-user-oval','Верхняя копия овальной платформы')

all_files={}
def add_file(key,path,label,note):
 mime={'.stl':'model/stl','.step':'model/step','.svg':'image/svg+xml','.dxf':'application/dxf'}[path.suffix]
 all_files.setdefault(key,[]).append({'filename':path.name,'mime':mime,'label':label,'description':note,
  'gzipBase64':base64.b64encode(gzip.compress(path.read_bytes(),mtime=0)).decode(),'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})

def add_countersink_layers(key,filename):
 doc=ezdxf.readfile(ROOT/(filename+'.dxf'));doc.layers.new('COUNTERSINK_TOP_1P5MM',dxfattribs={'color':5})
 for c in plate_reports[key]['countersinks']:doc.modelspace().add_circle((c['centerMm'][0],-c['centerMm'][1]),3.1,dxfattribs={'layer':'COUNTERSINK_TOP_1P5MM'})
 doc.saveas(ROOT/(filename+'.dxf'))
 p=ROOT/(filename+'.svg');text=p.read_text();extra='<g id="COUNTERSINK_TOP_1P5MM" fill="none" stroke="#245bc4" stroke-width="0.12" data-operation="countersink-top" data-depth-mm="1.5">'
 for c in plate_reports[key]['countersinks']:extra+=f'<circle cx="{c["centerMm"][0]}" cy="{c["centerMm"][1]}" r="3.1"/>'
 p.write_text(text.replace('</svg>',extra+'</g></svg>'))
 laser_metadata[key]['operationLayers'].append('COUNTERSINK_TOP_1P5MM')
 laser_metadata[key]['countersinks']=plate_reports[key]['countersinks']
 laser_metadata[key]['note']+=' Синий COUNTERSINK_TOP_1P5MM — четыре зенковки Ø6,2×1,5 мм сверху, отдельная обработка после резки.'

for key in active:
 model=models[key];filename=filenames[key]
 if key not in retained:
  data=stl_bytes(model);data=b'ASA v8; mm; one solid; XY bed, Z up'.ljust(80,b' ')+data[80:]
  (ROOT/(filename+'.stl')).write_bytes(data)
 readback=trimesh.load_mesh(ROOT/(filename+'.stl'),process=True)
 validation[key]['stlRoundTrip']=validate_mesh(readback,filename)
 add_file(key,ROOT/(filename+'.stl'),'STL · целая деталь','Одно замкнутое тело, миллиметры, масштаб 100%.')
 if key in plate_reports:
  helpers['write_laser'](key,filename,meshes[key],has_pockets=True);add_countersink_layers(key,filename)
  for ext in ['dxf','svg']:add_file(key,ROOT/(filename+'.'+ext),ext.upper()+' · акрил 1:1',laser_metadata[key]['note'])
 elif key in retained:
  for ext in ['dxf','svg']:
   path=ROOT/(filename+'.'+ext)
   if path.exists():add_file(key,path,ext.upper()+' · акрил 1:1','Контуры в миллиметрах, масштаб 1:1. Проверьте инструкцию выбранной детали.')
 step=ROOT/(filename+'.step')
 if step.exists():add_file(key,step,'STEP · редактируемая деталь','Твердотельная модель в миллиметрах.')

mount_files={'controller-uno':[],'driver-l298n':['board-spacer-4-v7'],
 'battery-2x18650':[],'battery-3aa':[],'battery-4aa':[],'battery-6aa':[],'battery-8aa':[],
 'breadboard-mini170':[],'sensor-hcsr04':['range-eye-holder-hcsr04-v7'],'sensor-ping3':['range-eye-holder-ping-v7'],
 'lineSensor-tcrt5000':[],'servo-sg90':['pusher-arm-v6'],'caster-swivel-21':['caster-riser-user']}

assert original_hashes=={p.name:hashlib.sha256(p.read_bytes()).hexdigest()for p in(ROOT/'original').iterdir()}
models={k:models[k]for k in active}
profiles={k:v for k,v in profiles.items()if k in ['chassis-user-platform','chassis-user-platform-wide','chassis-user-oval']}
manifest={'formatVersion':8,'assemblyContract':'src/assembly-layout-v6.js','models':[],
 'profiles':profiles,'laser':laser_metadata,'plateOperations':plate_reports,'mountFileMap':mount_files,
 'originalsPreserved':True,'originalSha256':original_hashes,'originalBaselineRevision':source_lock['baselineRevision'],'sameUpperAndLowerFile':True,
 'purchasedMountingParts':{'Arduino':'4×M3 female/female 6 mm, short screws both sides',
 'line':'M3 female/female 25 mm for front TT65 sensors; 30 mm for inset alternative, short screws both sides',
 'battery':'2×M2 countersunk screws before cells, OD6 washers and nuts below plate',
 'breadboard':'self-adhesive base directly on plate'}}
for k in active:manifest['models'].append({**{name:v for name,v in models[k].items()if name!='parts'},'id':k,
 'downloadFiles':[{name:v for name,v in f.items()if name!='gzipBase64'}for f in all_files[k]],'validation':validation[k]})
for alias,(base,name)in aliases.items():manifest['models'].append({'id':alias,'name':name,'derivedFrom':base,'sameGeometryAndFiles':True})
js='/* Direct mounting v8; SG90 +10mm, front sensors and inward posts. Preserved original CAD and reproducible fabrication files. */\n'
js+='export const userChassisModels='+json.dumps(models,separators=(',',':'),ensure_ascii=False)+';\n'
js+='export const USER_CHASSIS_FILES='+json.dumps(all_files,separators=(',',':'),ensure_ascii=False)+';\n'
js+='export const CHASSIS_PROFILES='+json.dumps(profiles,separators=(',',':'),ensure_ascii=False)+';\n'
js+='export const MOUNT_FILES_V7='+json.dumps(mount_files,separators=(',',':'),ensure_ascii=False)+';\n'
js+='export const MOUNT_FILES_V6=MOUNT_FILES_V7;\n'
for alias,(base,name)in aliases.items():
 js+=f'userChassisModels[{json.dumps(alias)}]={{...userChassisModels[{json.dumps(base)}],name:{json.dumps(name,ensure_ascii=False)},derivedFrom:{json.dumps(base)}}};\n'
 js+=f'USER_CHASSIS_FILES[{json.dumps(alias)}]=USER_CHASSIS_FILES[{json.dumps(base)}];\n'
(REPO/'src/user-chassis.js').write_text(js)
(ROOT/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
(ROOT/'manifest-v8.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
(ROOT/'mounting-validation-v8.json').write_text(json.dumps({'plateOperations':plate_reports,'originalSha256':original_hashes},ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'activeModels':len(active),'moduleBytes':len(js.encode()),'activeDownloadFiles':sum(map(len,all_files.values())),
 'newEyeHolders':['range-eye-holder-hcsr04-v7','range-eye-holder-ping-v7'],'originalsPreserved':True},ensure_ascii=False,indent=2))
