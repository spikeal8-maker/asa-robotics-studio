"""Independent readback of the actual v6 delivery files, no regeneration."""
from pathlib import Path
import hashlib
import json
import re
import subprocess
import xml.etree.ElementTree as ET

import ezdxf
import numpy as np
from shapely.affinity import translate
from shapely.geometry import Point, Polygon
import trimesh

ROOT=Path(__file__).resolve().parent
REPO=ROOT.parent.parent
manifest=json.loads((ROOT/'manifest.json').read_text())
mesh_results=[]
ray_results=[]
laser_results=[]
tie_results=[]
profiles={}
scene_meshes={}


def make_polygon(rings):
    parts=[Polygon(r) for r in rings]
    assert all(p.is_valid and p.area>0 for p in parts)
    outer=max(parts,key=lambda p:p.area)
    return Polygon(outer.exterior,[p.exterior for p in parts if p is not outer])


for m in manifest['models']:
    if m.get('sameGeometryAndFiles'):continue
    files={Path(f['filename']).suffix:f for f in m['downloadFiles'] if 'drilling' not in f['filename']}
    stl=ROOT/files['.stl']['filename']
    assert hashlib.sha256(stl.read_bytes()).hexdigest()==files['.stl']['sha256']
    mesh=trimesh.load_mesh(stl,process=True)
    edge_counts=np.bincount(mesh.edges_unique_inverse)
    assert mesh.is_watertight and mesh.is_winding_consistent
    assert len(mesh.split(only_watertight=False))==1 and mesh.volume>0
    assert np.all(edge_counts==2)
    mesh_results.append({'id':m['id'],'filename':stl.name,'triangles':len(mesh.faces),
      'oneClosedBody':True,'allEdgesHaveTwoFaces':True,'windingConsistent':True,'positiveVolume':True,
      'sha256':files['.stl']['sha256']})
    if m['id'] in ['chassis-user-platform', 'chassis-user-platform-wide']:
        scene=mesh.copy();v=scene.vertices.copy()
        scene.vertices=np.column_stack([v[:,0],v[:,2],-v[:,1]])
        scene_meshes[m['id']]=scene
    # Delivered STL is X/-Z/Y in mm; recover declared sensor/part local frame.
    if m.get('sourceKind')=='authored-adapter' and m.get('mountingHoles'):
        scene_mesh=mesh.copy();v=scene_mesh.vertices.copy()
        scene_mesh.vertices=np.column_stack([v[:,0],v[:,2],-v[:,1]])
        for h in m['mountingHoles']:
            point=np.array(h['center'])*1000
            axis=h.get('axis','Y');direction=np.array([1,0,0] if axis=='X' else [0,0,1] if axis=='Z' else [0,1,0])
            origins=[point-direction*200]
            hits=scene_mesh.ray.intersects_location(origins,[direction])[0]
            assert len(hits)==0,(m['id'],h,len(hits))
            ray_results.append({'id':m['id'],'centreMm':point.tolist(),'axis':axis,'throughRayClear':True})
        if m.get('tieLanes'):
            lift=m['retainedPartLift']*1000
            assert lift==2
            holder_bottom=(m['floorThickness']+m['retainedPartLift'])*1000
            tests=0
            for lane in m['tieLanes']:
                centre_y,centre_z=lane['y']*1000,lane['z']*1000
                half_t=lane['strapThickness']*500;half_w=lane['strapWidth']*500
                assert holder_bottom-(centre_y+half_t)>=.249999
                for dy in [-half_t,0,half_t]:
                    for dz in [-half_w,0,half_w]:
                        hits=scene_mesh.ray.intersects_location([[-100,centre_y+dy,centre_z+dz]],[[1,0,0]])[0]
                        assert len(hits)==0,(m['id'],lane,dy,dz)
                        tests+=1
            tie_results.append({'id':m['id'],'transverseStrapEnvelopeRays':tests,'allClear':True,
                'retainedPartBottomMm':holder_bottom,'minimumHolderClearanceMm':.25,'supportLiftMm':lift})
    if '.dxf' in files and '.svg' in files:
        doc=ezdxf.readfile(ROOT/files['.dxf']['filename']);assert doc.units==4 and doc.header['$INSUNITS']==4
        drings=[]
        for e in doc.modelspace().query('LWPOLYLINE'):
            if e.dxf.layer!='CUT_THROUGH':continue
            assert e.closed
            drings.append([(p[0],-p[1]) for p in e.get_points('xy')])
        root=ET.parse(ROOT/files['.svg']['filename']).getroot()
        assert root.attrib['width'].endswith('mm') and root.attrib['height'].endswith('mm')
        srings=[]
        group=next(g for g in root if g.attrib.get('id')=='CUT_THROUGH')
        for p in group:
            d=p.attrib['d'];assert d.rstrip().endswith('Z')
            values=list(map(float,re.findall(r'-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?',d)))
            srings.append(list(zip(values[::2],values[1::2])))
        dp,sp=make_polygon(drings),make_polygon(srings)
        profiles[m['id']]=dp
        error=dp.symmetric_difference(sp).area
        assert error<.00001,(m['id'],error)
        laser_results.append({'id':m['id'],'closedContours':len(drings),'units':'mm','scale':'1:1',
                              'selfIntersections':False,'dxfSvgSymmetricDifferenceMm2':error,
                              'pocketLayerSeparate':bool(doc.layers.has_entry('POCKET_1MM'))})

