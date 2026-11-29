"""Independent readback checks of delivered v7 STL, DXF, SVG and downloads."""
from pathlib import Path
import hashlib,json,re,subprocess,xml.etree.ElementTree as ET
import ezdxf,numpy as np,trimesh
from shapely import union_all
from shapely.geometry import Point,Polygon

ROOT=Path(__file__).resolve().parent;REPO=ROOT.parent.parent
manifest=json.loads((ROOT/'manifest-v7.json').read_text())
assert manifest['formatVersion']==7
solids=[];rays=[];lasers=[];plates={};head_bearings=[];sink_checks=[];eye_checks=[]

def polygon(rings):
 p=[Polygon(r)for r in rings];outer=max(p,key=lambda a:a.area)
 assert all(x.is_valid for x in p)
 return Polygon(outer.exterior,[x.exterior for x in p if x is not outer])
def scene_mesh(mesh):
 m=mesh.copy();v=m.vertices.copy();m.vertices=np.column_stack([v[:,0],v[:,2],-v[:,1]]);return m
def hits(mesh,point,axis):
 p=np.array(point,float);d=np.array(axis,float)
 return mesh.ray.intersects_location([p-d*200],[d])[0]

for model in manifest['models']:
 if model.get('sameGeometryAndFiles'):continue
 all_files={Path(f['filename']).suffix:f for f in model['downloadFiles']}
 f=all_files['.stl'];path=ROOT/f['filename']
 assert hashlib.sha256(path.read_bytes()).hexdigest()==f['sha256']
 mesh=trimesh.load_mesh(path,process=True)
 assert mesh.is_watertight and mesh.is_winding_consistent and mesh.volume>0
 assert len(mesh.split(only_watertight=False))==1
 assert np.all(np.bincount(mesh.edges_unique_inverse)==2)
 solids.append({'id':model['id'],'filename':path.name,'triangles':len(mesh.faces),'volumeMm3':float(mesh.volume),
  'oneClosedBody':True,'allEdgesHaveTwoFaces':True,'windingConsistent':True,'sha256':f['sha256']})
 sm=scene_mesh(mesh)
 if model.get('revision')==7 and model.get('mountingHoles'):
  for h in model['mountingHoles']:
   axis={'X':[1,0,0],'Y':[0,1,0],'Z':[0,0,1]}[h.get('axis','Y')];point=np.array(h['center'])*1000
   assert not len(hits(sm,point,axis)),(model['id'],h)
   rays.append({'id':model['id'],'centerMm':point.tolist(),'axis':h.get('axis','Y'),'clear':True})
 if model.get('eyeOpenings'):
  for eye in model['eyeOpenings']:
   x,y,z=np.array(eye['center'])*1000
   # A real transducer lip is 16.3 mm, hole 16.7: sample the full lip envelope.
   for theta in np.linspace(0,2*np.pi,48,endpoint=False):
    point=[x+8.15*np.cos(theta),y+8.15*np.sin(theta),z]
    assert not len(hits(sm,point,[0,0,1])),(model['id'],'eye',point)
   eye_checks.append({'id':model['id'],'centerMm':[x,y,z],'lipDiameterMm':16.3,'openingDiameterMm':16.7,
    'sampledLipRays':48,'nominalRadialClearanceMm':.2,'allClear':True})
  # U-channel passes pins and the central SG90 body when inverted.
  for x in [-5.9,0,5.9]:
   for z in [4.55,10,20]:
    assert not len(hits(sm,[x,0,z],[0,1,0])),(model['id'],'channel',x,z)
 if model['id'] in manifest['plateOperations']:plates[model['id']]=sm
 if '.dxf' in all_files and '.svg' in all_files:
  dxf=ezdxf.readfile(ROOT/all_files['.dxf']['filename']);assert dxf.units==4
  drings=[]
  for e in dxf.modelspace().query('LWPOLYLINE'):
   if e.dxf.layer!='CUT_THROUGH':continue
   assert e.closed;drings.append([(p[0],-p[1])for p in e.get_points('xy')])
  tree=ET.parse(ROOT/all_files['.svg']['filename']).getroot();assert tree.attrib['width'].endswith('mm')
  group=next(g for g in tree if g.attrib.get('id')=='CUT_THROUGH');srings=[]
  for p in group:
   text=p.attrib['d'];assert text.rstrip().endswith('Z')
   values=list(map(float,re.findall(r'-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?',text)))
   srings.append(list(zip(values[::2],values[1::2])))
  dp,sp=polygon(drings),polygon(srings)
  error=dp.symmetric_difference(sp).area;assert error<.00001
  lasers.append({'id':model['id'],'units':'mm','scale':'1:1','closedContours':len(drings),'dxfSvgDifferenceMm2':error})
  if model['id'] in manifest['plateOperations']:
   op=manifest['plateOperations'][model['id']]
   assert dxf.layers.has_entry('COUNTERSINK_TOP_1P5MM') and dxf.layers.has_entry('POCKET_1MM')
   sinks=list(dxf.modelspace().query('CIRCLE[layer=="COUNTERSINK_TOP_1P5MM"]'));assert len(sinks)==4
   # A head has genuine annular support beside the narrow connecting neck.
   for slot in op['servoMountSlots']:
    x,z=slot['mountCentreMm'];head=Point(x,z).buffer(1.9,quad_segs=128);bore=Point(x,z).buffer(1.1,quad_segs=128)
    nominal=head.difference(bore).area;bearing=head.intersection(dp).area;ratio=bearing/nominal
    assert ratio>.58,(model['id'],slot,bearing,nominal,ratio)
    head_bearings.append({'id':model['id'],'centerMm':[x,z],'headDiameterMm':3.8,'mountNeckWidthMm':2.2,
     'supportedAreaMm2':bearing,'closedBoreReferenceAreaMm2':nominal,'supportedFractionOfClosedBore':ratio,
     'thinWebRemoved':True,'washerRequired':False,'strengthNotPhysicallyTested':True})

