"""True mesh Boolean intersection checks in the actual installed assembly.
Run node assets/wheels-v6/export-assembly-check.mjs first. Requires numpy,
trimesh and manifold3d. All calculations below are in millimetres.
"""
import json,hashlib
from pathlib import Path
import numpy as np,trimesh,manifold3d as md
ROOT=Path(__file__).resolve().parent
cases=json.loads((ROOT/'assembly-check-input.json').read_text())
manifest=json.loads((ROOT/'validation.json').read_text())
def solid(vertices,faces):
 mesh=trimesh.Trimesh(vertices,faces,process=True)
 # Keep fine valid triangles at Boolean cuts; rounding to 0.01 micrometre
 # would collapse four edges of the wide plate. Only coincident vertices weld.
 mesh.merge_vertices(digits_vertex=8)
 mesh.remove_unreferenced_vertices()
 if mesh.volume<0:mesh.invert()
 assert mesh.is_watertight,'An assembly obstacle is not closed; the test must not skip it.'
 result=md.Manifold(md.Mesh64(mesh.vertices,np.asarray(mesh.faces,dtype=np.uint64)))
 assert result.status()==md.Error.NoError,result.status()
 return result
results=[];pairs=0
for case in cases:
 data=(ROOT/case['file']).read_bytes();mesh=trimesh.load(ROOT/case['file'],force='mesh',process=True)
 vertices=mesh.vertices;entry=manifest['files'][case['file']]['assemblyOffsetZMm']
 raw=np.column_stack([(vertices[:,2]+entry)/1000,vertices[:,0]/1000,vertices[:,1]/1000,np.ones(len(vertices))])
 world=(raw@np.asarray(case['printMatrix']).reshape(4,4))[:,:3]*1000
 wheel=solid(world,mesh.faces)
 report={k:case[k]for k in['wheelId','chassisId','topPlateId','side','motorId','file','installation']}
 report['stlSha256']=hashlib.sha256(data).hexdigest();report['obstacles']={}
 for name in['brackets','motor','plate','fasteners']:
  overlaps=[];gaps=[]
  for part in case[name]:
   p=np.asarray(part['positions']).reshape(-1,3)*1000
   f=np.asarray(part['indices']).reshape(-1,3)if part['indices']else np.arange(len(p)).reshape(-1,3)
   obstacle=solid(p,f);overlap=(wheel^obstacle).volume();pairs+=1
   assert overlap<1e-5,(case['wheelId'],case['chassisId'],case['side'],name,part['name'],overlap)
   overlaps.append(overlap);gaps.append(wheel.min_gap(obstacle,10))
  report['obstacles'][name]={'closedBodiesTested':len(overlaps),'maximumIntersectionMM3':round(max(overlaps),9),'minimumGapMM':round(min(gaps),6),'gapSearchLimitMM':10}
 install=case['installation']
 assert install['printedShaftEngagement']>7.4 and install['printedShaftEngagement']<7.6
 assert install['casingToPrintedSocketGap']>1.49
 assert abs(install['printedShaftEngagement']-install['stockShaftEngagement']-3)<1e-4
 results.append(report)
report={'passed':len(results),'booleanPairs':pairs,'intersections':0,'unclosedOrSkippedBodies':0,'supportedMotor':'Adafruit 3777 yellow TT source model; other motors require their own mounting check','method':'Binary STL converted back to the same stock-wheel datum without recentering; exact Manifold Boolean intersection against every actual world-space motor, bracket, chassis and fastener body. Minimum gaps calculated separately.','cases':results,'physicallyPrintedAndTested':False}
(ROOT/'assembly-fit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'passed':len(results),'booleanPairs':pairs,'intersections':0,'unclosedOrSkippedBodies':0}))
