"""Actual reconstructed round-v9 geometry. Open source meshes remain open."""
import json,tempfile,hashlib,base64,gzip
from pathlib import Path
import numpy as np,trimesh,manifold3d as md
ROOT=Path(__file__).resolve().parents[1]
data=json.loads((Path(tempfile.gettempdir())/'asa-round-v9-meshes.json').read_text())
geometries=data['geometries']; cache={}; failures=[]; unresolved=[]; checks=[]; booleans=0; separated=0; contacts=0; threaded=[]; analytical=[]; open_resolved=[]; internal=[]
def load(p):
 key=p['geometry']+str(p['matrix'])
 if key in cache:return cache[key]
 g=geometries[p['geometry']];v=np.asarray(g['positions']).reshape(-1,3)
 v=(np.column_stack([v,np.ones(len(v))])@np.asarray(p['matrix']).reshape(4,4))[:,:3]*1000
 f=np.asarray(g['indices']).reshape(-1,3)if g['indices']else np.arange(len(v)).reshape(-1,3)
 mesh=trimesh.Trimesh(v,f,process=True);mesh.merge_vertices(digits_vertex=7)
 # CAD tessellation can emit a zero-area triangle at a spherical pole. Remove
 # only degenerate/duplicate faces; do not cap or otherwise close any surface.
 mesh.update_faces(mesh.nondegenerate_faces());mesh.update_faces(mesh.unique_faces());mesh.remove_unreferenced_vertices()
 if mesh.volume<0:mesh.invert()
 item={'bounds':mesh.bounds,'mesh':mesh,'name':p['name'],'role':p.get('role'),'solid':None}
 cache[key]=item;return item
def solid(item):
 if item['solid'] is not None:return item['solid']
 m=item['mesh']
 if not m.is_watertight:return None
 s=md.Manifold(md.Mesh64(m.vertices,np.asarray(m.faces,dtype=np.uint64)))
 if s.status()!=md.Error.NoError:return None
 item['solid']=s;return s
def clip_plane(poly,axis,bound,greater):
 if not len(poly):return []
 out=[]
 for a,b in zip(poly,[*poly[1:],poly[0]]):
  ai=a[axis]>=bound if greater else a[axis]<=bound
  bi=b[axis]>=bound if greater else b[axis]<=bound
  if ai:out.append(a)
  if ai!=bi:
   t=(bound-a[axis])/(b[axis]-a[axis]);out.append(a+(b-a)*t)
 return out
def clipped_vertices(meshes,x0,x1):
 points=[]
 for item in meshes:
  for tri in item['mesh'].triangles:
   if tri[:,0].max()<x0 or tri[:,0].min()>x1:continue
   poly=clip_plane(list(tri),0,x0,True);poly=clip_plane(poly,0,x1,False);points.extend(poly)
 return np.asarray(points)