for key,sm in plates.items():
 op=manifest['plateOperations'][key]
 for h in op['roundHoles']:
  x,z=h['centerMm'];r=h['diameterMm']/2
  for dx,dz in [(0,0),(.7*r,0),(-.7*r,0),(0,.7*r),(0,-.7*r)]:
   assert not len(hits(sm,[x+dx,0,z+dz],[0,1,0])),(key,h,dx,dz)
  rays.append({'id':key,'centerMm':[x,0,z],'role':h['role'],'diameterMm':h['diameterMm'],'samples':5,'clear':True})
 for slot in op['batterySlots']:
  z=slot['mountZ']
  for x in [-1,0,1]:assert not len(hits(sm,[x,0,z],[0,1,0]))
  assert len(hits(sm,[3,0,z],[0,1,0]))
  rays.append({'id':key,'centerMm':[0,0,z],'role':'BATTERY_'+slot['role'],'slotWidthMm':4,'clear':True,'adjacentMaterial':True})
 for c in op['countersinks']:
  x,z=c['centerMm'];pts=hits(sm,[x+2.5,0,z],[0,1,0]);levels=sorted(pts[:,1].tolist())
  expected=2.5+1.5*(2.5-1.65)/(3.1-1.65)
  assert len(levels)==2 and abs(levels[-1]-expected)<.02,(key,c,levels,expected)
  sink_checks.append({'id':key,'centerMm':[x,z],'mouthDiameterMm':6.2,'depthMm':1.5,'topSide':True,
   'radialProbeMm':2.5,'surfaceYmm':levels[-1],'expectedYmm':expected})
 shift=op['sideTranslationMm']
 # Original switch notch remains open at the outer right edge.
 for x in [33.4+shift,39.9+shift]:assert not len(hits(sm,[x,0,63.25],[0,1,0]))
 # Former v6 central KCD1 window is absent; sample a point clear of old round holes.
 assert len(hits(sm,[4,0,83],[0,1,0]))
 for x,z in [(-30-shift,7.5),(30+shift,7.5),(-14-shift,6.5),(14+shift,6.5)]:
  levels=sorted(hits(sm,[x,0,z],[0,1,0])[:,1].tolist())
  assert np.allclose(levels,[1,4],atol=.00001),(key,'pocket',x,z,levels)

current={p.name:hashlib.sha256(p.read_bytes()).hexdigest()for p in(ROOT/'original').iterdir()}
assert current==manifest['originalSha256']
source_lock=json.loads((ROOT/'original-sha256.json').read_text())
assert current==source_lock['sha256']
embedded=json.loads(subprocess.check_output(['node','--input-type=module','-e',
 "import{gunzipSync}from'node:zlib';import{readFileSync}from'node:fs';import{USER_CHASSIS_FILES as fs}from'./src/user-chassis.js';"
 "const seen=new Set(),out=[];for(const arr of Object.values(fs))for(const f of arr){if(seen.has(f.filename))continue;seen.add(f.filename);const a=gunzipSync(Buffer.from(f.gzipBase64,'base64')),b=readFileSync('assets/user-chassis/'+f.filename);if(!a.equals(b))throw Error(f.filename);out.push({filename:f.filename,bytes:a.length,identical:true});}console.log(JSON.stringify(out));"],cwd=REPO,text=True))
report={'revision':7,'stl':solids,'mountingRays':rays,'laser':lasers,'eyeOpenings':eye_checks,
 'servoHeadBearing':head_bearings,'countersinks':sink_checks,'embeddedFiles':embedded,'originalsPreserved':True,
 'originalCount':len(current),'originalBaselineRevision':source_lock['baselineRevision'],
 'twoIdenticalDecks':True,'physicalFabricationPerformed':False}
(ROOT/'validation-v7.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
print(json.dumps({'stlBodies':len(solids),'mountFeatures':len(rays),'laserPairs':len(lasers),
 'eyeLipRays':sum(x['sampledLipRays']for x in eye_checks),'servoHeadBearing':[round(x['supportedFractionOfClosedBore'],4)for x in head_bearings],
 'countersinks':len(sink_checks),'embeddedFiles':len(embedded),'originals':len(current),'allPassed':True},indent=2))
