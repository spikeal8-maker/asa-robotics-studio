"""Rebuild ASA's original fabrication prototypes in millimetres.

The electronic/mechanical bought-in components remain their manufacturers' parts.
These four ASA parts are new prototype adapters, not Adafruit products.
All display meshes and downloadable STL/DXF/SVG files come from these same solids.
Requires CadQuery; no mesh decimation or welding is performed.
"""
from pathlib import Path
import json, math, base64
import cadquery as cq

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent
models={}; downloads={}; manifest=[]

BASE_HOLES=[(x,z,1.6) for x in (-48,48) for z in (-52,52)]
BASE_HOLES += [(x,z,1.6) for x in (-39.2,39.2) for z in (-69,-51)]
BASE_HOLES += [(-8,68,1.6),(8,68,1.6)]
BASE_SLOTS=[(-24,20,3.2,40),(24,20,3.2,40),(-40,8,16,3.2),(40,8,16,3.2)]
TOP_HOLES=[(x,z,1.6) for x in (-48,48) for z in (-52,52)]
TOP_HOLES += [(x,z,1.6) for x in (-18,18) for z in (14,50)]
TOP_SLOTS=[(-19.695,-.87,4.45,3.2),(-18.425,-49.13,4.45,3.2),(32.375,-33.89,4.45,3.2),(32.375,-5.95,4.45,3.2)]

def plate(w,d,t,holes,slots):
    s=cq.Workplane('XY').box(w,d,t,centered=(True,True,False)).edges('|Z').fillet(8)
    for x,z,r in holes:
        cut=cq.Workplane('XY').center(x,-z).circle(r).extrude(t)
        s=s.cut(cut)
    for x,z,sw,sd in slots:
        cut=cq.Workplane('XY').center(x,-z).slot2D(max(sw,sd),min(sw,sd),90 if sd>sw else 0).extrude(t)
        s=s.cut(cut)
    return s

def svg_plate(w,d,holes,slots):
    out=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}mm" height="{d}mm" viewBox="0 0 {w} {d}"><title>ASA prototype, millimetres, cut paths only</title><g fill="none" stroke="black" stroke-width="0.1">',f'<rect x="0" y="0" width="{w}" height="{d}" rx="8"/>']
    for x,z,r in holes: out.append(f'<circle cx="{x+w/2}" cy="{z+d/2}" r="{r}"/>')
    for x,z,sw,sd in slots:out.append(f'<rect x="{x+w/2-sw/2}" y="{z+d/2-sd/2}" width="{sw}" height="{sd}" rx="{min(sw,sd)/2}"/>')
    return ''.join(out)+ '</g></svg>'

def mesh(s):
    # Individual BRep faces retain duplicated boundary vertices. This preserves
    # creases; smooth normals are averaged only within one analytic CAD face.
    pos=[]; inds=[]; normals=[]
    for face in s.val().Faces():
        vs,fs=face.tessellate(.12,.22)
        vv=[[v.x/1000,v.z/1000,-v.y/1000] for v in vs]
        nn=[[0.,0.,0.] for _ in vv]
        for a,b,c in fs:
            u=[vv[b][j]-vv[a][j] for j in range(3)];v=[vv[c][j]-vv[a][j] for j in range(3)]
            n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
            for k in (a,b,c):
                for j in range(3):nn[k][j]+=n[j]
        offset=len(pos)//3
        for v,n in zip(vv,nn):
            length=math.sqrt(sum(x*x for x in n)) or 1
            pos.extend(round(x,8) for x in v)
            normals.extend(round(x/length,6) for x in n)
        for f in fs:inds.extend(offset+i for i in f)
    return {'positions':pos,'indices':inds,'normals':normals,'color':'#dce5ed'}

