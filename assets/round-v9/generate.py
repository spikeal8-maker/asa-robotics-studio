#!/usr/bin/env python3
"""Reproducible round-v9 CAD. Manufacturing coordinates are mm, XY; scene is metres, Y-up."""
from pathlib import Path
import base64, gzip, hashlib, json, math, struct
import cadquery as cq
import ezdxf

OUT = Path(__file__).resolve().parent
OUT.mkdir(parents=True, exist_ok=True)
holes=[]
def hole(x,z,d,kind):
    if not any(abs(h['x']-x)<.0001 and abs(h['z']-z)<.0001 for h in holes):
        holes.append(dict(x=x,z=z,diameter=d,kind=kind))
for x in (-44,44):
    for z in (-49,49): hole(x,z,3.3,'M3 deck spacer')
CLAMP_X=38.138385
for x in (-CLAMP_X,CLAMP_X):
    for z in (-20,3): hole(x,z,2.3,'M2 N20 clamp')
for x in (-18.5,18.5):
    for z in (-55.5,-18.5): hole(x,z,3.3,'M3 L298N')
for x in (-27.625,27.625): hole(x,31,3.3,'M3 2x18650 end mount (Keystone 1047 drawing 55.25 mm)')
locating_features=[dict(x=17.5,z=-27.625,clearanceDiameter=3.8,height=3.43),dict(x=-17.5,z=27.625,clearanceDiameter=3.8,height=3.43),dict(x=17.5,z=35.82,clearanceDiameter=2.4,height=1.57)]
for pin in locating_features:hole(pin['z'],31-pin['x'],pin['clearanceDiameter'],'1047 locating feature clearance')
for x in (-18,18): hole(x,31,2.3,'M2 PP3 holder')
for x in (-7.35,7.35): hole(x,66,2.3,'M2 Pololu 953')
for x in (-12,0,12):hole(x,-57,3.3,'M3 KY-033 front')
for x in (-16,0,16):hole(x,-42,3.3,'M3 KY-033 near')
for x in (-34,34):hole(x,-53,3.3,'M3 KY-033 wide')
for x in (-15,15): hole(x,-50,3.3,'M3 range bracket')
uno=[(24.13,17.145),(-24.13,17.145),(-8.89,-34.925),(19.05,-34.925)]
uno_presets=[('nominal',0,32,-math.pi/2),('usb-opposite',0,32,math.pi/2),('forward',0,27,-math.pi/2),('rearward',0,40,-math.pi/2),('left',-4,36,-math.pi/2),('right',7,36,-math.pi/2)]
for name,cx,cz,rot in uno_presets:
    for x,z in uno: hole(cx+x*math.cos(rot)+z*math.sin(rot),cz-x*math.sin(rot)+z*math.cos(rot),3.3,'M3 Uno '+name)
plate=cq.Workplane('XY').circle(80).extrude(4)
cutouts=[]
for x in (-57,57): cutouts.append(dict(x=x,z=-8.5,width=24,depth=46,kind='wheel opening'))
cutouts.append(dict(x=-52,z=26,width=9.5,depth=14.5,kind='KCD11'))
cutouts.append(dict(x=0,z=-64.6,width=13.6,depth=8,kind='range connector and wires'))
cutouts.append(dict(x=52,z=33.5,width=12.6,depth=23.6,kind='SG90 reserve body window; not enabled assembly'))
for c in cutouts:
    plate=plate.cut(cq.Workplane('XY').center(c['x'],-c['z']).rect(c['width'],c['depth']).extrude(4))
for h in holes:
    plate=plate.cut(cq.Workplane('XY').center(h['x'],-h['z']).circle(h['diameter']/2).extrude(4))

