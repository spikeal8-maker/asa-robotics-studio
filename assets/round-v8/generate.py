#!/usr/bin/env python3
"""Reproducible round-v8 CAD. Manufacturing coordinates are mm, XY; scene is metres, Y-up."""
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
for x in (-31,31):
    for z in (-20,3): hole(x,z,2.3,'M2 N20 clamp')
for x in (-18.5,18.5):
    for z in (-55.5,-18.5): hole(x,z,3.3,'M3 L298N')
for z in (21.075,40.925): hole(0,z,2.3,'M2 2x18650 holder')
for z in (17,51): hole(0,z,2.3,'M2 3/4AA holder')
for x in (-7.35,7.35): hole(x,66,2.3,'M2 Pololu 953')
for x in (-16,0,16): hole(x,-42,3.3,'M3 KY-033')
for x in (-15,15): hole(x,-50,3.3,'M3 range bracket')
uno=[(24.13,17.145),(-24.13,17.145),(-8.89,-34.925),(19.05,-34.925)]
for rot in (-math.pi/2,math.pi/2):
    for x,z in uno: hole(x*math.cos(rot)+z*math.sin(rot),32-x*math.sin(rot)+z*math.cos(rot),3.3,'M3 Uno '+str(round(rot,5)))
plate=cq.Workplane('XY').circle(80).extrude(4)
cutouts=[]
for x in (-57,57): cutouts.append(dict(x=x,z=-8.5,width=24,depth=46,kind='wheel opening'))
cutouts.append(dict(x=-52,z=26,width=9.5,depth=14.5,kind='KCD11'))
for c in cutouts:
    plate=plate.cut(cq.Workplane('XY').center(c['x'],-c['z']).rect(c['width'],c['depth']).extrude(4))
for h in holes:
    plate=plate.cut(cq.Workplane('XY').center(h['x'],-h['z']).circle(h['diameter']/2).extrude(4))

# P clamp: opening 12.4 x 10.4 mm. Top flanges meet the underside of the deck.
clamp=cq.Workplane('XY').rect(10,30).extrude(1.7).translate((0,0,10.5))
for y in (-7.2,7.2):
    clamp=clamp.union(cq.Workplane('XY').center(0,y).rect(10,2).extrude(12.2))
clamp=clamp.union(cq.Workplane('XY').rect(10,14.4).extrude(1.8).translate((0,0,10.4)))
for z in (-11.5,11.5): clamp=clamp.cut(cq.Workplane('XY').center(0,-z).circle(1.15).extrude(14))
riser=cq.Workplane('XY').rect(22,18).extrude(14.5).edges('|Z').fillet(2)
for x in (-7.35,7.35): riser=riser.cut(cq.Workplane('XY').center(x,0).circle(1.15).extrude(14.5))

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

def mesh_part(shape,name,color,wheel=False):
    verts,tris=shape.val().tessellate(.075,.12)
    if wheel:
        pts=[[round((v.z-9.5)/1000,8),round(v.x/1000,8),round(v.y/1000,8)] for v in verts]
    else:
        pts=[[round(v.x/1000,8),round(v.z/1000,8),round(-v.y/1000,8)] for v in verts]
    return dict(name=name,color=color,positions=[n for p in pts for n in p],indices=[n for t in tris for n in t])

models={
 'plate':{'parts':[mesh_part(plate,'Round deck','#f2f3ef')],'mountingHoles':[{'center':[h['x']/1000,0,h['z']/1000],'diameter':h['diameter']/1000,'axis':'Y','through':True,'purpose':h['kind']} for h in holes]},
 'clamp':{'parts':[mesh_part(clamp,'N20 P clamp','#d8e2e9')]},
 'riser':{'parts':[mesh_part(riser,'Caster riser','#e4e9e8')]},
 'wheel':{'parts':[mesh_part(hub,'D3 hub','#f5cc3e',True),mesh_part(tyre,'Flexible tyre','#55616c',True)]},
 'caster':{'parts':[mesh_part(caster,'Pololu 953 housing reconstruction','#aab9c7')]},
}
files=[]
def save_shape(name,shape,description):
    path=OUT/name
    cq.exporters.export(shape,str(path),tolerance=.04,angularTolerance=.1)
    files.append(dict(filename=name,label=description,mime='model/stl',units='mm',sha256=hashlib.sha256(path.read_bytes()).hexdigest(),bytes=path.stat().st_size,solids=len(shape.solids().vals()),volume_mm3=round(shape.val().Volume(),6)))
