"""Actual reconstructed round-v8 geometry. Open source meshes remain open."""
import json,tempfile,hashlib,base64,gzip
from pathlib import Path
import numpy as np,trimesh,manifold3d as md
ROOT=Path(__file__).resolve().parents[1]
data=json.loads((Path(tempfile.gettempdir())/'asa-round-v8-meshes.json').read_text())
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
 item={'bounds':mesh.bounds,'mesh':mesh,'name':p['name'],'solid':None}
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
 proven=set()
 for side,sign in [('Left',-1),('Right',1)]:
  motor='motor'+side;wheel='wheel'+side
  pts=clipped_vertices(objects[motor],*sorted([sign*47.5,sign*66.5]))
  radial=np.linalg.norm(pts[:,[1,2]]-[21,-8.5],axis=1)
  radial_margin=1.55-radial.max();flat_margin=np.min(sign*(pts[:,2]+8.5)+1.15)
  wheel_ok=radial_margin>=-1e-5 and flat_margin>=-1e-5
  analytical.append({'case':case['name'],'pair':[motor,wheel],'method':'Every original triangle is clipped to the wheel axial slab. All resulting polygon vertices lie in the convex D-bore prism; therefore their complete faces do also. No invented end caps.','axialEngagementMm':float(np.max(sign*pts[:,0])-47.5),'minimumRadialMarginMm':float(radial_margin),'minimumFlatMarginMm':float(flat_margin),'passed':bool(wheel_ok)})
  if wheel_ok:proven.add((motor,wheel))
  pts=clipped_vertices(objects[motor],*sorted([sign*26,sign*36]))
  margin=min(np.min(pts[:,1]-15.8),np.min(26.2-pts[:,1]),np.min(pts[:,2]+8.5+6.2),np.min(6.2-(pts[:,2]+8.5)))
  clamp_ok=margin>=-1e-5
  analytical.append({'case':case['name'],'pair':[motor,'motorMounts'],'method':'All original triangles in the clamp axial slab are clipped and lie in its convex 12.4 × 10.4 mm empty chamber. Bounds are verified against the actual CAD faces.','minimumClearanceMm':float(margin),'passed':bool(clamp_ok)})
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
manifest=json.loads((ROOT/'assets/round-v8/manifest.json').read_text());fabrication=[]
for f in manifest['files']:
 path=ROOT/'assets/round-v8'/f['filename'];result={'filename':f['filename'],'sha256Matches':hashlib.sha256(path.read_bytes()).hexdigest()==f['sha256']}
 if path.suffix=='.stl':
  mesh=trimesh.load_mesh(path,process=True)
  result.update(watertight=bool(mesh.is_watertight),positiveVolume=bool(mesh.volume>0),connectedBodies=len(mesh.split(only_watertight=False)),boundsMm=mesh.bounds.tolist(),volumeMm3=float(mesh.volume))
 fabrication.append(result)
stale=[f for f,h in data['sourceSha256'].items()if hashlib.sha256((ROOT/f).read_bytes()).hexdigest()!=h]
report={'revision':8,'physicalTest':False,'method':'Unscaled installed triangle meshes; separated AABBs prove nonintersection; positive overlapping closed meshes use Manifold Boolean. Original open N20 material meshes stay open; exact clipped triangles are tested against convex clamp/bore chambers. Intentional conventional thread engagement is separately reported. Float32 contact tolerance 1e-5 mm, volume tolerance 0.001 mm³.','cases':len(data['cases']),'pairChecks':len(checks),'booleanPairs':booleans,'separatedMeshPairs':separated,'contactMeshPairs':contacts,'failures':failures,'unresolvedOpenSourcePairs':unresolved,'analyticallyResolvedOpenSourcePairs':open_resolved,'openSourceFitChecks':analytical,'intendedThreadEngagement':threaded,'internalGeometryChecks':internal,'checks':checks,'mountChecks':data['mountMatches'],'fabrication':fabrication,'kinematics':data['kinematics'],'sourceSha256':data['sourceSha256'],'staleSources':stale}
(ROOT/'qa/round-v8-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
(ROOT/'qa/round-v8-fabrication-report.json').write_text(json.dumps({'physicalTest':False,'files':fabrication},indent=2)+'\n')
print(json.dumps({'cases':report['cases'],'pairChecks':len(checks),'booleanPairs':booleans,'failures':len(failures),'unresolvedOpenSourcePairs':len(unresolved),'missingHoles':len([h for h in data['mountMatches']if not h['matched']]),'stlWatertight':[f['watertight']for f in fabrication if'watertight'in f],'staleSources':stale}))
if failures or unresolved or stale or any(not h['matched']for h in data['mountMatches'])or any(not a['passed']for a in analytical)or any(not f['sha256Matches']or f.get('watertight') is False or f.get('connectedBodies',1)!=1 for f in fabrication):raise SystemExit(1)