# One-piece N20 saddle: closed floor, drop-in open top, and two axial stops.
# Source ROB-12125 shaft datum is raw X=-8.11923 mm. Gearbox spans
# X=-7.42..1.6038; its bearing boss extends to -8.11923. At the front,
# only the shaft passes the U-opening. At the rear a chamfered body slot
# leaves shoulders under both square gearbox corners. Chassis closes the top.
clamp_x0=-5.859955; clamp_x1=6.661515
clamp=cq.Workplane('XY').center((clamp_x0+clamp_x1)/2,0).rect(clamp_x1-clamp_x0,16.4).extrude(12.0)
main_void=cq.Workplane('XY').center(.35078,0).rect(9.42147,12.4).extrude(14).translate((0,0,1.6))
front_void=cq.Workplane('XY').center((clamp_x0-4.359955)/2,0).rect(1.501,4.4).extrude(12).translate((0,0,4.6))
# Plane YZ: first coordinate is scene -Z, second is scene Y.
rear_profile=[(-4.6,1.6),(4.6,1.6),(6.2,3.8),(6.2,15),(-6.2,15),(-6.2,3.8)]
rear_void=cq.Workplane('YZ').polyline(rear_profile).close().extrude(1.601).translate((5.061515,0,0))
clamp=clamp.cut(main_void).cut(front_void).cut(rear_void)
flanges=cq.Workplane('XY').center((clamp_x0+clamp_x1)/2,0).rect(clamp_x1-clamp_x0,30).extrude(1.8).translate((0,0,10.2))
flanges=flanges.cut(main_void).cut(front_void).cut(rear_void)
clamp=clamp.union(flanges)
for z in (-11.5,11.5):clamp=clamp.cut(cq.Workplane('XY').center(0,-z).circle(1.15).extrude(15))
riser=cq.Workplane('XY').rect(22,18).extrude(12.7).edges('|Z').fillet(2)
for x in (-7.35,7.35): riser=riser.cut(cq.Workplane('XY').center(x,0).circle(1.15).extrude(12.7))

# The wheel is an original nominal-size reconstruction; it is not a manufacturer CAD.
def d_bore(d=3.1):
    disk=cq.Workplane('XY').circle(d/2).extrude(22)
    # Imported ROB-12125 shaft has its flat along scene Z, not scene Y.
    # Canonical right wheel keeps scene Z >= -1.15 mm for the 3.1 mm bore;
    # the left wheel's 180-degree Y rotation mirrors that flat correctly.
    flat=d/2-.4
    keep=cq.Workplane('XY').center(0,(10-flat)/2).rect(10,10+flat).extrude(22)
    return disk.intersect(keep)
hub=cq.Workplane('XY').circle(15).extrude(16).translate((0,0,1.5))
hub=hub.union(cq.Workplane('XY').circle(5).extrude(19))
for i in range(5):
    a=2*math.pi*i/5
    hub=hub.cut(cq.Workplane('XY').center(9*math.cos(a),9*math.sin(a)).circle(3).extrude(19))
hub=hub.cut(d_bore())
tyre=cq.Workplane('XY').circle(21).circle(14.8).extrude(19)
for i in range(30):
    groove=cq.Workplane('XY').center(21,0).rect(2.2,1.15).extrude(21).translate((0,0,-1)).rotate((0,0,0),(0,0,1),i*12)
    tyre=tyre.cut(groove)
whole=hub.union(tyre)
coupon=cq.Workplane('XY').rect(29,10).extrude(4).edges('|Z').fillet(1)
for x,d in ((-9,3.0),(0,3.1),(9,3.2)): coupon=coupon.cut(d_bore(d).translate((x,0,0)))

# Purchased ball caster: dimension reconstruction of housing, ball is rendered separately.
caster=cq.Workplane('XY').rect(20.3,15.2).extrude(2.1).translate((0,0,11.4)).edges('|Z').fillet(1)
shell=cq.Workplane('XY').circle(7.6).extrude(7.15).translate((0,0,6.35))
shell=shell.cut(cq.Workplane('XY').sphere(6.55).translate((0,0,6.35)))
caster=caster.union(shell)
# The cavity must also pass through the mounting flange's underside. Cutting
# only the cup before union would let the ball penetrate the flange internally.
caster=caster.cut(cq.Workplane('XY').sphere(6.55).translate((0,0,6.35)))
for x in (-7.35,7.35): caster=caster.cut(cq.Workplane('XY').center(x,0).circle(1.15).extrude(20))