# The wider derivative is tested against the delivered narrow files. Every
# source loop remains a complete, equal-size loop, moved rigidly or kept fixed.
wide_spec=manifest['authorWideRevision']
narrow=profiles['chassis-user-platform'];wide=profiles['chassis-user-platform-wide']
narrow_voids=[Polygon(r) for r in narrow.interiors]
wide_voids=[Polygon(r) for r in wide.interiors]
wide_mesh=scene_meshes['chassis-user-platform-wide']
assert abs((wide.bounds[2]-wide.bounds[0])-(narrow.bounds[2]-narrow.bounds[0])-10)<.000001
assert wide.bounds[1]==narrow.bounds[1] and wide.bounds[3]==narrow.bounds[3]
loop_checks=[]
for movement in wide_spec['sourceThroughLoops']:
    old=Point(movement['sourceCentreMm']);new=Point(movement['targetCentreMm'])
    old_loop=next(p for p in narrow_voids if p.contains(old))
    new_loop=next(p for p in wide_voids if p.contains(new))
    expected=translate(old_loop,xoff=movement['translationXMm'])
    error=expected.symmetric_difference(new_loop).area
    assert error<.0001,(movement,error)
    x,z=movement['targetCentreMm']
    assert not len(wide_mesh.ray.intersects_location([[x,-1,z]],[[0,1,0]])[0])
    loop_checks.append({'sourceLoop':movement['sourceLoop'],'translationXMm':movement['translationXMm'],
                        'contourDifferenceMm2':error,'centreRayClear':True})
fixed_new_checks=[]
for h in manifest['newAuthorPlateHoles']:
    x,z=h['centerMm'];p=Point(x,z)
    old_loop=next(v for v in narrow_voids if v.contains(p));new_loop=next(v for v in wide_voids if v.contains(p))
    assert old_loop.symmetric_difference(new_loop).area<.0001,(h,'fixed grid changed')
    assert not len(wide_mesh.ray.intersects_location([[x,-1,z]],[[0,1,0]])[0])
    fixed_new_checks.append({'role':h['role'],'centreMm':[x,z],'fixedLoopAndDiameter':True})
pocket_checks=[]
for x,z in [(-35,7.5),(35,7.5),(-19,6.5),(19,6.5)]:
    hits=wide_mesh.ray.intersects_location([[x,-1,z]],[[0,1,0]])[0]
    heights=sorted(hits[:,1].tolist())
    assert np.allclose(heights,[1,4],atol=.00001),(x,z,heights)
    pocket_checks.append({'pointMm':[x,z],'lowerFaceMm':heights[0],'upperFaceMm':heights[1],'pocketDepthMm':1})
# Original motor slots have moved, rather than becoming wider or being copied.
for direction in [-1,1]:
    moved=wide_mesh.ray.intersects_location([[direction*23.5,-1,6.5]],[[0,1,0]])[0]
    old=wide_mesh.ray.intersects_location([[direction*18.5,-1,6.5]],[[0,1,0]])[0]
    assert not len(moved) and len(old)>0
wide_check={'id':'chassis-user-platform-wide','widthMm':wide.bounds[2]-wide.bounds[0],
    'addedWidthMm':10,'sourceLoopChecks':loop_checks,'fixedNewGridChecks':fixed_new_checks,
    'undersidePocketChecks':pocket_checks,'motorSlotsMovedWithoutCopy':True,
    'allHoleSizesPreserved':True,'requiresNewPlate':True,'oldNarrowFilesRetained':True}

# Compression is exercised through a separate parser, using actual bytes from
# the final browser module and built-in zlib, not the generator's file buffers.
check_script="""
import {USER_CHASSIS_FILES} from './src/user-chassis.js';
import fs from 'node:fs';import zlib from 'node:zlib';
const seen=new Set();let n=0;
for(const files of Object.values(USER_CHASSIS_FILES)) for(const f of files){
 if(seen.has(f.filename))continue;seen.add(f.filename);
 const decoded=zlib.gunzipSync(Buffer.from(f.gzipBase64,'base64'));
 if(!decoded.equals(fs.readFileSync('assets/user-chassis/'+f.filename)))throw Error(f.filename);
 n++;
}console.log(JSON.stringify({compressedDownloads:n,allByteIdentical:true}));
"""
compression=json.loads(subprocess.check_output(['node','--input-type=module','-e',check_script],cwd=REPO,text=True))
for name,digest in manifest['originalSha256'].items():assert hashlib.sha256((ROOT/'original'/name).read_bytes()).hexdigest()==digest

# The drilling template contains 18 additions, not a second complete cut list.
doc=ezdxf.readfile(ROOT/'user-platform-drilling-v6.dxf')
drills=list(doc.modelspace().query('CIRCLE'))
assert len(drills)==18 and doc.units==4
assert len([p for p in doc.modelspace().query('LWPOLYLINE') if p.dxf.layer=='NEW_WINDOW_KCD1'])==1
for c in drills:assert c.dxf.layer in ['NEW_HOLES_M2','NEW_HOLES_M3']

result={'revision':6,'stlCount':len(mesh_results),'stl':mesh_results,'mountingHoleRays':ray_results,
        'laser':laser_results,'downloads':compression,'originalsPreserved':len(manifest['originalSha256']),
        'batteryTieClearance':tie_results,
        'widePlatform':wide_check,
        'drillingTemplate':{'newRoundHoles':18,'newKcd1Window':1,'registrationIsNotCutLayer':True,'scale':'1:1 mm'},
        'physicalPrintOrAssemblyTested':False}
(ROOT/'validation-v6.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
(ROOT/'laser-validation.json').write_text(json.dumps({'revision':6,'results':laser_results},indent=2,ensure_ascii=False)+'\n')
print(json.dumps({'stl':len(mesh_results),'mountingRays':len(ray_results),'batteryTieClearance':tie_results,'laserPairs':len(laser_results),'downloads':compression,'originals':len(manifest['originalSha256'])},ensure_ascii=False))
