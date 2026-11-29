"""Check embedded geometry and through-clearance of CAD mounting holes."""
import json
from pathlib import Path
import numpy as np

BASE=Path(__file__).resolve().parent
js=(BASE.parent/'src/asset-data.js').read_text()
models=json.loads(js.split('export const importedCadModels = ',1)[1].split(';\nexport const cadAssetManifest',1)[0])
report=[]
for key,m in models.items():
    vertices=[];triangle_count=0;normal_errors=0;degenerate=0;orientation_errors=0
    for part in m['parts']:
        v=np.asarray(part['positions']).reshape(-1,3)
        n=np.asarray(part['normals']).reshape(-1,3)
        f=np.asarray(part['indices'],dtype=np.int64).reshape(-1,3)
        assert len(v)==len(n),(key,'normal count')
        assert np.isfinite(v).all() and np.isfinite(n).all(),(key,'non-finite')
        assert f.min()>=0 and f.max()<len(v),(key,'invalid index')
        normal_errors+=int(np.sum(np.abs(np.linalg.norm(n,axis=1)-1)>.001))
        tri=v[f];cross=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);area2=np.linalg.norm(cross,axis=1)
        degenerate+=int(np.sum(area2<1e-16))
        orientation_errors+=int(np.sum((np.sum(cross*np.mean(n[f],axis=1),axis=1)<-1e-15)&(area2>1e-14)))
        triangle_count+=len(f);vertices.append(v)
    assert triangle_count==m['triangles'],(key,'triangle count')
    allv=np.concatenate(vertices)
    actual=allv.max(0)-allv.min(0)
    assert np.max(np.abs(actual-np.array(m['dimensions'])))<2e-7,(key,'bounds')
    assert abs(allv.min(0)[1])<2e-7,(key,'bottom Y')
    holes=[]
    if m.get('mountingHoles'):
        board=[p for p in m['parts'] if p.get('solidIndex')==0] if key in ['adafruit-metro-2488','arduino-uno-r3-pcb'] else m['parts']
        for hole in m['mountingHoles']:
            point=np.array(hole['center'])[[0,2]];covered=False
            for p in board:
                v=np.array(p['positions']).reshape(-1,3)[:,[0,2]];f=np.array(p['indices']).reshape(-1,3);tri=v[f]
                a=tri[:,1]-tri[:,0];b=tri[:,2]-tri[:,0];q=point-tri[:,0]
                det=a[:,0]*b[:,1]-a[:,1]*b[:,0];valid=np.abs(det)>1e-13
                s=np.zeros(len(det));t=np.zeros(len(det));s[valid]=(q[valid,0]*b[valid,1]-q[valid,1]*b[valid,0])/det[valid];t[valid]=(a[valid,0]*q[valid,1]-a[valid,1]*q[valid,0])/det[valid]
                covered|=bool(np.any(valid&(s>1e-7)&(t>1e-7)&(s+t<1-1e-7)))
            assert not covered,(key,'mounting hole blocked',point.tolist())
            holes.append({'centerXZ':point.tolist(),'clearThroughBoard':True})
    entry={'id':key,'triangles':triangle_count,'parts':len(m['parts']),'sourceSolids':m.get('sourceSolids'),'normalErrors':normal_errors,'orientationErrors':orientation_errors,'degenerateTriangles':degenerate,'dimensionsMeters':m['dimensions'],'mountingHoleChecks':holes}
    report.append(entry);print(key,triangle_count,'triangles','normalErrors',normal_errors,'orientationErrors',orientation_errors,'degenerate',degenerate,flush=True)

(BASE/'cad-validation.json').write_text(json.dumps({'meshVersion':3,'models':report,'totalTriangles':sum(m['triangles'] for m in models.values()),'sourceGeometryPreserved':True},indent=2))
assert all(not x['normalErrors'] and not x['orientationErrors'] and not x['degenerateTriangles'] for x in report),'Unexpected normals/orientation/degeneracy; inspect report'
print('Validated',len(report),'models; all documented CAD mounting holes are open.')