# Purchased dual 18650 holder, fresh dimensioned visual reference to Keystone
# 1047 drawing Rev A: 77.01 x 39.80 x 14.85, central hole span 55.25.
# This is NOT vendor CAD or a printable live-cell holder. Contact/rib detail is
# illustrative; the drawing and physical sample govern purchased hardware.
cell_centres=(-9.565,9.565)
battery_base=cq.Workplane('XY').rect(39.8,77.01).extrude(1.8)
for x in (-19.4,19.4):
    wall=cq.Workplane('XY').center(x,0).rect(1,77.01).extrude(14.85)
    for z in (-19,19):wall=wall.cut(cq.Workplane('XY').center(x,z).rect(2,18).extrude(9).translate((0,0,7.6)))
    battery_base=battery_base.union(wall)
for z in (-37.505,37.505):battery_base=battery_base.union(cq.Workplane('XY').center(0,z).rect(39.8,2).extrude(14.85))
# A low central rail leaves clearance above the two screw heads and between cells.
rail=cq.Workplane('XY').rect(1.2,71).extrude(5.5)
for z in (-27.625,27.625):rail=rail.cut(cq.Workplane('XY').center(0,z).circle(3.1).extrude(8))
battery_base=battery_base.union(rail)
for z in (-27.625,27.625):battery_base=battery_base.cut(cq.Workplane('XY').center(0,z).circle(1.59).extrude(20))
# The purchased holder's two underside snap pegs and small index pin must
# enter their own through-clearances; they are not silently trimmed off.
for pin in locating_features:
    x,z,h=pin['x'],pin['z'],pin['height']
    r=1.55 if h>2 else .785
    peg=cq.Workplane('XY').center(x,-z).circle(r).extrude(h).translate((0,0,-h))
    if h>2:peg=peg.union(cq.Solid.makeCone(1.55,1.75,.55,cq.Vector(x,-z,-2.8),cq.Vector(0,0,1)))
    battery_base=battery_base.union(peg)
battery_contacts=[]
for x in cell_centres:
    for z in (-35,35):
        leaf=cq.Workplane('XY').center(x,z).rect(8,0.30).extrude(10).translate((0,0,3))
        tail=cq.Workplane('XY').center(x,37.8 if z>0 else -37.8).rect(3.51,6).extrude(.30).translate((0,0,7.3))
        tail=tail.cut(cq.Workplane('XY').center(x,39.3 if z>0 else -39.3).circle(.65).extrude(15))
        sgn=1 if z>0 else -1
        bridge=cq.Workplane('YZ').polyline([(sgn*35,3),(sgn*34.7,3),(sgn*32.5,11),(sgn*32.5,13),(sgn*32.8,13),(sgn*32.8,11)]).close().extrude(8).translate((x-4,0,0))
        battery_contacts += [leaf.union(tail).union(bridge)]
cells=[]
for x in cell_centres:
    cell=cq.Workplane('XZ').center(x,11.1).circle(9).extrude(65).translate((0,32.5,0))
    cells.append(cell)

# Existing open PP3 holder prepared for flush M2 heads. The visible cell is
# retained by the purchased frame, so no pan head may intrude underneath it.
pp3_floor=cq.Workplane('XY').rect(30.5,55).extrude(1.8).edges('|Z').fillet(2)
for z in (-18,18):
    pp3_floor=pp3_floor.cut(cq.Workplane('XY').center(0,-z).circle(1.6).extrude(1.8))
    cone=cq.Solid.makeCone(1.6,1.9,.3,cq.Vector(0,-z,1.5),cq.Vector(0,0,1))
    pp3_floor=pp3_floor.cut(cone)