for name,shape,description in [
 ('round-160-plate-v8.stl',plate,'Пластина Ø160 × 4 мм'),
 ('round-n20-clamp-v8.stl',clamp,'Кронштейн N20 · 1 шт.'),
 ('round-caster-riser-v8.stl',riser,'Проставка опоры · 14,5 мм'),
 ('round-wheel-42-solid-v8.stl',whole,'Колесо Ø42 × 19 мм · целиком'),
 ('round-wheel-42-hub-v8.stl',hub,'Диск колеса · D3'),
 ('round-wheel-42-tyre-v8.stl',tyre,'Шина Ø42 мм · гибкий материал'),
 ('round-d3-fit-coupon-v8.stl',coupon,'Пробник D3 · 3,0 / 3,1 / 3,2 мм')]: save_shape(name,shape,description)

doc=ezdxf.new('R2010'); doc.units=4; ms=doc.modelspace()
ms.add_circle((0,0),80)
for c in cutouts:
    x,y=c['x'],-c['z']; w,h=c['width']/2,c['depth']/2
    ms.add_lwpolyline([(x-w,y-h),(x+w,y-h),(x+w,y+h),(x-w,y+h)],close=True)
for h in holes: ms.add_circle((h['x'],-h['z']),h['diameter']/2)
doc.saveas(OUT/'round-160-plate-v8.dxf')
svg=['<svg xmlns="http://www.w3.org/2000/svg" width="160mm" height="160mm" viewBox="-80 -80 160 160">','<g fill="none" stroke="#000" stroke-width="0.05">','<circle cx="0" cy="0" r="80"/>']
for c in cutouts: svg.append(f'<rect x="{c["x"]-c["width"]/2}" y="{c["z"]-c["depth"]/2}" width="{c["width"]}" height="{c["depth"]}"/>')
for h in holes: svg.append(f'<circle cx="{h["x"]}" cy="{h["z"]}" r="{h["diameter"]/2}"/>')
svg+=['</g></svg>']; (OUT/'round-160-plate-v8.svg').write_text('\n'.join(svg))
for ext,mime,label in [('dxf','image/vnd.dxf','Контур лазерной резки · DXF'),('svg','image/svg+xml','Контур 1:1 · SVG')]:
    path=OUT/f'round-160-plate-v8.{ext}'
    files.append(dict(filename=path.name,label=label,mime=mime,units='mm',sha256=hashlib.sha256(path.read_bytes()).hexdigest(),bytes=path.stat().st_size))

filemap={}
def for_ids(ids,names):
    rows=[]
    for name in names:
        info=next(f for f in files if f['filename']==name).copy()
        info['gzipBase64']=base64.b64encode(gzip.compress((OUT/name).read_bytes(),mtime=0)).decode(); info['encoding']='gzip-base64'; info['name']=name
        rows.append(info)
    for id in ids: filemap[id]=rows
for_ids(['chassis-round-160','topPlate-round-160'],['round-160-plate-v8.stl','round-160-plate-v8.dxf','round-160-plate-v8.svg'])
for_ids(['mount-n20-round'],['round-n20-clamp-v8.stl'])
for_ids(['caster-riser-round'],['round-caster-riser-v8.stl'])
for_ids(['wheel-n20-42'],['round-wheel-42-solid-v8.stl','round-wheel-42-hub-v8.stl','round-wheel-42-tyre-v8.stl','round-d3-fit-coupon-v8.stl'])
(OUT/'generated.js').write_text('// Generated by qa/round-v8-generate.py. Scene units: metres; +Y up; front -Z.\nexport const ROUND_V8_MODELS='+json.dumps(models,separators=(',',':'))+';\nexport const ROUND_V8_FILES='+json.dumps(filemap,separators=(',',':'))+';\n')
(OUT/'mounting-map.json').write_text(json.dumps(dict(revision=8,units='mm',frame='X right, Z rear in scene; manufacturing DXF uses Y=-Z',plate=dict(diameter=160,thickness=4),holes=holes,cutouts=cutouts),indent=2))
(OUT/'manifest.json').write_text(json.dumps(dict(revision=8,generator='qa/round-v8-generate.py',physicalTest=False,files=files),indent=2))
print(json.dumps({'files':len(files),'plateHoles':len(holes),'models':list(models),'stlSolids':[f['solids'] for f in files if 'solids' in f],'generatedBytes':(OUT/'generated.js').stat().st_size}))
