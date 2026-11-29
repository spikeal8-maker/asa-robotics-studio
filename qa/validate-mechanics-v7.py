"""True, unscaled installed mesh intersections for the v7 mechanical contract.
Inputs are exported by export-mechanics-v7.mjs. Units here are millimetres.
Material face groups of the original SG90 are reunited without added faces.
"""
import json,tempfile,hashlib
from pathlib import Path
import numpy as np,trimesh,manifold3d as md
root=Path(tempfile.gettempdir())
report_path=Path(__file__).resolve().parent/'mechanics-v7-report.json'
data=json.loads((root/'asa-mechanics-v7-meshes.json').read_text());cases=data['cases'];geometries=data['geometries']
failed=[];unclosed=[];checks=[];count=0;maxoverlap=0
cache={}
def world_data(p):
 g=geometries[p['geometry']];v=np.asarray(g['positions']).reshape(-1,3)
 v=(np.column_stack([v,np.ones(len(v))])@np.asarray(p['matrix']).reshape(4,4))[:,:3]
 f=np.asarray(g['indices']).reshape(-1,3)if g['indices'] else np.arange(len(v)).reshape(-1,3)
 return v,f
def load_part(p):
 global unclosed
 if 'geometry' in p:
  key=p['geometry']+str(p['matrix'])
  if key in cache:return cache[key]
  v,f=world_data(p);v=v*1000
 else:
  key=None;v=np.asarray(p['positions']).reshape(-1,3)*1000
  f=np.asarray(p['indices']).reshape(-1,3) if p['indices'] else np.arange(len(v)).reshape(-1,3)
 mesh=trimesh.Trimesh(v,f,process=True);mesh.merge_vertices(digits_vertex=8);mesh.remove_unreferenced_vertices()
 if mesh.volume<0:mesh.invert()
 if not mesh.is_watertight:return {'name':p['name'],'error':'not-watertight'}
 solid=md.Manifold(md.Mesh64(mesh.vertices,np.asarray(mesh.faces,dtype=np.uint64)))
 if solid.status()!=md.Error.NoError:return {'name':p['name'],'error':str(solid.status())}
 result={'name':p['name'],'solid':solid,'bounds':mesh.bounds}
 if key:cache[key]=result
 return result
def bodies(obj):
 if obj['unite']:
  v=[];f=[];offset=0
  for p in obj['meshes']:
   pv,pf=world_data(p)
   v.extend(pv.tolist());f.extend((pf+offset).tolist());offset+=len(pv)
  return [load_part({'name':'united-original-material-groups','positions':np.asarray(v).reshape(-1).tolist(),'indices':np.asarray(f).reshape(-1).tolist()})]
 return [load_part(p)for p in obj['meshes']]
bounds_cache={}
def mesh_bounds(p):
 key=p['geometry']+str(p['matrix'])
 if key not in bounds_cache:
  v,_=world_data(p);bounds_cache[key]=np.array([v.min(axis=0)*1000,v.max(axis=0)*1000])
 return bounds_cache[key]
def deferred(obj):
 if obj['unite']:
  bounds=np.array([np.min([mesh_bounds(p)[0]for p in obj['meshes']],axis=0),np.max([mesh_bounds(p)[1]for p in obj['meshes']],axis=0)])
  return [{'name':'united-original-material-groups','bounds':bounds,'obj':obj}]
 return [{'name':p['name'],'bounds':mesh_bounds(p),'part':p}for p in obj['meshes']]
def realize(o):
 if 'realized'not in o:o['realized']=bodies(o['obj'])[0]if'obj'in o else load_part(o['part'])
 return o['realized']
separated=0;contacts=0
for case in cases:
 objects={name:deferred(obj)for name,obj in case['objects'].items()}
 for left,right in case['pairs']:
  overlaps=[];closest=20;tested=0;separated_pair=0;touch_pair=0
  for a in objects[left]:
   for b in objects[right]:
    lo=np.maximum(a['bounds'][0],b['bounds'][0]);hi=np.minimum(a['bounds'][1],b['bounds'][1]);depth=hi-lo
    gap=np.linalg.norm(np.maximum(-depth,0))
    if np.any(depth<0):
     closest=min(closest,gap);separated+=1;separated_pair+=1;continue
    # Float32 scene contacts can cross by a fraction of a micrometre. This
    # contact-only classification needs a nonpenetration separating axis.
    if np.min(depth)<1e-5:
     closest=0;contacts+=1;touch_pair+=1;continue
    ar=realize(a);br=realize(b)
    if'error'in ar or'error'in br:
     for name,r in [(left,ar),(right,br)]:
      if'error'in r:unclosed.append({'case':case['name'],'object':name,'body':r['name'],'error':r['error']})
     continue
    closest=min(closest,ar['solid'].min_gap(br['solid'],20))
    volume=abs((ar['solid']^br['solid']).volume());tested+=1;count+=1
    if volume>.001:overlaps.append({'leftBody':a['name'],'rightBody':b['name'],'volumeMm3':volume})
  result={'case':case['name'],'pair':[left,right],'booleanPairs':tested,'separatedBounds':separated_pair,'planeContacts':touch_pair,'minimumGapLowerBoundMm':round(closest,6),'maximumOverlapMm3':round(max([o['volumeMm3'] for o in overlaps],default=0),9)}
  checks.append(result)
  if overlaps:failed.append({**result,'overlaps':overlaps})
 print(case['name'],'completed',len(failed),'overlap pairs',len(unclosed),'unclosed',flush=True)
report={'revision':7,'method':'Installed actual triangle meshes; Manifold true Boolean intersections, no proxy boxes used as collision geometry. Original SG90 face-material groups reunited without added triangles. A separating AABB proves nonintersection, even for decorative open face meshes; only potentially penetrating pairs enter Boolean. Plane contacts below 0.00001 mm and Float32 volume artefacts below 0.001 mm³ are tolerated.','units':'mm','overlapToleranceMm3':.001,'planeContactToleranceMm':1e-5,'aabbSeparatedPairs':separated,'planeContactPairs':contacts,'cases':len(cases),'pairChecks':len(checks),'booleanPairs':count,'unclosedBodies':unclosed,'failed':failed,'checks':checks,'physicallyAssembled':False}
report['kinematics']=json.loads((root/'asa-mechanics-v7-kinematics.json').read_text())
repo=Path(__file__).resolve().parents[1]
report['sourceSha256']={f:hashlib.sha256((repo/f).read_bytes()).hexdigest()for f in ['src/robot-model.js','src/assembly-layout-v6.js','src/mechanics-v5.js','src/user-chassis.js','src/parts-v6.js','src/battery-holder-prepared-v7.js']}
report_path.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'cases':len(cases),'pairChecks':len(checks),'booleanPairs':count,'failures':len(failed),'unclosed':len(unclosed)}))
if unclosed or failed:raise SystemExit(1)