for case in data['cases']:
 objects={k:[load(p)for p in o['meshes']]for k,o in case['objects'].items()}
 housing=next(m for m in objects['caster']if m['name']=='Pololu 953 housing reconstruction')
 ball=next(m for m in objects['caster']if m['name']=='Steel ball Ø12.7')
 housing_solid,ball_solid=solid(housing),solid(ball)
 volume=abs((housing_solid^ball_solid).volume())
 internal.append({'case':case['name'],'pair':['caster housing','caster ball'],'overlapMm3':volume,'minimumGapMm':housing_solid.min_gap(ball_solid,1)})
 if volume>.001:failures.append({'case':case['name'],'pair':['caster housing','caster ball'],'volumeMm3':volume})
 # Internal battery fit matters: its fasteners live in the same parent group,
 # so intercomponent checks alone cannot detect a screw head entering a cell.
 cells=[m for m in objects['battery']if m['name'].startswith('18650 cell')or m['name']=='pp3-visible-cell']
 fixtures=[m for m in objects['battery']if m['role']=='batteryFasteners'or m['name']in ['1047 dimensional holder reference','PP3 prepared countersunk floor']or m['name'].startswith('solder contact')]
 for cell in cells:
  for fixture in fixtures:
   depth=np.minimum(cell['bounds'][1],fixture['bounds'][1])-np.maximum(cell['bounds'][0],fixture['bounds'][0])
   volume=0
   if np.all(depth>1e-5):
    a,b=solid(cell),solid(fixture)
    if a is None or b is None:unresolved.append({'case':case['name'],'pair':['battery cell',fixture['name']],'reason':'internal open mesh'});continue
    volume=abs((a^b).volume())
   internal.append({'case':case['name'],'pair':[cell['name'],fixture['name']or fixture['role']],'overlapMm3':volume})
   if volume>.001:failures.append({'case':case['name'],'pair':['battery internal',cell['name'],fixture['name']],'volumeMm3':volume})
 proven=set()
 for side,sign in [('Left',-1),('Right',1)]:
  motor='motor'+side;wheel='wheel'+side
  pts=clipped_vertices(objects[motor],*sorted([sign*47.5,sign*66.5]))
  radial=np.linalg.norm(pts[:,[1,2]]-[21,-8.5],axis=1)
  radial_margin=1.55-radial.max();flat_margin=np.min(sign*(pts[:,2]+8.5)+1.15)
  wheel_ok=radial_margin>=-1e-5 and flat_margin>=-1e-5
  analytical.append({'case':case['name'],'pair':[motor,wheel],'method':'Every original triangle is clipped to the wheel axial slab. All resulting polygon vertices lie in the convex D-bore prism; therefore their complete faces do also. No invented end caps.','axialEngagementMm':float(np.max(sign*pts[:,0])-47.5),'minimumRadialMarginMm':float(radial_margin),'minimumFlatMarginMm':float(flat_margin),'passed':bool(wheel_ok)})
  if wheel_ok:proven.add((motor,wheel))
  # The saddle is mirrored with the motor. Check every clipped original face
  # against the exact convex empty profile in each of three axial slabs.
  margins=[];slabs=[]
  for slab,x0,x1 in [('front',-5.859955,-4.359955),('main',-4.359955,5.061515),('rear',5.061515,6.661515)]:
   center=sign*38.138385
   pts=clipped_vertices(objects[motor],*sorted([center-sign*x0,center-sign*x1]))
   if not len(pts):continue
   yy=pts[:,1]-14.2;zz=np.abs(pts[:,2]+8.5)
   if slab=='front':margin=min(np.min(yy-4.6),np.min(2.2-zz))
   elif slab=='main':margin=min(np.min(yy-1.6),np.min(6.2-zz))
   else:margin=min(np.min(yy-1.6),np.min(6.2-zz),np.min(4.6+(yy-1.6)*(1.6/2.2)-zz))
   margins.append(margin);slabs.append({'slab':slab,'minimumClearanceMm':float(margin),'clippedVertices':len(pts)})
  margin=min(margins);clamp_ok=margin>=-1e-5
  analytical.append({'case':case['name'],'pair':[motor,'motorMounts'],'method':'Every original open N20 triangle is clipped to front shaft stop, main chamber and rear chamfered shoulder slabs. All resulting vertices are tested against their exact convex CAD empty profiles. No surface is capped or approximated by a solid box.','minimumClearanceMm':float(margin),'slabs':slabs,'passed':bool(clamp_ok)})
  if clamp_ok:proven.add((motor,'motorMounts'))
 for left,right in case['pairs']:
  mating=left=='standoffs'and right=='fasteners'
  maximum=0;tested=0;unclosed=[]
  for a in objects[left]:
   for b in objects[right]:
    depth=np.minimum(a['bounds'][1],b['bounds'][1])-np.maximum(a['bounds'][0],b['bounds'][0])
    if np.any(depth<0):separated+=1;continue
    if min(depth)<1e-5:contacts+=1;continue
    sa,sb=solid(a),solid(b)
    if sa is None or sb is None:
     unclosed.append({'leftBody':a['name'],'rightBody':b['name'],'openLeft':sa is None,'openRight':sb is None});continue
    volume=abs((sa^sb).volume());tested+=1;booleans+=1;maximum=max(maximum,volume)
    if volume>.001:
     row={'case':case['name'],'pair':[left,right],'leftBody':a['name'],'rightBody':b['name'],'volumeMm3':volume}
     if mating:threaded.append(row)
     else:failures.append(row)
  checks.append({'case':case['name'],'pair':[left,right],'booleanPairs':tested,'maximumOverlapMm3':maximum,'unresolvedPairs':len(unclosed)})
  if unclosed:
   row={'case':case['name'],'pair':[left,right],'bodies':unclosed}
   if (left,right)in proven:open_resolved.append(row)
   elif mating:threaded.append({**row,'note':'Decorative open helical thread in the deliberately engaged M3 mating pair.'})
   else:unresolved.append(row)
 print(case['name'],'complete; cumulative overlaps',len(failures),'open source pairs',len(unresolved),flush=True)
manifest=json.loads((ROOT/'assets/round-v9/manifest.json').read_text());fabrication=[]
for f in manifest['files']:
 path=ROOT/'assets/round-v9'/f['filename'];result={'filename':f['filename'],'sha256Matches':hashlib.sha256(path.read_bytes()).hexdigest()==f['sha256']}
 if path.suffix=='.stl':
  mesh=trimesh.load_mesh(path,process=True)
  result.update(watertight=bool(mesh.is_watertight),positiveVolume=bool(mesh.volume>0),connectedBodies=len(mesh.split(only_watertight=False)),boundsMm=mesh.bounds.tolist(),volumeMm3=float(mesh.volume))
 fabrication.append(result)