def mesh_part(shape,name,color,wheel=False):
    verts,tris=shape.val().tessellate(.075,.12)
    if wheel:
        pts=[[round((v.z-9.5)/1000,8),round(v.x/1000,8),round(v.y/1000,8)] for v in verts]
    else:
        pts=[[round(v.x/1000,8),round(v.z/1000,8),round(-v.y/1000,8)] for v in verts]
    return dict(name=name,color=color,positions=[n for p in pts for n in p],indices=[n for t in tris for n in t])

models={
 'pp3Floor':{'parts':[mesh_part(pp3_floor,'PP3 prepared countersunk floor','#88929b')]},
 'plate':{'parts':[mesh_part(plate,'Round deck','#f2f3ef')],'mountingHoles':[{'center':[h['x']/1000,0,h['z']/1000],'diameter':h['diameter']/1000,'axis':'Y','through':True,'purpose':h['kind']} for h in holes]},
 'clamp':{'parts':[mesh_part(clamp,'N20 closed-bottom retaining saddle','#d8e2e9')]},
 'riser':{'parts':[mesh_part(riser,'Caster riser','#e4e9e8')]},
 'wheel':{'parts':[mesh_part(hub,'D3 hub','#f5cc3e',True),mesh_part(tyre,'Flexible tyre','#55616c',True)]},
 'caster':{'parts':[mesh_part(caster,'Pololu 953 housing reconstruction','#aab9c7')]},
 'battery18650':{'parts':[mesh_part(battery_base,'1047 dimensional holder reference','#7e8994')]+[mesh_part(c,'18650 cell '+str(i+1),'#70aaab')for i,c in enumerate(cells)]+[mesh_part(c,'solder contact '+str(i+1),'#c8c8c2')for i,c in enumerate(battery_contacts)],'mountingHoles':[{'center':[0,0,z/1000],'diameter':.00318,'axis':'Y','through':True}for z in (-27.625,27.625)],'locatingFeatures':locating_features},
}
files=[]
def save_shape(name,shape,description):
    path=OUT/name
    cq.exporters.export(shape,str(path),tolerance=.04,angularTolerance=.1)
    files.append(dict(filename=name,label=description,mime='model/stl',units='mm',sha256=hashlib.sha256(path.read_bytes()).hexdigest(),bytes=path.stat().st_size,solids=len(shape.solids().vals()),volume_mm3=round(shape.val().Volume(),6)))
for name,shape,description in [
 ('round-160-plate-v9.stl',plate,'Пластина Ø160 × 4 мм'),
 ('round-n20-clamp-v9.stl',clamp,'Замыкающий кронштейн N20 · 1 шт.'),
 ('round-caster-riser-v9.stl',riser,'Проставка опоры · 12,7 мм'),
 ('round-wheel-42-solid-v9.stl',whole,'Колесо Ø42 × 19 мм · целиком'),
 ('round-wheel-42-hub-v9.stl',hub,'Диск колеса · D3'),
 ('round-wheel-42-tyre-v9.stl',tyre,'Шина Ø42 мм · гибкий материал'),
 ('round-d3-fit-coupon-v9.stl',coupon,'Пробник D3 · 3,0 / 3,1 / 3,2 мм')]: save_shape(name,shape,description)

doc=ezdxf.new('R2010'); doc.units=4; ms=doc.modelspace()
ms.add_circle((0,0),80)
for c in cutouts:
    x,y=c['x'],-c['z']; w,h=c['width']/2,c['depth']/2
    ms.add_lwpolyline([(x-w,y-h),(x+w,y-h),(x+w,y+h),(x-w,y+h)],close=True)