def add(id,name,s,filename,*,plate_info=None,color='#cbd6e0',count=1):
    assert s.val().isValid(),id
    assert len(s.val().Solids())==1,id
    bb=s.val().BoundingBox();part=mesh(s);part['color']=color
    models[id]={'name':name,'units':'m','dimensions':[bb.xlen/1000,bb.zlen/1000,bb.ylen/1000],'parts':[part], 'fabrication':True,'quantity':count,'license':'Original design for ASA LAB','author':'ASA LAB project','sourceType':'ASA original prototype'}
    stl=HERE/(filename+'.stl');cq.exporters.export(s,str(stl),tolerance=.08,angularTolerance=.18)
    step=HERE/(filename+'.step');cq.exporters.export(s,str(step))
    files=[{'filename':stl.name,'mime':'model/stl','base64':base64.b64encode(stl.read_bytes()).decode(),'label':'STL для печати','description':'Миллиметры; деталь-прототип, допуски требуют проверки.'}]
    if plate_info:
        w,d,holes,slots=plate_info
        dxf=HERE/(filename+'.dxf');cq.exporters.export(s.faces('>Z'),str(dxf))
        svg=HERE/(filename+'.svg');svg.write_text(svg_plate(w,d,holes,slots))
        files += [{'filename':dxf.name,'mime':'image/vnd.dxf','content':dxf.read_text(),'label':'DXF для резки','description':'Масштаб 1:1, мм. Компенсацию ширины реза задайте в CAM.'},{'filename':svg.name,'mime':'image/svg+xml','content':svg.read_text(),'label':'SVG для резки','description':'Контуры 1:1, мм; толщина материала 3 мм.'}]
    downloads[id]=files
    manifest.append({'id':id,'name':name,'dimensions_mm':[round(bb.xlen,3),round(bb.ylen,3),round(bb.zlen,3)],'volume_mm3':round(s.val().Volume(),3),'valid':s.val().isValid(),'solid_count':len(s.val().Solids()),'quantity':count,'preview_triangles':len(part['indices'])//3,'files':[f['filename'] for f in files]+[step.name]})

base=plate(130,180,3,BASE_HOLES,BASE_SLOTS)
add('chassis-asa-plate','ASA · нижняя пластина 130 × 180 × 3 мм',base,'ASA-base-130x180x3',plate_info=(130,180,BASE_HOLES,BASE_SLOTS),color='#d6e0eb')
top=plate(110,120,3,TOP_HOLES,TOP_SLOTS)
add('topPlate-asa','ASA · верхняя пластина 110 × 120 × 3 мм',top,'ASA-top-110x120x3',plate_info=(110,120,TOP_HOLES,TOP_SLOTS),color='#e4ebf2')
# U-saddle for a nominal 22-mm-wide TT body, retained with cable ties.
# In CAD axes: X lateral, Y longitudinal, Z vertical. Its inner width is 24.4.
# This is a measured-clearance prototype, not a copy of a commercial bracket.
saddle=cq.Workplane('XY').box(30.4,14,3,centered=(True,True,False))
for side in (-1,1):
    saddle=saddle.union(cq.Workplane('XY').center(side*13.7,0).box(3,14,27.7,centered=(True,True,False)))
saddle=saddle.union(cq.Workplane('XY').center(-21,0).workplane(offset=24.7).box(14.6,28,3,centered=(True,True,False)))
for y in (-9,9):
    saddle=saddle.cut(cq.Workplane('XY').center(-22,y).workplane(offset=24.7).circle(1.6).extrude(3))
# Cable-tie slots through the floor, beside the supported motor.
for x in (-9,9):saddle=saddle.cut(cq.Workplane('XY').center(x,0).slot2D(8,2.8,90).extrude(3))
add('mount-tt-saddle','ASA · ложемент TT под стяжки',saddle,'ASA-TT-saddle',color='#587aa3',count=2)
spacer=cq.Workplane('XY').circle(4).circle(1.6).extrude(42)
add('standoffs-asa-42','ASA · дистанционная втулка M3 × 42 мм',spacer,'ASA-spacer-M3-42',color='#8596aa',count=4)
manifest_doc={'units':'mm','status':'fabrication prototype, not physically validated','base_holes_xz_mm':BASE_HOLES,'base_slots_xz_size_mm':BASE_SLOTS,'top_holes_xz_mm':TOP_HOLES,'top_slots_xz_size_mm':TOP_SLOTS,'parts':manifest}
(HERE/'manifest.json').write_text(json.dumps(manifest_doc,ensure_ascii=False,indent=2)+'\n')
js='/*! ASA original fabrication prototypes, prepared for the ASA LAB project.\n * Design source: assets/fabrication/generate.py. Units: metres in meshes, millimetres in STL/DXF/SVG.\n * Prototype mechanical adapters; no physical fabrication validation has been performed.\n */\n'
js+='export const fabricationModels='+json.dumps(models,ensure_ascii=False,separators=(',',':'))+';\n'
js+='export const FABRICATION_FILES='+json.dumps(downloads,ensure_ascii=False,separators=(',',':'))+';\n'
(ROOT/'src/fabrication.js').write_text(js)
print(json.dumps({'parts':manifest,'module_bytes':len(js.encode())},ensure_ascii=False))