# Verify the manufactured bores in actual STL and both laser formats.
import math,xml.etree.ElementTree as ET,ezdxf
mountmap=json.loads((ROOT/'assets/round-v9/mounting-map.json').read_text())
plate=trimesh.load_mesh(ROOT/'assets/round-v9/round-160-plate-v9.stl',process=True)
mounting_rays=[];web_checks=[]
for i,h in enumerate(mountmap['holes']):
 x,z,r=h['x'],h['z'],h['diameter']/2
 pts=np.array([[x,-z,-1]]+[[x+(r+.3)*math.cos(k*math.pi/16),-z+(r+.3)*math.sin(k*math.pi/16),-1]for k in range(32)])
 hits=plate.ray.intersects_any(pts,np.tile([0,0,1],(len(pts),1)))
 mounting_rays.append({'xMm':x,'zMm':z,'diameterMm':r*2,'axisClear':not bool(hits[0]),'bearingSamples':int(hits[1:].sum()),'passed':not bool(hits[0])and bool(hits[1:].all())})
 web_checks.append(80-math.hypot(x,z)-r)
 for other in mountmap['holes'][i+1:]:web_checks.append(math.hypot(x-other['x'],z-other['z'])-r-other['diameter']/2)
 for cut in mountmap['cutouts']:
  dx=max(abs(x-cut['x'])-cut['width']/2,0);dz=max(abs(z-cut['z'])-cut['depth']/2,0)
  web_checks.append(math.hypot(dx,dz)-r)
svg=ET.parse(ROOT/'assets/round-v9/round-160-plate-v9.svg');svgcircles=[e for e in svg.iter()if e.tag.endswith('circle')and float(e.attrib['r'])<10]
dxf=ezdxf.readfile(ROOT/'assets/round-v9/round-160-plate-v9.dxf');dxfholes=[e for e in dxf.modelspace().query('CIRCLE')if e.dxf.radius<10]
laser_checks=[]
for h in mountmap['holes']:
 svgok=any(abs(float(e.attrib['cx'])-h['x'])<1e-6 and abs(float(e.attrib['cy'])-h['z'])<1e-6 and abs(float(e.attrib['r'])-h['diameter']/2)<1e-6 for e in svgcircles)
 dxfok=any(abs(e.dxf.center[0]-h['x'])<1e-6 and abs(e.dxf.center[1]+h['z'])<1e-6 and abs(e.dxf.radius-h['diameter']/2)<1e-6 for e in dxfholes)
 laser_checks.append({'xMm':h['x'],'zMm':h['z'],'svg':svgok,'dxf':dxfok})
stale=[f for f,h in data['sourceSha256'].items()if hashlib.sha256((ROOT/f).read_bytes()).hexdigest()!=h]
report={'revision':9,'physicalTest':False,'method':'Unscaled installed triangle meshes; separated AABBs prove nonintersection; positive overlapping closed meshes use Manifold Boolean. Original open N20 material meshes stay open; exact clipped triangles are tested against convex clamp/bore chambers. Intentional conventional thread engagement is separately reported. Float32 contact tolerance 1e-5 mm, volume tolerance 0.001 mm³.','cases':len(data['cases']),'pairChecks':len(checks),'booleanPairs':booleans,'separatedMeshPairs':separated,'contactMeshPairs':contacts,'failures':failures,'unresolvedOpenSourcePairs':unresolved,'analyticallyResolvedOpenSourcePairs':open_resolved,'openSourceFitChecks':analytical,'intendedThreadEngagement':threaded,'internalGeometryChecks':internal,'checks':checks,'mountChecks':data['mountMatches'],'fabrication':fabrication,'kinematics':data['kinematics'],'mountingRays':mounting_rays,'minimumPlanarWebMm':min(web_checks),'laserHoleChecks':laser_checks,'sourceSha256':data['sourceSha256'],'staleSources':stale}
(ROOT/'qa/round-v9-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
(ROOT/'qa/round-v9-fabrication-report.json').write_text(json.dumps({'physicalTest':False,'files':fabrication},indent=2)+'\n')
print(json.dumps({'cases':report['cases'],'pairChecks':len(checks),'booleanPairs':booleans,'failures':len(failures),'unresolvedOpenSourcePairs':len(unresolved),'missingHoles':len([h for h in data['mountMatches']if not h['matched']]),'stlWatertight':[f['watertight']for f in fabrication if'watertight'in f],'staleSources':stale,'minimumWebMm':min(web_checks),'failedMountingRays':sum(not r['passed']for r in mounting_rays)}))
if failures or unresolved or stale or min(web_checks)<1.5 or any(not r['passed']for r in mounting_rays)or any(not h['svg']or not h['dxf']for h in laser_checks)or any(not h['matched']for h in data['mountMatches'])or any(not a['passed']for a in analytical)or any(not f['sha256Matches']or f.get('watertight') is False or f.get('connectedBodies',1)!=1 for f in fabrication):raise SystemExit(1)