for h in holes: ms.add_circle((h['x'],-h['z']),h['diameter']/2)
doc.saveas(OUT/'round-160-plate-v9.dxf')
svg=['<svg xmlns="http://www.w3.org/2000/svg" width="160mm" height="160mm" viewBox="-80 -80 160 160">','<g fill="none" stroke="#000" stroke-width="0.05">','<circle cx="0" cy="0" r="80"/>']
for c in cutouts: svg.append(f'<rect x="{c["x"]-c["width"]/2}" y="{c["z"]-c["depth"]/2}" width="{c["width"]}" height="{c["depth"]}"/>')
for h in holes: svg.append(f'<circle cx="{h["x"]}" cy="{h["z"]}" r="{h["diameter"]/2}"/>')
svg+=['</g></svg>']; (OUT/'round-160-plate-v9.svg').write_text('\n'.join(svg))
for ext,mime,label in [('dxf','image/vnd.dxf','Контур лазерной резки · DXF'),('svg','image/svg+xml','Контур 1:1 · SVG')]:
    path=OUT/f'round-160-plate-v9.{ext}'
    files.append(dict(filename=path.name,label=label,mime=mime,units='mm',sha256=hashlib.sha256(path.read_bytes()).hexdigest(),bytes=path.stat().st_size))

filemap={}
def for_ids(ids,names):
    rows=[]
    for name in names:
        info=next(f for f in files if f['filename']==name).copy()
        info['gzipBase64']=base64.b64encode(gzip.compress((OUT/name).read_bytes(),mtime=0)).decode(); info['encoding']='gzip-base64'; info['name']=name
        rows.append(info)
    for id in ids: filemap[id]=rows
for_ids(['chassis-round-160','topPlate-round-160'],['round-160-plate-v9.stl','round-160-plate-v9.dxf','round-160-plate-v9.svg'])
for_ids(['mount-n20-round'],['round-n20-clamp-v9.stl'])
for_ids(['caster-riser-round'],['round-caster-riser-v9.stl'])
for_ids(['wheel-n20-42'],['round-wheel-42-solid-v9.stl','round-wheel-42-hub-v9.stl','round-wheel-42-tyre-v9.stl','round-d3-fit-coupon-v9.stl'])
(OUT/'generated.js').write_text('// Generated by qa/round-v9-generate.py. Scene units: metres; +Y up; front -Z.\nexport const ROUND_V9_MODELS='+json.dumps(models,separators=(',',':'))+';\nexport const ROUND_V9_FILES='+json.dumps(filemap,separators=(',',':'))+';\n')
(OUT/'mounting-map.json').write_text(json.dumps(dict(revision=9,units='mm',frame='X right, Z rear in scene; manufacturing DXF uses Y=-Z',plate=dict(diameter=160,thickness=4),holes=holes,cutouts=cutouts,unoPresets=[dict(id=name,x=cx,z=cz,rotation=rot)for name,cx,cz,rot in uno_presets],n20Saddle=dict(centerX=CLAMP_X,bottomY=14.2,topY=26.2,mainVoid=dict(x=[-4.359955,5.061515],z=[-6.2,6.2],y=[1.6,12]),frontVoid=dict(x=[-5.859955,-4.359955],z=[-2.2,2.2],y=[4.6,12]),rearVoid=dict(x=[5.061515,6.661515],profile=rear_profile)),battery=dict(id='battery-2x18650-longmount',holePitch=55.25,holderReference='Keystone 1047 drawing Rev A',dimensionReconstruction=True,physicalSampleChecked=False,locatingFeatures=locating_features),connectorAccess=dict(x=0,z=-62.6,width=10.4,depth=2.5,height=19,yFromMount=[-12,7]),servoReserve=dict(x=52,z=33.5,body=[12.2,23.2],cutout=[12.6,23.6],earPitch=28,earHolesDrilled=False,earPilotPoints=[[52,19.5],[52,47.5]],assemblyEnabled=False)),indent=2))
(OUT/'manifest.json').write_text(json.dumps(dict(revision=9,generator='qa/round-v9-generate.py',physicalTest=False,files=files),indent=2))
print(json.dumps({'files':len(files),'plateHoles':len(holes),'models':list(models),'stlSolids':[f['solids'] for f in files if 'solids' in f],'generatedBytes':(OUT/'generated.js').stat().st_size}))
