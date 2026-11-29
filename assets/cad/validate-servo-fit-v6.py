"""Real SG90 imported solids vs selected manufactured deck; millimetres."""
from pathlib import Path
import json,tempfile,numpy as np,trimesh,manifold3d as md
ROOT=Path(__file__).resolve().parent
cases=json.loads((Path(tempfile.gettempdir())/'asa-servo-fit-input-v6.json').read_text())
def solid(p):
 v=np.asarray(p['positions']).reshape(-1,3)*1000
 f=np.asarray(p['indices']).reshape(-1,3)if p['indices']else np.arange(len(v)).reshape(-1,3)
 mesh=trimesh.Trimesh(v,f,process=True);mesh.merge_vertices(digits_vertex=8);mesh.remove_unreferenced_vertices()
 if mesh.volume<0:mesh.invert()
 assert mesh.is_watertight,('unclosed actual part',p['name'])
 s=md.Manifold(md.Mesh64(mesh.vertices,np.asarray(mesh.faces,dtype=np.uint64)))
 assert s.status()==md.Error.NoError,(p['name'],s.status())
 return s
def original_solid(material_groups):
 # The SG90 source has ONE solid split into blue and ivory face groups for
 # display. Neither colour patch is a closed volume. Join their shared
 # vertices without filling, adding or replacing any source triangle.
 vertices=[];faces=[];offset=0
 for p in material_groups:
  v=np.asarray(p['positions']).reshape(-1,3)
  f=np.asarray(p['indices']).reshape(-1,3)if p['indices']else np.arange(len(v)).reshape(-1,3)
  vertices.append(v);faces.append(f+offset);offset+=len(v)
 return solid({'name':'Original SG90 source solid (all material face groups)','positions':np.vstack(vertices).reshape(-1).tolist(),'indices':np.vstack(faces).reshape(-1).tolist()})
results=[]
for c in cases:
 plates=[solid(p)for p in c['plate']];parts=[]
 servo=original_solid(c['servo']);overlaps=[(servo^plate).volume()for plate in plates];gaps=[servo.min_gap(plate,20)for plate in plates]
 parts.append({'name':'SG90 original closed solid','reunitedMaterialGroups':len(c['servo']),'maximumIntersectionMM3':round(max(overlaps),9),'minimumGapMM':round(min(gaps),6),'gapSearchLimitMM':20})
 r={k:c[k]for k in['chassisId','topPlateId','servoLevel','servoMatrix','servoBoundsMM','plateBoundsMM']};r['parts']=parts;r['plateBodies']=len(plates);r['maximumIntersectionMM3']=max(p['maximumIntersectionMM3']for p in parts);r['minimumGapMM']=min(p['minimumGapMM']for p in parts);r['passed']=r['maximumIntersectionMM3']<1e-5;results.append(r)
 print(c['chassisId'],c['servoLevel'],r['maximumIntersectionMM3'],'mm3 overlap;',r['minimumGapMM'],'mm minimum gap')
report={'method':'True Manifold Boolean intersection of the original imported SG90 solid against the real installed selected plate. Its two display material face groups are reunited by shared vertices: no triangles added or filled. The stock SG90 body and ears are not scaled. Adapters and fasteners excluded.','units':'mm','cases':results,'passed':sum(c['passed']for c in results),'unclosedOrSkippedBodies':0,'physicallyAssembled':False}
(ROOT/'servo-plate-fit-v6.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
assert all(c['passed']for c in results),report
