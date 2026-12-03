import * as THREE from 'three';
import {createFieldBookModelV20} from './catalog-visual-v20.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CanvasSceneRenderer } from './canvas-renderer.js';
import { createRobotModel } from './robot-model.js';
import { createManipulatorModel } from './manipulator-v15.js';
import { optimizeRobotViewV15 } from './render-detail-v15.js';
import { createTrackSurfaceSamplerV15 } from './track-surface-v15.js';
import {createInkSurfaceSamplerV19,inkWorldPointsV19,objectInkSurfaceV19,fieldSelectionContourV19,isFieldSupportV19} from './field-surfaces-v19.js';
import {isRobotPoseLockedV19} from './field-lock-v19.js';
import { fieldInkDepthV16, viewFrameIntervalV16 } from './field-decals-v16.js';
import {createPenStrokeLayerV16} from './pen-strokes-v16.js';
import { addModelEdges, updateModelEdges } from './model-edges.js';
import { createRulerOverlay, measureAssemblyBounds } from './ruler-v7.js';
import { createBalanceOverlay } from './balance-v7.js';
import { stepSimulation, stepEditorPhysics, resetSimulation, invalidateSimulation, terrainHeight, propSupportHeight, tilePaths, beginObjectDrag, endObjectDrag, beginRobotDrag, endRobotDrag, placeRobotOnSurface, placeFieldObject, getCourseSummary } from './physics.js';
import { isMovableFieldObject, fieldBounds, fieldHasBorders, pointerPlanePoint, pointerInsideCanvas } from './field-runtime-v9.js';
import { fieldMouseAction, selectionPivot, pointerAxisCoordinate, resizedDimension, rotationDragAngle, canBeginFieldEdit, advanceFieldGesture, softSnapFieldPoint, fieldWallGridOffsets, fieldObjectEdgeTargets, fieldLineBounds, translatedFieldLine, rotatedFieldLine } from './field-interaction-v10.js';
import { canResizeFieldObject, editableFieldDimensions, fieldDimensionLimit, clampFieldDimensions, applyFieldPropertyPatch, getFieldObjectExtents, fieldObjectShape } from './field-properties-v10.js';

import {fieldSurfaceMaterialV11,resolveFieldAppearance,createContinuousArchGeometry,createFieldBallModel} from './field-appearance-v11.js';
import {advanceFieldFocusV17,selectionFootprintV17,robotFieldCameraPoseV26} from './field-camera-v17.js';
import {ZONE_COLORS_V17} from './field-zones-v17.js';
import {createFieldZoneDecal,createFieldStartMarker,createFieldFeedback,updateFieldZonePresentationV17} from './field-feedback-v12.js';
import {fieldImageKey,fieldImageStatus,fieldImagePixels,ensureFieldImage} from './field-image-v13.js';
import {createFieldImageSurface} from './field-image-surface-v13.js';
import {conformFieldDecalV23,decalSurfaceSamplerV23,isDecalSupportV23} from './field-decal-projection-v23.js';
import {FIELD_IMAGE_SELECTION_V23,fieldImageObjectV23,transformFieldImageV23,imageCornerV23,resizeFieldImageCornerV23} from './field-image-object-v23.js';
import {fieldOverviewBoundsV24,trackPlacementOutlineV24,lineSelectionOutlineV24} from './field-authoring-v24.js';

import { FIELD_OBJECT_DEFAULTS, FIELD_TILE_SIZE, isTerrainType, fieldObjectDimensions, getTerrainPolyhedron, subdivideFieldLine } from './field-geometry-v8.js';

// Shared Three.js scene for the field and physical component assembly. Units: metres.
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const number = (x, d = 0) => Number.isFinite(Number(x)) ? Number(x) : d;
const material = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.64, metalness: 0.04, ...opts });

const OBJECTS = FIELD_OBJECT_DEFAULTS;

export function getObjectDefaults(type) {
  const known = OBJECTS[type] ? type : 'block';
  return { ...OBJECTS[known], type: known, x: 0, z: 0, rotation: 0, y: 0 };
}

export function defaultObjects() {
  return [
    { ...getObjectDefaults('wall'), id: 'wall-a', x: -1.35, z: -0.55, width: 0.82 },
    { ...getObjectDefaults('wall'), id: 'wall-b', x: 1.65, z: -0.95, rotation: Math.PI / 2 },
    { ...getObjectDefaults('ball'), id: 'ball-a', x: -0.25, z: 0.38 },
    { ...getObjectDefaults('can'), id: 'can-a', x: 0.15, z: -0.8 },
    { ...getObjectDefaults('ramp'), id: 'ramp-a', x: 1.02, z: 0.48 },
    { ...getObjectDefaults('arch'), id: 'arch-a', x: 0.65, z: -1.65 },
    { ...getObjectDefaults('block'), id: 'block-a', x: -1.72, z: -1.5 },
  ];
}

function tag(object, selection) {
  object.traverse(child => { if (child.isMesh && child.name !== 'contact-shadow' && !child.userData.noPick) child.userData.selection = selection; });
  return object;
}

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function cylinder(radius, height, mat, x = 0, y = 0, z = 0, segments = 24) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, segments), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function roundedShape(w, d, radius) {
  const x = -w / 2, y = -d / 2, r = radius;
  const shape = new THREE.Shape();
  shape.moveTo(x + r, y); shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + d - r); shape.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  shape.lineTo(x + r, y + d); shape.quadraticCurveTo(x, y + d, x, y + d - r);
  shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}

function plate(w, d, thickness, mat, holes = true) {
  const shape = roundedShape(w, d, 0.014);
  if (holes) {
    for (const x of [-w / 2 + 0.017, w / 2 - 0.017]) {
      for (const z of [-d / 2 + 0.018, -0.025, 0.025, d / 2 - 0.018]) {
        const hole = new THREE.Path(); hole.absarc(x, z, 0.0032, 0, TAU, true); shape.holes.push(hole);
      }
    }
    for (const x of [-0.024, 0.024]) {
      const hole = roundedShape(0.008, 0.027, 0.0025);
      const path = new THREE.Path(hole.getPoints().map(v => new THREE.Vector2(v.x + x, v.y)));
      shape.holes.push(path);
    }
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: 0.0006, bevelThickness: 0.0006, curveSegments: 10 });
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

function textureCanvas(width, height, paint) {
  if(typeof document==='undefined')return null;
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d'); paint(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function boardTexture(driver = false) {
  return textureCanvas(768, 512, (ctx, w, h) => {
    ctx.fillStyle = driver ? '#bd4339' : '#23868d'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = driver ? '#e98573' : '#73c5bd'; ctx.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      const y = 45 + i * 31;
      ctx.beginPath(); ctx.moveTo(22, y); ctx.lineTo(100 + (i % 5) * 90, y); ctx.lineTo(140 + (i % 5) * 90, y + 28); ctx.lineTo(w - 28, y + 28); ctx.stroke();
    }
    ctx.fillStyle = '#effff8'; ctx.textAlign = 'center'; ctx.font = 'bold 80px Arial';
    ctx.fillText(driver ? 'L298N' : 'UNO', w / 2, h * 0.58);
    ctx.font = '24px Arial'; ctx.fillText(driver ? 'MOTOR DRIVER' : 'ARDUINO · REV3', w / 2, h * 0.72);
    if (!driver) {
      ctx.font = '18px Arial'; ctx.fillText('DIGITAL · PWM', w * 0.55, 42); ctx.fillText('POWER        ANALOG IN', w * 0.55, h - 24);
    }
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = '#d9c78e'; ctx.beginPath(); ctx.arc(35 + i * 63, 15, 5, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(35 + i * 63, h - 14, 5, 0, TAU); ctx.fill();
    }
  });
}

function surfaceLabel(texture, w, d, y) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 }));
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = y; mesh.receiveShadow = true;
  return mesh;
}

function wire(points, color, radius = 0.0012) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, radius, 6, false), material(color, { roughness: 0.65 }));
  mesh.castShadow = true;
  return mesh;
}

function contactShadow(width, depth, opacity = 0.22) {
  const tex = textureCanvas(128, 128, (ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, w / 2);
    grad.addColorStop(0, 'rgba(30,42,62,.48)'); grad.addColorStop(0.5, 'rgba(30,42,62,.23)'); grad.addColorStop(1, 'rgba(30,42,62,0)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = 0.004; mesh.renderOrder = 1;
  mesh.userData.cpuLayer = -9;mesh.name='contact-shadow';mesh.userData.noPick=true;mesh.raycast=()=>{};
  return mesh;
}

function makeWheel(radius, style, mats) {
  const spin = new THREE.Group();
  const width = style === 'offroad' ? 0.029 : 0.021;
  const tire = cylinder(radius, width, mats.rubber, 0, 0, 0, 40); tire.rotation.z = Math.PI / 2; spin.add(tire);
  const treadGeo = new THREE.BoxGeometry(width + 0.0008, style === 'offroad' ? 0.005 : 0.0026, style === 'offroad' ? 0.008 : 0.0045);
  const treads = new THREE.InstancedMesh(treadGeo, mats.tread, 32);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * TAU; dummy.position.set(0, Math.cos(a) * (radius - 0.0002), Math.sin(a) * (radius - 0.0002)); dummy.rotation.set(a, 0, 0); dummy.updateMatrix(); treads.setMatrixAt(i, dummy.matrix);
  }
  treads.castShadow = true; spin.add(treads);
  for (const s of [-1, 1]) {
    const hub = cylinder(radius * 0.64, 0.003, mats.hub, s * (width / 2 + 0.001), 0, 0, 32); hub.rotation.z = Math.PI / 2; spin.add(hub);
    const center = cylinder(radius * 0.2, 0.005, mats.brass, s * (width / 2 + 0.003), 0, 0, 20); center.rotation.z = Math.PI / 2; spin.add(center);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU;
      const spoke = box(0.004, radius * 0.32, radius * 0.16, mats.ivory, s * (width / 2 + 0.003), Math.cos(a) * radius * 0.38, Math.sin(a) * radius * 0.38);
      spoke.rotation.x = a; spin.add(spoke);
    }
  }
  return spin;
}

const createRobot = (config,onField) => config.manipulator ? createManipulatorModel(config,onField) : createRobotModel(config,onField);

function makeTerrain(def) {
  const data=getTerrainPolyhedron({...def,scale:1}),vertices=[];
  for(const face of data.faces)for(let i=1;i<face.length-1;i++)for(const index of [face[0],face[i],face[i+1]])vertices.push(...data.vertices[index]);
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();const uv=[];for(let i=0;i<vertices.length;i+=3)uv.push(vertices[i]/Math.max(.01,number(def.width,.3))+.5,(vertices[i+2]+vertices[i+1])/Math.max(.01,number(def.depth,.3))+.5);geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const mesh=new THREE.Mesh(geometry,fieldSurfaceMaterial(def));mesh.castShadow=mesh.receiveShadow=true;return mesh;
}

const fieldSurfaceMaterial=fieldSurfaceMaterialV11;

export function buildFieldObject(def,state=null) {
  if(def.type==='zone')return tag(conformFieldDecalV23(createFieldZoneDecal(def,state),def,state),{kind:'object',id:def.id});
  const group = new THREE.Group();
  const color = def.type.startsWith('track-')&&def.inverted?'#27323d':resolveFieldAppearance(def).color;
  const mat = def.type.startsWith('track-')?null:fieldSurfaceMaterial({...def,color});
  if (def.type.startsWith('track-')) {
    const size=number(def.width,.3),depth=number(def.depth,size);
    // A route module is a square editing footprint, not an opaque floor tile.
    // The invisible hit plane lets its empty corners remain easy to select.
    const footprint=new THREE.Mesh(new THREE.PlaneGeometry(size,depth),new THREE.MeshBasicMaterial({transparent:true,opacity:0,colorWrite:false,depthWrite:false,side:THREE.DoubleSide}));
    footprint.rotation.x=-Math.PI/2;footprint.position.y=.00001;footprint.name='track-edit-footprint';footprint.userData.noFeatureEdges=true;group.add(footprint);
    for(const points of tilePaths(def.type,size,depth))group.add(lineRibbon({points,width:number(def.lineWidth,.02),color:def.inverted?'#ffffff':def.lineColor||'#25303a'},.00001));
    conformFieldDecalV23(group,def,state);
  } else if (def.type === 'wall' || def.type === 'block' || def.type === 'brick') {
    const base = OBJECTS[def.type] || {width:.25,height:.065,depth:.12}; group.add(box(number(def.width, base.width), number(def.height, base.height), number(def.depth, base.depth), mat, 0, number(def.height, base.height) / 2, 0));
    if(def.material==='foam'&&def.suctionSurface==='sealed-top'){const top=new THREE.Mesh(new THREE.PlaneGeometry(def.width*.94,def.depth*.94),material(color,{roughness:.64,metalness:0}));top.rotation.x=-Math.PI/2;top.position.y=def.height+.00015;top.name='sealed-suction-face';top.userData.noFeatureEdges=true;top.userData.noPick=true;group.add(top);}
  } else if(def.type==='book'){
    group.add(createFieldBookModelV20(def,fieldObjectDimensions({...def,scale:1}),mat));
  } else if(def.type==='cup'){
    const {cup:c}=fieldObjectShape(def),body=new THREE.Group();
    const lathe=(profile)=>{const mesh=new THREE.Mesh(new THREE.LatheGeometry(profile.map(([x,y])=>new THREE.Vector2(x,y)),c.segments),mat);mesh.position.x=c.centerX;mesh.castShadow=mesh.receiveShadow=true;return mesh;};
    body.add(lathe([[c.outerRadius,0],[c.topRadius,c.bodyHeight-c.roofThickness],[c.innerTopRadius,c.bodyHeight-c.roofThickness],[c.innerRadius,0],[c.outerRadius,0]]));
    body.add(cylinder(c.topRadius,c.roofThickness,mat,c.centerX,c.bodyHeight-c.roofThickness/2,0,c.segments));
    body.add(lathe([[c.footOuterRadius,c.bodyHeight],[c.footOuterRadius,c.bodyHeight+c.footHeight],[c.footInnerRadius,c.bodyHeight+c.footHeight],[c.footInnerRadius,c.bodyHeight],[c.footOuterRadius,c.bodyHeight]]));
    const handleCurve=new THREE.CatmullRomCurve3(c.handlePoints.map(p=>new THREE.Vector3(...p)),false,'catmullrom',.5);
    const handle=new THREE.Mesh(new THREE.TubeGeometry(handleCurve,32,c.handleTube,10,false),mat);handle.name='coffee-cup-handle';handle.castShadow=true;body.add(handle);body.scale.fromArray(c.scale);group.add(body);
  } else if (def.type === 'ball') {
    const r=number(def.radius,OBJECTS.ball.radius);
    group.add(createFieldBallModel(def,r,mat),contactShadow(r*3.3,r*3.3,.25));
  } else if (def.type === 'can') {
    const h = number(def.height, OBJECTS.can.height), r = number(def.radius, OBJECTS.can.radius);
    const aluminum=material('#d8e0e5',{metalness:.38,roughness:.34});
    const foot=Math.min(.007,h*.08),shoulder=Math.min(.012,h*.12),rimTube=Math.min(.0012,r*.04),neck=r*.84;
    // A beverage can has a smooth drawn body and narrowed shoulders. Its rolled
    // edges stay inside the declared diameter and height, including the tab.
    const profile=[[0,.001],[r*.65,.001],[r*.82,.0015],[r*.87,.002],[r*.9,foot*.48],[r*.98,foot],[r,foot*1.5],[r,h-shoulder],[r*.98,h-shoulder*.7],[r*.9,h-.005],[neck,h-.003],[neck,h-.002],[0,h-.002]].map(([x,y])=>new THREE.Vector2(x,y));
    const shell=new THREE.Mesh(new THREE.LatheGeometry(profile,48),mat);shell.castShadow=shell.receiveShadow=true;shell.name='can-smooth-shell';group.add(shell);
    for(const [radius,y] of [[r*.86,rimTube],[neck,h-rimTube]]){
      const rim=new THREE.Mesh(new THREE.TorusGeometry(radius,rimTube,8,48),aluminum);rim.rotation.x=Math.PI/2;rim.position.y=y;rim.name=y<h/2?'can-bottom-rim':'can-top-rim';group.add(rim);
    }
    const lid=cylinder(neck-rimTube,.0007,aluminum,0,h-.0022,0,48);lid.name='can-lid';group.add(lid);
    // Stamped opening outline and a small oval pull ring above the recessed lid.
    const opening=new THREE.Mesh(new THREE.TorusGeometry(r*.17,.00035,5,28),material('#9caeb9',{metalness:.35,roughness:.4}));opening.scale.set(.82,1.3,1);opening.rotation.x=-Math.PI/2;opening.position.set(0,h-.0018,-r*.30);group.add(opening);
    const tab=new THREE.Mesh(new THREE.TorusGeometry(r*.125,.00055,6,24),aluminum);tab.scale.set(.83,1.52,1);tab.rotation.x=-Math.PI/2;tab.position.set(0,h-.0011,r*.13);tab.name='can-pull-tab';group.add(tab);
    group.add(box(r*.13,.0005,r*.12,aluminum,0,h-.00125,-r*.045));
    group.add(cylinder(r*.041,.0007,aluminum,0,h-.00115,-r*.055,14));
  } else if (isTerrainType(def.type)) {
    group.add(makeTerrain(def));
  } else if (def.type === 'arch') {
    const d=fieldObjectDimensions({...def,scale:1}),mesh=new THREE.Mesh(createContinuousArchGeometry(d.width,d.height,d.depth),mat);
    mesh.name='continuous-arch';mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  }
  if(!['zone'].includes(def.type)&&!def.type.startsWith('track-')){
    const half=fieldObjectDimensions({...def,scale:1}).height/2;
    const body=new THREE.Group();body.name='rigid-visual';
    for(const child of [...group.children]){if(child.name==='contact-shadow')continue;group.remove(child);child.position.y-=half;body.add(child);}
    body.position.y=half;group.add(body);group.userData.dynamicBody=body;group.userData.halfHeight=half;
    const d=fieldObjectDimensions({...def,scale:1});if(!group.getObjectByName('contact-shadow'))group.add(contactShadow(d.width*1.5,d.depth*1.5,.2));
  }
  tag(group, { kind: 'object', id: def.id });addModelEdges(group,{opacity:.68,threshold:26});return group;
}

/** The catalogue shows a physical-looking square sample. It is never used by
 * the field renderer or sensors: placed route modules keep transparent gaps. */
export function buildFieldCatalogObjectV24(def){
 const group=buildFieldObject(def);
 // A tilted can has no floor in its isolated card; a floor shadow must not
 // turn into a vertical translucent sheet when the can tumbles on hover.
 if(def.type==='can'){const shadow=group.getObjectByName('contact-shadow');if(shadow){shadow.removeFromParent();disposeObject(shadow);}}
 if(def.type?.startsWith('track-')){
  const width=number(def.width,.3),depth=number(def.depth,width);
  const sample=new THREE.Mesh(new THREE.PlaneGeometry(width,depth),new THREE.MeshBasicMaterial({color:def.inverted?'#344252':'#f4f2e9',side:THREE.DoubleSide,toneMapped:false}));
  sample.rotation.x=-Math.PI/2;sample.position.y=-.00015;sample.name='catalog-track-square';sample.userData.noFeatureEdges=true;sample.userData.previewOnly=true;sample.userData.cpuLayer=-14;sample.renderOrder=-1;group.add(sample);
  const edge=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-width/2,0,-depth/2],[width/2,0,-depth/2],[width/2,0,depth/2],[-width/2,0,depth/2]].map(p=>new THREE.Vector3(...p))),new THREE.LineBasicMaterial({color:'#a8b2c0',toneMapped:false}));
  edge.name='catalog-track-square-edge';edge.userData.previewOnly=true;edge.userData.cpuLineWidth=1.3;group.add(edge);
 }
 return group;
}

export function defaultLines() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.45, 0, 1.5), new THREE.Vector3(-1.45, 0, .77), new THREE.Vector3(-.8, 0, .12),
    new THREE.Vector3(-.95, 0, -.78), new THREE.Vector3(-.6, 0, -1.43), new THREE.Vector3(.7, 0, -1.6)
  ]);
  return [{id:'line-starter',points:curve.getPoints(80).map(p=>[p.x,p.z]),width:.035,color:'#303945'}];
}

function lineRibbon(def, y = .006, terrainState=null) {
  const input=terrainState?inkWorldPointsV19(def,terrainState.objects):def.points;
  const pts = terrainState?subdivideFieldLine(input):(input || []).filter(p=>Array.isArray(p)&&Number.isFinite(+p[0])&&Number.isFinite(+p[1]));
  const sample=terrainState?createInkSurfaceSamplerV19(terrainState.objects,def):()=>0;
  const vertices=[],indices=[],valid=[],half=clamp(number(def.width,.02),.005,.12)/2;
  for(let i=0;i<pts.length;i++){
    const prev=pts[Math.max(0,i-1)],next=pts[Math.min(pts.length-1,i+1)];
    const dx=next[0]-prev[0],dz=next[1]-prev[1],len=Math.hypot(dx,dz)||1,nx=dz/len*half,nz=-dx/len*half;
    const ax=pts[i][0]+nx,az=pts[i][1]+nz,bx=pts[i][0]-nx,bz=pts[i][1]-nz;
    const ay=sample(ax,az),by=sample(bx,bz);valid.push(ay!==null&&by!==null);
    vertices.push(ax,y+(ay??0),az,bx,y+(by??0),bz);
    if(i>0&&valid[i]&&valid[i-1]){const j=(i-1)*2;indices.push(j,j+1,j+2,j+1,j+3,j+2);}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();
  // Ink shares the solid floor's depth and is composited before checkpoint
  // labels. It must not become a raised occluder for those floor annotations.
  const mesh=new THREE.Mesh(geo,fieldInkDepthV16(new THREE.MeshBasicMaterial({color:def.color||'#29343d',side:THREE.DoubleSide,toneMapped:false})));
  mesh.userData.cpuLayer=-12;mesh.userData.noFeatureEdges=true;mesh.renderOrder=def.id?3:2;
  if(def.id)mesh.userData.selection={kind:'line',id:def.id};
  return mesh;
}


export function buildFieldAnnotation(def,state=null) {
  // Above the 8 µm floor image, below the 20 µm checkpoint ink.
  const inkHeight=.00001;
  if(typeof def.text!=='string')return lineRibbon(def,inkHeight,state);
  const bounds=fieldLineBounds(def),text=def.text.slice(0,80),texture=textureCanvas(Math.max(128,Math.ceil(text.length*62+20)),160,(ctx,w,h)=>{
    ctx.clearRect(0,0,w,h);ctx.fillStyle=def.color||'#29343d';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 112px Arial, sans-serif';ctx.fillText(text,w/2,h/2,w-12);
  });
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(bounds.width,bounds.height),fieldInkDepthV16(new THREE.MeshBasicMaterial({color:texture?'#ffffff':def.color||'#29343d',map:texture,side:THREE.DoubleSide,toneMapped:false}),3));
  mesh.rotation.x=-Math.PI/2;mesh.userData.cpuLayer=-12;mesh.renderOrder=3;mesh.userData.selection={kind:'line',id:def.id};mesh.name='field-text';
  const group=new THREE.Group();group.add(mesh);group.position.set(number(def.x),(state?createInkSurfaceSamplerV19(state.objects,def)(number(def.x),number(def.z))??0:0)+inkHeight,number(def.z));group.rotation.y=number(def.rotation);return group;
}


function fieldDimensions(state){return fieldBounds(state.field);}
function fieldStart(state){const {width,depth}=fieldDimensions(state),s=state.field?.start||{x:-1.45,z:1.3,yaw:0};return{x:clamp(number(s.x),-width/2+.15,width/2-.15),z:clamp(number(s.z),-depth/2+.15,depth/2-.15),yaw:number(s.yaw)};}
function rectangleGrid(width,depth,step,color='#cbd0d7',opacity=.66,edgeAligned=false){
  const points=[];
  if(edgeAligned){
    for(let i=1;i*step<width-1e-8;i++){const x=-width/2+i*step;points.push(x,.002,-depth/2,x,.002,depth/2);}
    for(let i=1;i*step<depth-1e-8;i++){const z=-depth/2+i*step;points.push(-width/2,.002,z,width/2,.002,z);}
  }else{
    for(let i=Math.ceil((-width/2-step/2)/step);i<=Math.floor((width/2-step/2)/step);i++){const x=(i+.5)*step;points.push(x,.002,-depth/2,x,.002,depth/2);}
    for(let i=Math.ceil((-depth/2-step/2)/step);i<=Math.floor((depth/2-step/2)/step);i++){const z=(i+.5)*step;points.push(-width/2,.002,z,width/2,.002,z);}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  const grid=new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false}));grid.userData.cpuLayer=-15;grid.userData.cpuBeforeTransparent=true;grid.renderOrder=0;return grid;
}

function simplifyPoints(points,tolerance=.004){
  if(points.length<3)return points;
  const output=[points[0]];
  for(let i=1;i<points.length-1;i++){const a=output[output.length-1],b=points[i],c=points[i+1];const acx=c[0]-a[0],acz=c[1]-a[1],len=Math.hypot(acx,acz);const dist=len?Math.abs(acx*(a[1]-b[1])-(a[0]-b[0])*acz)/len:Math.hypot(b[0]-a[0],b[1]-a[1]);if(dist>tolerance||Math.hypot(b[0]-a[0],b[1]-a[1])>.08)output.push(b);}
  output.push(points[points.length-1]);return output;
}

function disposeObject(root) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  root.traverse(obj => {
    if (obj.geometry) geometries.add(obj.geometry);
    for (const mat of Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : []) {
      materials.add(mat); for (const key of ['map', 'alphaMap', 'normalMap', 'roughnessMap', 'bumpMap']) if (mat[key]) textures.add(mat[key]);
    }
  });
  geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose());
}

function poseObject(group, def, state) {
  const dynamic=group.userData.dynamicBody,half=number(group.userData.halfHeight),scale=clamp(number(def.scale,1),.1,5);
  const pos=Array.isArray(def.physicsPosition)?def.physicsPosition:null;
  group.position.set(number(def.x),pos?number(pos[1])-half*scale:number(def.y),number(def.z));
  group.rotation.y=dynamic&&Array.isArray(def.quaternion)?0:number(def.rotation);group.scale.setScalar(scale);
  if(dynamic){
    dynamic.position.y=half;
    if(Array.isArray(def.quaternion))dynamic.quaternion.fromArray(def.quaternion);
    else if(def.type==='ball')dynamic.rotation.set(number(def.rollX),0,number(def.rollZ));
    else dynamic.quaternion.identity();
    const shadow=group.getObjectByName('contact-shadow');
    if(shadow){const bottom=number(def.y)+fieldObjectDimensions(def).height/2-getFieldObjectExtents(def).y,support=propSupportHeight(state,number(def.x),number(def.z),def.id,bottom+.004);shadow.position.y=(Math.min(bottom,support)-group.position.y+.004)/scale;}
  }
  if(def.type==='zone'&&group.userData.zoneSurface){
    const passed=state.sim?.manipulatorTask?.completedZoneIds?.includes(def.id)||state.sim?.course?.events?.some(event=>event.id===def.id&&['checkpoint','finish','start'].includes(event.type));
    const color=def.color||ZONE_COLORS_V17[def.zoneType]||ZONE_COLORS_V17.checkpoint;
    group.userData.zoneSurface.material.color.set(color);group.userData.zoneSurface.material.opacity=passed?.055:.025;group.userData.zoneOutline.material.color.set(color);group.userData.zoneLabel?.material.color.set(color);
  }
}

export function createView(container, options = {}) {
  let state = options.state, kind = options.kind || 'field', mini = !!options.mini;
  let disposed=false,active=true,visible=true,contextLost=false,needsResize=true,tool='select',preset='perspective',pointer=null,frame=0,dirty=true,needsStateUpdate=true,lastVisualKey='';
  let robotKey='',objectsKey='',fieldKey='',fieldSizeKey='',linesKey='',robot,objectGroups=new Map(),objectModelKeys=new Map(),lineGroups=new Map(),fieldGroup=null,draftMesh=null,catalogGhost=null,catalogGhostKey='',catalogGuide=null;
  let fieldImageSurface=null,fieldImageGeometryKey='',pendingFieldImage=null;
  let chaseFrame=null;
  const verticalAxis=new THREE.Vector3(0,1,0);
  let focusKey='',lastPivot=null,panGesture=false,highlightedRoot=null,interactionUntil=0,lastRobotPoseKey='',renderCount=0,poseUpdateCount=0;
  if (!state) throw new Error('Robotics3D requires a shared state');
  let renderer;
  try {
    const probe = document.createElement('canvas');
    const context = probe.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!context) throw new Error('WebGL2 unavailable');
    renderer = new THREE.WebGLRenderer({ canvas: probe, context, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    container.dataset.renderer = 'webgl2';
  } catch (_) {
    // A field remains a field when placed in the program's side panel. Give
    // both field views the same bounded backing-store budget; catalogue and
    // robot miniatures keep their separate, smaller policy.
    renderer = new CanvasSceneRenderer({ mini, maxPixels: kind === 'field' ? 900000 : undefined });
    container.dataset.renderer = 'canvas3d';
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, kind === 'field' || !mini ? 1.5 : 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !mini; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement; canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none;'; canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', kind === 'robot' ? 'Интерактивная 3D-модель робота. Левая кнопка выбирает деталь и переносит её в режиме перемещения; правая вращает модель, средняя или Shift с правой перемещает камеру. Колесо меняет масштаб. На телефоне один палец вращает модель, два пальца меняют масштаб и перемещают камеру.' : 'Интерактивное 3D-поле. Левая кнопка выбирает и переносит предмет; правая вращает вокруг выбранного предмета, средняя перемещает камеру. Колесо приближает к выбранному предмету. На телефоне один палец переносит предмет или вращает фон, два пальца меняют масштаб и перемещают камеру.');
  container.appendChild(canvas);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(kind === 'robot' ? '#f0f3f7' : '#edf0f5');
  const camera = new THREE.PerspectiveCamera(kind === 'robot' ? 34 : 42, 1, kind === 'robot' ? 0.005 : 0.025, 80);
  const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.dampingFactor = 0.12; controls.rotateSpeed = 0.65; controls.zoomSpeed = 0.7; controls.panSpeed = 0.6;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  const activeTouches = new Set();
  const ruler = kind === 'robot' && !mini ? createRulerOverlay({container,camera,getRobot:()=>robot,getState:()=>state,onChange:()=>{dirty=true;},onClose:()=>options.onMeasurementClose?.()}) : null;
  const balance = kind === 'robot' && !mini ? createBalanceOverlay({container,camera,getState:()=>state}) : null;
  controls.minDistance = kind === 'robot' ? 0.19 : 0.07; controls.maxDistance = kind === 'robot' ? 1.6 : 13;
  controls.maxPolarAngle = kind === 'robot' ? Math.PI - .02 : Math.PI / 2 - 0.035; controls.minPolarAngle = 0.02;
  controls.mouseButtons = {LEFT:null,MIDDLE:THREE.MOUSE.PAN,RIGHT:THREE.MOUSE.ROTATE};
  scene.add(new THREE.HemisphereLight('#ffffff', '#8c98ad', 1.9));
  const sun = new THREE.DirectionalLight('#fffaf3', 2.7); sun.position.set(3, 5, 3); sun.castShadow = !mini;
  sun.shadow.mapSize.set(1024, 1024); const extent = kind === 'robot' ? 0.5 : 3.7;
  sun.shadow.camera.left = -extent; sun.shadow.camera.right = extent; sun.shadow.camera.top = extent; sun.shadow.camera.bottom = -extent;
  sun.shadow.camera.near = 0.5; sun.shadow.camera.far = 15; sun.shadow.bias = -0.0003; sun.shadow.normalBias = kind === 'robot' ? 0.001 : 0.006; sun.shadow.radius = 4; scene.add(sun);
  const fill = new THREE.DirectionalLight('#d4e0f3', .75); fill.position.set(-3, 2, -3); scene.add(fill);
  let grid,sensorRay,studioFloor;
  const feedback=kind==='field'?createFieldFeedback():null;if(feedback)scene.add(feedback.group);
  const penHistory=kind==='field'?createPenStrokeLayerV16():null;if(penHistory)scene.add(penHistory.group);
  function rebuildField(){
    if(fieldGroup){scene.remove(fieldGroup);disposeObject(fieldGroup);}
    fieldGroup=new THREE.Group();scene.add(fieldGroup);
    const {width,depth,circle,diameter}=fieldDimensions(state),step=clamp(number(state.field?.gridStep,state.field?.tileSize||.3),.05,1);
    if(!fieldHasBorders(state.field)){const surround=box(Math.max(20,width+4),.03,Math.max(20,depth+4),material('#e8ecf1',{roughness:.98}),0,-.028,0);surround.userData.cpuLayer=-24;fieldGroup.add(surround);}
    if(circle){
      const floor=cylinder(diameter/2,.008,material(state.field?.color||'#27313c',{roughness:.95}),0,-.004,0,128);floor.userData.cpuLayer=-20;fieldGroup.add(floor);
      if(state.field?.lineBoundary!==false){const bw=clamp(number(state.field?.boundaryWidth,.02),.005,.1),ring=new THREE.Mesh(new THREE.RingGeometry(Math.max(.01,diameter/2-bw/2),diameter/2+bw/2,128),new THREE.MeshStandardMaterial({color:state.field?.boundaryColor||'#ffffff',roughness:.98,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=.001;fieldGroup.add(ring);}
      if(fieldHasBorders(state.field)){const lip=new THREE.Mesh(new THREE.CylinderGeometry(diameter/2+.025,diameter/2+.025,.055,128,1,true),material('#69727d',{side:THREE.DoubleSide}));lip.position.y=.0275;fieldGroup.add(lip);const rim=new THREE.Mesh(new THREE.RingGeometry(diameter/2+.009,diameter/2+.034,128),material('#7b8da7',{roughness:.65,side:THREE.DoubleSide}));rim.rotation.x=-Math.PI/2;rim.position.y=.055;fieldGroup.add(rim);}
    }else{
      const foundation=box(width+.04,.025,depth+.04,material('#d4d8df'),0,-.022,0);foundation.userData.cpuLayer=-22;fieldGroup.add(foundation);
      const floor=box(width,.012,depth,material(state.field?.color||'#f4f3ee',{roughness:.95}),0,-.006,0);floor.userData.cpuLayer=-20;fieldGroup.add(floor);
      if(fieldHasBorders(state.field)){const lip=material('#69727d',{roughness:.7});for(const side of[-1,1]){fieldGroup.add(box(width+.08,.055,.035,lip,0,.02,side*(depth/2+.02)));fieldGroup.add(box(.035,.055,depth+.08,lip,side*(width/2+.02),.02,0));}}
    }
    grid=new THREE.Group();if(!circle){if(state.field?.gridAlignment==='edge')grid.add(rectangleGrid(width,depth,step,'#cbd0d7',.66,true));else{grid.add(rectangleGrid(width,depth,FIELD_TILE_SIZE));if(Math.abs(step-FIELD_TILE_SIZE)>.0001)grid.add(rectangleGrid(width,depth,step,'#d7dce3',.3));}}fieldGroup.add(grid);
    const marker=createFieldStartMarker(state,fieldStart(state));if(marker)fieldGroup.add(marker);
    const sensorGeo=new THREE.BufferGeometry();sensorGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(36),3));
    if(sensorRay){scene.remove(sensorRay);disposeObject(sensorRay);}
    sensorRay=new THREE.Mesh(sensorGeo,new THREE.MeshBasicMaterial({color:'#6489ee',transparent:true,opacity:.2,side:THREE.DoubleSide,depthWrite:false}));sensorRay.userData.cpuLayer=-8;scene.add(sensorRay);
  }
  if(kind==='field')rebuildField();
  else{
    // A neutral workspace keeps its intended light colour in both renderers.
    // A separate catcher retains WebGL contact shadows without grey lighting.
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(5,5),new THREE.MeshBasicMaterial({color:'#f0f3f7',toneMapped:false}));floor.rotation.x=-Math.PI/2;floor.userData.cpuLayer=-20;scene.add(floor);studioFloor=floor;
    const floorShadow=new THREE.Mesh(floor.geometry,new THREE.ShadowMaterial({color:'#718297',opacity:.14,depthWrite:false}));floorShadow.position.z=.0002;floorShadow.receiveShadow=true;floor.add(floorShadow);
    grid=new THREE.GridHelper(2.4,48,'#d9dee7','#e2e6ec');grid.position.y=.0004;grid.material.transparent=true;grid.material.opacity=mini?.35:.6;grid.userData.cpuLayer=-15;scene.add(grid);
    sun.position.set(.6,1.4,.7);
  }
  const selectionHelper = new THREE.Box3Helper(new THREE.Box3(), '#4361ee'); selectionHelper.material.transparent = true; selectionHelper.material.opacity = 0.9; selectionHelper.material.depthTest = false; selectionHelper.visible = false; selectionHelper.renderOrder = 30; scene.add(selectionHelper);
  const selectionHalo=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({length:64},(_,i)=>new THREE.Vector3(Math.cos(i/64*TAU),0,Math.sin(i/64*TAU)))),new THREE.LineBasicMaterial({color:'#4f68df',transparent:true,opacity:.9,depthWrite:false,toneMapped:false}));
  selectionHalo.userData.cpuLineWidth=1.7;selectionHalo.userData.cpuDepthBias=0;selectionHalo.userData.cpuDepthTolerance=.0000002;selectionHalo.visible=false;selectionHalo.renderOrder=20;selectionHalo.raycast=()=>{};scene.add(selectionHalo);
  let selectionContourKey='';
  const fieldGizmo=new THREE.Group();fieldGizmo.visible=false;fieldGizmo.name='field-transform-gizmo';scene.add(fieldGizmo);
  const gizmoHandles=[];
  const supportGeometryKey=()=>JSON.stringify((state.objects||[]).filter(isDecalSupportV23).map(o=>[o.id,o.type,o.x,o.y,o.z,o.width,o.depth,o.height,o.rotation,o.scale,o.quaternion]));
  if(kind==='field'&&!mini){
    for(const [key,axis,sign] of [['width','x',-1],['width','x',1],['depth','z',-1],['depth','z',1],['height','y',1]]){
      const mesh=new THREE.Mesh(new THREE.SphereGeometry(1,12,8),new THREE.MeshBasicMaterial({color:'#ffffff',depthTest:false,depthWrite:false,toneMapped:false}));
      mesh.userData.fieldHandle={mode:'resize',key,axis,sign};mesh.renderOrder=42;
      const rim=new THREE.Mesh(new THREE.SphereGeometry(1.20,12,8),new THREE.MeshBasicMaterial({color:'#4f68df',depthTest:false,depthWrite:false,side:THREE.BackSide,toneMapped:false}));rim.raycast=()=>{};rim.renderOrder=41;mesh.add(rim);fieldGizmo.add(mesh);gizmoHandles.push(mesh);
    }
    for(const signX of [-1,1])for(const signZ of [-1,1]){
      const mesh=new THREE.Mesh(new THREE.SphereGeometry(1,12,8),new THREE.MeshBasicMaterial({color:'#ffffff',depthTest:false,depthWrite:false,toneMapped:false}));
      mesh.userData.fieldHandle={mode:'image-resize',signX,signZ};mesh.renderOrder=42;
      const rim=new THREE.Mesh(new THREE.SphereGeometry(1.20,12,8),new THREE.MeshBasicMaterial({color:'#4f68df',depthTest:false,depthWrite:false,side:THREE.BackSide,toneMapped:false}));rim.raycast=()=>{};rim.renderOrder=41;mesh.add(rim);fieldGizmo.add(mesh);gizmoHandles.push(mesh);
    }
    for(const [axis,color] of [['x','#ce626a'],['y','#62a383'],['z','#668bd8']]){
      const mesh=new THREE.Mesh(new THREE.TorusGeometry(1,.025,6,64),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.8,depthTest:false,depthWrite:false,toneMapped:false}));
      mesh.userData.fieldHandle={mode:'rotate',axis};mesh.renderOrder=40;
      if(axis==='x')mesh.rotation.y=Math.PI/2;if(axis==='y')mesh.rotation.x=Math.PI/2;
      fieldGizmo.add(mesh);gizmoHandles.push(mesh);
    }
  }
  let focusAttached=false,focusTransition=false,focusTime=0,focusGoal=null;
  const localFootprints=new WeakMap();
  function solidBounds(root){
    const bounds=new THREE.Box3();root?.updateWorldMatrix(true,true);
    root?.traverse(node=>{if(!node.isMesh||node.name==='contact-shadow'||node.userData.noPick||node.material?.isShadowMaterial)return;let visible=true;for(let p=node;p;p=p.parent)if(!p.visible){visible=false;break;}if(!visible)return;if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();if(node.geometry.boundingBox)bounds.union(node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld));});
    return bounds;
  }
  function selectedRoot(){return state.selected?.kind==='object'?objectGroups.get(state.selected.id):state.selected?.kind==='robot'?robot?.group:state.selected?.kind==='line'?lineGroups.get(state.selected.id):state.selected?.kind==='image'?fieldImageSurface:null;}
  function currentPivot(){if(state.selected?.kind==='image'&&state.field.image)return fieldImageObjectV23(state.field.image,state.objects);const root=selectedRoot();return selectionPivot(state,state.selected,state.selected?.kind==='line'&&root?solidBounds(root):null);}
  function localBounds(root){
    const key=root===robot?.group?JSON.stringify([state.robot.placements,state.robot.explode,state.robot.customRevision]):'';const cached=localFootprints.get(root);if(cached?.key===key)return cached.bounds;
    root.updateWorldMatrix(true,true);const inverse=root.matrixWorld.clone().invert(),bounds=new THREE.Box3();root.traverse(node=>{if(!node.isMesh||node.userData.noPick||node.name==='contact-shadow')return;if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();if(node.geometry.boundingBox)bounds.union(node.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(node.matrixWorld)));});localFootprints.set(root,{key,bounds});return bounds;
  }
  function retargetFieldCamera(){
    if(kind!=='field')return;
    if(preset==='follow'||preset==='first-person')return;
    if(preset==='robot'&&!state.selected)return;
    // Begin an aim transition without changing the eye or target on pointerdown.
    const goal=currentPivot();focusGoal=new THREE.Vector3(goal.x,goal.y,goal.z);
    focusKey=state.selected?state.selected.kind+':'+state.selected.id:'';focusTransition=true;focusAttached=false;focusTime=performance.now();dirty=true;resumeFrame();
  }
  function advanceFocus(now){
    if(kind!=='field'||!focusTransition||panGesture)return;
    const key=state.selected?state.selected.kind+':'+state.selected.id:'';
    if(key!==focusKey){focusTransition=false;focusAttached=false;focusGoal=null;return;}
    const goal=currentPivot();
    // Follow the target's own movement while easing only the remaining aim
    // offset. Chasing a moving point with damping alone never settles: its
    // steady error is speed * time constant, so normal following never starts.
    if(focusGoal){
      const delta=new THREE.Vector3(goal.x,goal.y,goal.z).sub(focusGoal);
      camera.position.add(delta);controls.target.add(delta);
      focusGoal.set(goal.x,goal.y,goal.z);
    }
    const next=advanceFieldFocusV17(controls.target,goal,(now-focusTime)/1000);focusTime=now;
    controls.target.set(next.x,next.y,next.z);dirty=true;
    if(next.settled){focusTransition=false;focusGoal=null;focusAttached=!!state.selected;lastPivot=new THREE.Vector3(goal.x,goal.y,goal.z);}
  }
  function highlightRoot(root,selected){
    if(!root||root===fieldImageSurface||root.name==='field-image-surface')return;const touched=new Set();
    root.traverse(node=>{
      if(node.userData.featureEdges&&node.material){node.material.color.set(selected?'#3f5ed1':'#17212e');node.material.opacity=selected?.9:.68;}
      if(!node.isMesh||node.userData.noPick||node.name==='contact-shadow')return;
      for(const material of Array.isArray(node.material)?node.material:[node.material]){
        if(!material?.color||touched.has(material))continue;touched.add(material);
        material.userData.unselectedColorV17||=material.color.clone();material.color.copy(material.userData.unselectedColorV17);
        if(selected)material.color.lerp(new THREE.Color('#b5c7ff'),.14);
      }
    });
  }
  function updateFieldSelection(){
    if(kind!=='field')return;
    const root=selectedRoot(),key=state.selected?state.selected.kind+':'+state.selected.id:'';
    if(highlightedRoot!==root){highlightRoot(highlightedRoot,false);highlightRoot(root,true);highlightedRoot=root;}
    const pivot=currentPivot(),pv=new THREE.Vector3(pivot.x,pivot.y,pivot.z);
    if(key!==focusKey){focusKey=key;lastPivot=pv;focusAttached=false;focusTransition=false;focusGoal=null;}
    else if(lastPivot){if(focusAttached&&!pointer&&!panGesture){const delta=pv.clone().sub(lastPivot);camera.position.add(delta);controls.target.add(delta);}lastPivot.copy(pv);}
    selectionHelper.visible=false;selectionHalo.visible=!!root;
    if(root&&state.selected?.kind==='image'){
      const image=state.field.image,sample=image.projection==='surface'?decalSurfaceSamplerV23(state.objects,image):()=>0,points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([sx,sz])=>{const p=imageCornerV23(image,sx,sz);return new THREE.Vector3(p.x-image.x,(sample(p.x,p.z)??0)+.0004,p.z-image.z);});
      selectionHalo.geometry.dispose();selectionHalo.geometry=new THREE.BufferGeometry().setFromPoints(points);selectionHalo.geometry.computeBoundingBox();selectionHalo.position.set(image.x,0,image.z);selectionHalo.rotation.set(0,0,0);selectionHalo.scale.set(1,1,1);selectionContourKey='image';
    }else if(root&&(state.selected?.kind==='line'||state.selected?.kind==='object'&&state.objects.find(o=>o.id===state.selected.id)?.type?.startsWith('track-'))){
      const isLine=state.selected.kind==='line',definition=(isLine?state.lines:state.objects).find(item=>item.id===state.selected.id),contourKey=JSON.stringify([state.selected.kind,definition,isLine?linesKey:supportGeometryKey()]);
      if(contourKey!==selectionContourKey){const points=isLine?lineSelectionOutlineV24(definition,state.objects):trackPlacementOutlineV24(definition,state.objects);selectionHalo.geometry.dispose();selectionHalo.geometry=new THREE.BufferGeometry().setFromPoints(points.map(p=>new THREE.Vector3(...p)));selectionHalo.geometry.computeBoundingBox();selectionContourKey=contourKey;}
      selectionHalo.position.set(0,0,0);selectionHalo.rotation.set(0,0,0);selectionHalo.scale.set(1,1,1);
    }else if(root){
      const def=state.selected?.kind==='object'?state.objects.find(o=>o.id===state.selected.id)||{}:{},bounds=localBounds(root),footprint=selectionFootprintV17(def,bounds);
      const center=root.localToWorld(new THREE.Vector3(footprint.x,0,footprint.z));
      const yaw=state.selected?.kind==='robot'?number(state.sim.yaw):number(def.rotation);
      const contourKey=state.selected?.kind==='object'?JSON.stringify([def.type,def.width,def.depth,def.height,def.radius,def.scale,def.rotation,def.quaternion,def.zoneType]):'ellipse';
      if(contourKey!==selectionContourKey){
        const points=state.selected?.kind==='object'?fieldSelectionContourV19(def):Array.from({length:64},(_,i)=>[Math.cos(i/64*TAU),Math.sin(i/64*TAU)]);
        selectionHalo.geometry.dispose();selectionHalo.geometry=new THREE.BufferGeometry().setFromPoints(points.map(p=>new THREE.Vector3(p[0],0,p[1])));selectionHalo.geometry.computeBoundingBox();selectionContourKey=contourKey;
      }
      if(state.selected?.kind==='object'){
        selectionHalo.position.set(number(def.x),Math.max(.0004,number(def.y)+fieldObjectDimensions(def).height/2-getFieldObjectExtents(def).y+.0004),number(def.z));
        selectionHalo.rotation.y=def.type==='zone'||['ball','can','cup'].includes(def.type)?yaw:0;selectionHalo.scale.set(1,1,1);
      }else{selectionHalo.position.set(center.x,Math.max(.0004,number(root.position.y)+.0004),center.z);selectionHalo.rotation.y=yaw;selectionHalo.scale.set(footprint.rx,1,footprint.rz);}
    }
    const isImage=state.selected?.kind==='image',object=isImage?fieldImageObjectV23(state.field.image,state.objects):state.selected?.kind==='object'?state.objects.find(o=>o.id===state.selected.id):null;
    fieldGizmo.visible=!!object&&!object.editLocked&&!mini&&['select','move','rotate'].includes(tool)&&!state.sim.running;
    if(!fieldGizmo.visible)return;
    if(isImage){
      const image=state.field.image,center=new THREE.Vector3(object.x,object.y+.0005,object.z),distance=camera.position.distanceTo(center),radius=clamp(10*Math.tan(camera.fov*Math.PI/360)*distance/Math.max(100,canvas.clientHeight),.0025,.018),sample=image.projection==='surface'?decalSurfaceSamplerV23(state.objects,image):()=>0;
      for(const handle of gizmoHandles){const data=handle.userData.fieldHandle;handle.visible=data.mode==='image-resize'?tool!=='rotate':data.mode==='rotate'&&data.axis==='y'&&tool==='rotate';if(!handle.visible)continue;
        if(data.mode==='image-resize'){const p=imageCornerV23(image,data.signX,data.signZ);handle.position.set(p.x,(sample(p.x,p.z)??object.y)+.0005,p.z);handle.scale.setScalar(radius);}
        else{handle.position.copy(center);handle.scale.setScalar(Math.max(image.width,image.depth)*.6+radius);}
      }
      return;
    }
    const ext=getFieldObjectExtents(object),center=new THREE.Vector3(number(object.x),Array.isArray(object.physicsPosition)?number(object.physicsPosition[1]):number(object.y)+number(object.height,number(object.radius)*2)/2,number(object.z));
    const q=Array.isArray(object.quaternion)?new THREE.Quaternion().fromArray(object.quaternion):new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),number(object.rotation));
    const axes={x:new THREE.Vector3(1,0,0).applyQuaternion(q),y:new THREE.Vector3(0,1,0).applyQuaternion(q),z:new THREE.Vector3(0,0,1).applyQuaternion(q)};
    const d=fieldObjectDimensions({...object,scale:1}),distance=camera.position.distanceTo(center),pixel=2*Math.tan(camera.fov*Math.PI/360)*distance/Math.max(100,canvas.clientHeight),radius=clamp(pixel*5,.0025,.018),ringRadius=Math.max(ext.x,ext.y,ext.z,.025)*1.33+radius;
    for(const handle of gizmoHandles){const data=handle.userData.fieldHandle;handle.visible=data.mode==='image-resize'?false:data.mode==='rotate'?tool==='rotate'&&(!['zone'].includes(object.type)&&!object.type.startsWith('track-')||data.axis==='y'):tool!=='rotate'&&canResizeFieldObject(object)&&editableFieldDimensions(object).includes(data.key);if(!handle.visible)continue;
      if(data.mode==='resize'){handle.position.copy(center).addScaledVector(axes[data.axis],data.sign*(d[data.key]/2+radius*1.7));handle.scale.setScalar(radius);handle.userData.worldAxis=axes[data.axis].clone();}
      else{handle.position.copy(center);handle.scale.setScalar(ringRadius);}
    }
  }
  const raycaster = new THREE.Raycaster(), mouse = new THREE.Vector2(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), groundPoint = new THREE.Vector3();
  const partMoveGizmo = new THREE.Group(); partMoveGizmo.visible = false; partMoveGizmo.renderOrder = 35; scene.add(partMoveGizmo);
  if (kind === 'robot' && !mini) {
    for (const [direction, color] of [[new THREE.Vector3(1,0,0),'#cd4545'],[new THREE.Vector3(0,0,1),'#2b68c9']]) {
      const arrow = new THREE.ArrowHelper(direction, new THREE.Vector3(), .035, color, .007, .004);
      arrow.traverse(object=>{if(object.material){object.material.depthTest=false;object.material.depthWrite=false;}object.raycast=()=>{};object.renderOrder=35;});
      partMoveGizmo.add(arrow);
    }
  }

  function updateFieldImage(){
    const image=state.field?.image,pixels=fieldImagePixels(image),status=fieldImageStatus(image).status;
    // Data URL is immutable and cached by the image module. Geometry keys only
    // contain its short decoded identity and the physical placement numbers.
    const key=pixels?JSON.stringify([pixels.key,state.field.width,state.field.depth,state.field.shape,state.field.diameter,image.width,image.depth,image.x,image.z,image.rotation,image.projection,image.projection==='surface'?supportGeometryKey():null]):'';
    if(key!==fieldImageGeometryKey){
      // Transform drags replace only a few clipped triangles. Reuse the GPU
      // texture while its decoded bytes are the same, including over relief.
      const previousTexture=key&&fieldImageSurface?.material.map?.image.data===pixels?.data?fieldImageSurface.material.map:null;
      if(previousTexture)fieldImageSurface.material.map=null;
      if(fieldImageSurface){scene.remove(fieldImageSurface);disposeObject(fieldImageSurface);fieldImageSurface=null;}
      fieldImageGeometryKey=key;if(key){fieldImageSurface=createFieldImageSurface(state.field,state.objects,previousTexture);if(fieldImageSurface)scene.add(fieldImageSurface);else previousTexture?.dispose();}
    }
    if(fieldImageSurface){fieldImageSurface.material.opacity=image.opacity;fieldImageSurface.visible=image.opacity>0;}
    if(image&&(status==='idle'||status==='loading')&&pendingFieldImage!==image.dataUrl){
      pendingFieldImage=image.dataUrl;const requested=image.dataUrl;
      const finished=()=>{if(pendingFieldImage===requested)pendingFieldImage=null;if(disposed)return;needsStateUpdate=true;dirty=true;resumeFrame();};
      ensureFieldImage(image).then(finished,finished);
    }
  }

  function updateStructures() {
    const cfgKey=JSON.stringify([state.robot.parts,state.robot.sensorLayoutV27,state.robot.wheelRadius,state.robot.wheelStyle,state.robot.sensor,state.robot.topPlate,state.robot.color,state.robot.bodyWidth,state.robot.bodyDepth,state.robot.specs,state.robot.lineSensorCount,state.robot.lineSensorLayout,state.robot.roundLineLayout,state.robot.roundRangeMount,state.robot.rangeMount,state.robot.servoLevel,state.robot.builderMode,state.robot.customRevision,state.robot.customBaseId,state.robot.manipulator?.kind,state.robot.manipulator?.profile,state.robot.manipulator?.tool]);
    if (cfgKey !== robotKey) {
      if (robot) { scene.remove(robot.group); disposeObject(robot.group); }
      robot = createRobot(state.robot, kind === 'field');
      lastRobotPoseKey='';
      if ((kind === 'field' || mini) && !state.robot.manipulator) optimizeRobotViewV15(robot, { mini });
      addModelEdges(robot.group,{opacity:kind==='robot'?.74:.58});scene.add(robot.group); robotKey = cfgKey;
    }
    if (kind === 'field') {
      const nextFieldKey=JSON.stringify([state.field?.width,state.field?.depth,state.field?.shape,state.field?.diameter,state.field?.gridStep,state.field?.gridAlignment,state.field?.tileSize,state.field?.border,state.field?.borders,state.field?.start,state.field?.color,state.field?.boundaryWidth,state.field?.boundaryColor,state.field?.lineBoundary,(state.objects||[]).some(object=>object.type==='zone'&&object.zoneType==='start')]);
      if(nextFieldKey!==fieldKey){rebuildField();fieldKey=nextFieldKey;}
      updateFieldImage();
      const nextSizeKey=JSON.stringify(fieldDimensions(state));if(fieldSizeKey&&fieldSizeKey!==nextSizeKey)requestAnimationFrame(()=>{if(!disposed&&['top','perspective'].includes(preset))setCamera(preset,true);});fieldSizeKey=nextSizeKey;
      const nextLinesKey=JSON.stringify([state.lines||[],(state.objects||[]).filter(isFieldSupportV19).map(o=>[o.id,o.type,o.x,o.z,o.y,o.rotation,o.width,o.depth,o.height,o.scale,o.physicsPosition,o.quaternion])]);
      if(nextLinesKey!==linesKey){for(const line of lineGroups.values()){scene.remove(line);disposeObject(line);}lineGroups=new Map();for(const def of state.lines||[]){const mesh=buildFieldAnnotation(def,state);lineGroups.set(def.id,mesh);scene.add(mesh);}linesKey=nextLinesKey;}
      const supportKey=supportGeometryKey();
      const modelKey=o=>JSON.stringify([o.type==='zone'||o.type.startsWith('track-')?[o.x,o.y,o.z,o.rotation,o.scale,supportKey,o.type==='zone'?linesKey:null]:null,o.type,o.width,o.height,o.depth,o.radius,o.color,o.material,o.lineWidth,o.lineColor,o.locked,o.inverted,o.variantId,o.zoneType,o.sequence,o.direction,o.bookTitle,o.surfacePattern,o.suctionSurface,o.inkEnabled]);
      const nextKey=JSON.stringify((state.objects||[]).map(o=>[o.id,modelKey(o)]));
      if (nextKey !== objectsKey) {
        const ids=new Set((state.objects||[]).map(o=>o.id));
        for(const [id,group] of objectGroups)if(!ids.has(id)){scene.remove(group);disposeObject(group);objectGroups.delete(id);objectModelKeys.delete(id);}
        for(const def of state.objects||[]){const key=modelKey(def);if(objectModelKeys.get(def.id)===key)continue;const previous=objectGroups.get(def.id);if(previous){scene.remove(previous);disposeObject(previous);}const group=buildFieldObject(def,state);objectGroups.set(def.id,group);objectModelKeys.set(def.id,key);scene.add(group);}
        objectsKey=nextKey;
      }
    }
    grid.visible=state.view?.grid!==false&&state.field?.gridVisible!==false;
  }

  function updatePoses(now=performance.now()) {
    if (!robot) return;
    // Orbiting a stationary robot changes only the camera. Do not recompute
    // measured mounts, centre of mass and part placements on every orbit frame.
    const robotPoseKey=JSON.stringify([state.robot.placements,state.robot.explode,state.robot.powerSwitchOn,state.robot.accessoryPowerOn,state.robot.customRevision,state.robot.servoAngle,state.robot.manipulator,state.sim?.wheelAngleL,state.sim?.wheelAngleR,state.sim?.servoAngle,state.selected?.kind,state.selected?.id,state.view?.centerMass]);
    if(robotPoseKey!==lastRobotPoseKey){robot.update(state, kind === 'robot');poseUpdateCount++;lastRobotPoseKey=robotPoseKey;}
    if (kind === 'robot') {
      const part = state.selected?.kind === 'part' ? robot.parts.get(state.selected.id) : null;
      partMoveGizmo.visible = !mini && tool === 'move-part' && !!part?.userData.placement?.movable && number(state.robot.explode) < .01;
      if (partMoveGizmo.visible) {
        const bounds = new THREE.Box3().setFromObject(part);
        partMoveGizmo.position.set(part.position.x, bounds.max.y + .004, part.position.z);
      }
      if(studioFloor)studioFloor.visible=camera.position.y>.002;
      grid.visible=state.view?.grid!==false&&camera.position.y>.002;
    }
    if (kind === 'field') {
      robot.group.position.set(number(state.sim.x, -1.45), number(state.sim.y), number(state.sim.z, 1.3));
      robot.group.rotation.set(number(state.sim.pitch), number(state.sim.yaw), number(state.sim.roll), 'YXZ');
      for (const def of state.objects || []) { const g = objectGroups.get(def.id); if (g) {poseObject(g,def,state);if(def.type==='zone')updateFieldZonePresentationV17(g,def,state,linesKey);} }
      if(preset==='follow'){
        const yaw=number(state.sim.yaw),origin=robot.group.position;
        if(chaseFrame){
          for(const point of [camera.position,controls.target]){
            point.sub(chaseFrame.origin).applyAxisAngle(verticalAxis,yaw-chaseFrame.yaw).add(origin);
          }
          controls.update();
        }
        chaseFrame={origin:origin.clone(),yaw};
      }else if(preset==='first-person'){
        const pose=robotFieldCameraPoseV26(state,preset);
        controls.target.fromArray(pose.target);camera.position.fromArray(pose.position);controls.update();
      }
      if (sensorRay) {
        sensorRay.visible = state.robot.sensor !== false && state.sim.sensorConnected !== false && state.view?.rays === true;
        if(sensorRay.visible){
        const sim=state.sim,yaw=number(sim.yaw),nose=number(state.robot.bodyDepth,.22)*.45+.012,measuredRay=sim.sensorRay;
        const origin=measuredRay?.origin||[number(sim.x)-Math.sin(yaw)*nose,Math.max(0,number(sim.y))+number(state.robot.wheelRadius,.034)+(state.robot.topPlate?.052:.018),number(sim.z)-Math.cos(yaw)*nose];
        const pitch=number(sim.pitch),direction=measuredRay?.direction||[-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)];
        const len = clamp(number(measuredRay?.length,number(sim.distance,0.65)),0.035,0.9),halfH=Math.tan(number(measuredRay?.horizontalFov,15)*Math.PI/360),halfV=Math.tan(number(measuredRay?.verticalFov,15)*Math.PI/360);
        const arr = sensorRay.geometry.attributes.position.array;
        const right=measuredRay?.right||[Math.cos(yaw),0,-Math.sin(yaw)],up=measuredRay?.up||[0,1,0];
        const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([h,v])=>origin.map((value,i)=>value+len*(direction[i]+right[i]*halfH*h/Math.SQRT2+up[i]*halfV*v/Math.SQRT2)));
        arr.set(corners.flatMap((point,i)=>[...origin,...point,...corners[(i+1)%4]]));
        sensorRay.geometry.attributes.position.needsUpdate = true; sensorRay.geometry.computeBoundingSphere();
        sensorRay.material.color.set(number(sim.distance) < 0.22 ? '#f0a461' : '#6489ee');
        }
      }
      feedback.update(state,now);penHistory.update(state.sim);
    }
    updateFieldSelection();
  }

  function fitBounds(bounds, direction, margin = 1.2) {
    if(bounds.isEmpty())bounds.set(new THREE.Vector3(-.12,0,-.14),new THREE.Vector3(.12,.12,.14));
    const center = bounds.getCenter(new THREE.Vector3()), view = direction.clone().normalize();
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), view).normalize();
    const up = new THREE.Vector3().crossVectors(view, right).normalize();
    const tanY = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanX = tanY * Math.max(0.1, camera.aspect);
    let distance = controls.minDistance;
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
      const point = new THREE.Vector3(x, y, z).sub(center), depth = point.dot(view);
      distance = Math.max(distance, depth + Math.abs(point.dot(right)) / tanX * margin, depth + Math.abs(point.dot(up)) / tanY * margin);
    }
    controls.maxDistance = Math.max(kind === 'robot' ? 1.6 : 13, distance * 1.2);
    controls.target.copy(center); camera.position.copy(center).addScaledVector(view, distance);
  }

  function setCamera(name = 'perspective', fitAll = false) {
    if(needsStateUpdate){updateStructures();updatePoses();needsStateUpdate=false;}
    dirty=true;preset=name;chaseFrame=null;focusTransition=false;focusAttached=false;
    // Consume any pending orbit damping before placing the new camera. Otherwise
    // a preset can inherit the last drag's azimuth and drift into a diagonal view.
    const damping = controls.enableDamping; controls.enableDamping = false; controls.update();
    camera.up.set(0, 1, 0); controls.minPolarAngle = name === 'top' ? 0 : 0.02;
    const rect = container.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) { camera.aspect = rect.width / rect.height; camera.updateProjectionMatrix(); }
    if (kind === 'robot') {
      updatePoses(); robot.group.updateMatrixWorld(true);
      const bounds = measureAssemblyBounds(robot);
      const direction = name === 'top' ? new THREE.Vector3(0, 1, 0.000001) : name === 'bottom' ? new THREE.Vector3(0,-1,.000001) : name === 'front' ? new THREE.Vector3(0, 0.12, -1) : new THREE.Vector3(0.8, 0.62, -1);
      fitBounds(bounds, direction, mini ? 1.16 : 1.25);
    } else if (['follow','robot','first-person'].includes(name)) {
      if(name==='follow')chaseFrame={origin:robot.group.position.clone(),yaw:number(state.sim.yaw)};
      const pose=robotFieldCameraPoseV26(state,name);
      controls.target.fromArray(pose.target);camera.position.fromArray(pose.position);
    } else if (name === 'top' || name === 'perspective' || fitAll) {
      // x=0, z>0 gives screen-right +X and screen-up -Z, with no 45-degree azimuth.
      const direction = name === 'top' ? new THREE.Vector3(0, 1, 0.000001) : new THREE.Vector3(3.5, 3.6, 4.8);
      const overview=fieldOverviewBoundsV24(state.field,state.objects),bounds=new THREE.Box3(new THREE.Vector3(...overview.min),new THREE.Vector3(...overview.max));
      fitBounds(bounds,direction,1.15);
    } else {
      controls.target.set(0, 0, 0);
      if (name === 'front') camera.position.set(0, 1.7, 6.3);
      else{const {width,depth}=fieldDimensions(state),scale=Math.max(width,depth)/5;camera.position.set(3.5*scale,3.6*scale,4.8*scale);}
    }
    controls.update(); controls.enableDamping = damping;
  }

  let previousSize=null;
  function resize() {
    if (disposed) return;
    // setSize clears both WebGL and 2D canvases. Defer that destructive resize
    // until the very frame that will paint the new image, including a frame
    // restored from a zero-sized or hidden observer pane.
    needsResize=true;dirty=true;resumeFrame();
  }
  function applyViewport() {
    const rect=container.getBoundingClientRect();
    if(!active||rect.width<2||rect.height<2)return false;
    const width=rect.width,height=rect.height;
    const ratioLimit=kind==='field'||!mini?1.5:1;
    const ratio=Math.min(window.devicePixelRatio||1,ratioLimit,renderer.isSoftwareRenderer?Infinity:Math.sqrt((kind==='field'||!mini?2200000:240000)/(width*height)));
    const pixelRatio=renderer.isSoftwareRenderer?ratio:Math.max(.4,ratio);
    const changed=!previousSize||Math.abs(width-previousSize.width)>.1||Math.abs(height-previousSize.height)>.1||previousSize.pixelRatio!==pixelRatio;
    needsResize=false;
    if(!changed)return false;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();dirty=true;
    if(!previousSize)setCamera(preset,true);
    else if(kind==='robot'&&robot&&!pointer){
      fitBounds(measureAssemblyBounds(robot),camera.position.clone().sub(controls.target),mini?1.16:1.25);controls.update();
    }
    // Field resizing keeps the selected pivot and zoom, while the dedicated
    // Fit action remains the way to frame the entire course.
    previousSize={width,height,pixelRatio};return true;
  }

  function setRay(event){
    const rect=canvas.getBoundingClientRect();mouse.set((event.clientX-rect.left)/Math.max(1,rect.width)*2-1,-(event.clientY-rect.top)/Math.max(1,rect.height)*2+1);raycaster.setFromCamera(mouse,camera);
  }
  function groundAt(event, constrain=true){
    setRay(event);if(!raycaster.ray.intersectPlane(floorPlane,groundPoint))return null;
    const p=groundPoint.clone();if(constrain){const {width,depth}=fieldDimensions(state);p.x=clamp(p.x,-width/2,width/2);p.z=clamp(p.z,-depth/2,depth/2);}return p;
  }
  function drawingAt(event,binding=null){
    const ground=groundAt(event);if(!ground)return null;
    if(binding?.kind==='ground')return {point:ground,surface:binding};
    scene.updateMatrixWorld(true);setRay(event);
    const groups=binding?.kind==='object'?[objectGroups.get(binding.objectId)].filter(Boolean):[...objectGroups.values()];
    const hit=raycaster.intersectObjects(groups,true).find(item=>{
      const id=item.object.userData.selection?.id,definition=state.objects.find(o=>o.id===id);
      if(!definition||!isFieldSupportV19(definition)||item.object.userData.noPick||item.object.name==='contact-shadow')return false;
      for(let node=item.object;node;node=node.parent)if(!node.visible)return false;
      return item.face&&item.face.normal.clone().transformDirection(item.object.matrixWorld).y>.25;
    });
    if(hit){const definition=state.objects.find(o=>o.id===hit.object.userData.selection?.id);return {point:hit.point.clone(),surface:binding||objectInkSurfaceV19(definition)};}
    return binding?.kind==='object'?null:{point:ground,surface:{kind:'ground'}};
  }
  function fieldPoint(clientX,clientY,object=null){
    if(!pointerInsideCanvas(clientX,clientY,canvas.getBoundingClientRect()))return null;
    const event={clientX,clientY};let point=groundAt(event);if(!point)return null;
    scene.updateMatrixWorld(true);setRay(event);
    const support=raycaster.intersectObjects([...objectGroups.values()],true).find(hit=>{
      const definition=state.objects.find(o=>o.id===hit.object.userData.selection?.id);if(!definition||definition.type==='zone'||definition.type.startsWith('track-')||hit.object.userData.noPick)return false;
      return hit.face&&hit.face.normal.clone().transformDirection(hit.object.matrixWorld).y>.35;
    });
    if(support)point=support.point;
    const p=snapped(point,object,event),ext=object?getFieldObjectExtents(object):null,bottom=propSupportHeight(state,p.x,p.z);
    return{...p,y:bottom+(ext?ext.y-ext.halfHeight:0)};
  }
  function setCatalogPreview(spec,clientX,clientY){
    if(kind!=='field')return null;
    if(!spec){for(const item of [catalogGhost,catalogGuide])if(item){scene.remove(item);disposeObject(item);}catalogGhost=catalogGuide=null;catalogGhostKey='';dirty=true;resumeFrame();return null;}
    const point=fieldPoint(clientX,clientY,spec);if(!point){if(catalogGhost)catalogGhost.visible=false;if(catalogGuide)catalogGuide.visible=false;dirty=true;resumeFrame();return null;}
    const track=spec.type?.startsWith('track-'),definition={...spec,...point,id:'__catalog-preview'};
    const key=JSON.stringify([spec.type,spec.variantId,spec.width,spec.height,spec.depth,spec.radius,spec.color,spec.material,spec.inverted,spec.quaternion,track?[point,supportGeometryKey()]:null]);
    if(!catalogGhost||key!==catalogGhostKey){if(catalogGhost){scene.remove(catalogGhost);disposeObject(catalogGhost);}catalogGhost=buildFieldObject(definition,track?state:null);catalogGhost.name='catalog-placement-preview';catalogGhost.traverse(node=>{node.raycast=()=>{};node.castShadow=false;if(node.name==='contact-shadow')node.visible=false;if(node.material&&node.name!=='track-edit-footprint'){for(const mat of Array.isArray(node.material)?node.material:[node.material]){mat.transparent=true;mat.opacity=node.userData.featureEdges?.86:.62;mat.depthWrite=false;}}});scene.add(catalogGhost);catalogGhostKey=key;}
    if(track){
      if(!catalogGuide){catalogGuide=new THREE.LineLoop(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:'#4263df',transparent:true,opacity:.95,depthTest:false,depthWrite:false,toneMapped:false}));catalogGuide.name='track-placement-square';catalogGuide.renderOrder=39;catalogGuide.userData.cpuLineWidth=2;catalogGuide.raycast=()=>{};scene.add(catalogGuide);}
      catalogGuide.geometry.dispose();catalogGuide.geometry=new THREE.BufferGeometry().setFromPoints(trackPlacementOutlineV24(definition,state.objects).map(p=>new THREE.Vector3(...p)));catalogGuide.geometry.computeBoundingBox();catalogGuide.visible=true;
    }else if(catalogGuide)catalogGuide.visible=false;
    if(Array.isArray(definition.quaternion))definition.physicsPosition=[point.x,point.y+fieldObjectDimensions(definition).height/2,point.z];else delete definition.physicsPosition;
    poseObject(catalogGhost,definition,state);catalogGhost.visible=true;dirty=true;resumeFrame();return point;
  }
  function scaleBar(maxPixels=100){
    const rect=canvas.getBoundingClientRect();if(rect.width<2||rect.height<2)return{pixels:0,meters:0};
    const left=rect.left+rect.width*.5,top=rect.top+rect.height*.78;
    const a=groundAt({clientX:left,clientY:top},false),b=groundAt({clientX:left+clamp(maxPixels,30,rect.width*.45),clientY:top},false);if(!a||!b)return{pixels:0,meters:0};
    const distance=a.distanceTo(b),power=Math.pow(10,Math.floor(Math.log10(Math.max(distance,1e-8))));
    const meters=[1,2,5,10].map(v=>v*power).filter(v=>v<=distance).pop()||power;
    return{pixels:meters/distance*clamp(maxPixels,30,rect.width*.45),meters};
  }
  function partPlaneAt(event, plane) {
    setRay(event); const hit = new THREE.Vector3();
    if(kind==='field'){const p=pointerPlanePoint(raycaster.ray.origin,raycaster.ray.direction,-plane.constant);return p?hit.set(p.x,p.y,p.z):null;}
    return raycaster.ray.intersectPlane(plane,hit) ? hit : null;
  }
  function partMove(phase,event,position) {
    const metadata=pointer.placement;
    const payload={phase,slot:pointer.selection.id,x:position?.x??pointer.x,z:position?.z??pointer.z,rotation:number(metadata.rotation),deck:metadata.deck||'base',altKey:!!event.altKey};
    if(options.onPartMove)options.onPartMove(payload);
    else if(phase==='change'){
      state.robot.placements||={};
      state.robot.placements[payload.slot]={...(state.robot.placements[payload.slot]||{}),x:payload.x,z:payload.z,rotation:payload.rotation,deck:payload.deck};
    }
    return payload;
  }
  function cast(event){
    scene.updateMatrixWorld(true);setRay(event);
    const imageHit=kind==='field'&&fieldImageSurface?.visible?raycaster.intersectObject(fieldImageSurface,false)[0]:null;
    for(const hit of raycaster.intersectObjects(kind==='robot'?[robot.group]:[...objectGroups.values(),robot.group,...lineGroups.values()],true)){
      let selection=null,visible=true;
      for(let object=hit.object;object;object=object.parent){
        if(!object.visible){visible=false;break;}
        selection||=object.userData.selection;
      }
      if(visible&&selection&&hit.object.name!=='contact-shadow'&&!hit.object.userData.noPick){
        const support=selection.kind==='object'?state.objects.find(object=>object.id===selection.id):null;
        if(imageHit&&state.selected?.kind==='image'&&imageHit.distance<=hit.distance+.001&&isDecalSupportV23(support))return {...imageHit,selection:FIELD_IMAGE_SELECTION_V23};
        return {...hit,selection:kind==='field'&&selection.kind==='part'?{kind:'robot',id:'robot'}:selection};
      }
    }
    return imageHit?{...imageHit,selection:FIELD_IMAGE_SELECTION_V23}:null;
  }
  function gridOffsets(object=null){
    const step=clamp(number(state.field?.gridStep,FIELD_TILE_SIZE),.05,1),walls=fieldWallGridOffsets(object||{},step);
    if(state.field?.gridAlignment!=='edge')return walls;
    const {width,depth}=fieldDimensions(state),dx=-width/2+step/2,dz=-depth/2+step/2;
    return (walls||[[0,0,'cell-centre'],[step/2,step/2,'grid-intersection']]).map(([x,z,target])=>[x+dx,z+dz,target]);
  }
  function snapped(point,object=null,event={}){
    const {width,depth}=fieldDimensions(state),ext=object?getFieldObjectExtents(object):null,marginX=Math.min(width/2,ext?ext.x:.12),marginZ=Math.min(depth/2,ext?ext.z:.12);
    const edgeTargets=object?fieldObjectEdgeTargets(object,state.objects||[]):[];
    const p=softSnapFieldPoint(point,{gridStep:number(state.field?.gridStep,FIELD_TILE_SIZE),distance:number(state.field?.snapDistance,.015),enabled:state.field?.snapEnabled!==false,altKey:!!event.altKey,edgeTargets,gridOffsets:gridOffsets(object)});
    return{x:clamp(p.x,-width/2+marginX,width/2-marginX),z:clamp(p.z,-depth/2+marginZ,depth/2-marginZ)};
  }

  function beginEdit(){if(pointer&&!pointer.edited){pointer.edited=true;options.onEditStart?.({kind:pointer.mode||pointer.selection?.kind,id:pointer.selection?.id});}}
  function setDraft(points,color=state.field?.lineColor||'#29343d',width=number(state.field?.lineWidth,.02)){
    dirty=true;
    if(draftMesh){scene.remove(draftMesh);disposeObject(draftMesh);draftMesh=null;}
    if(points.length>1){draftMesh=lineRibbon({points,width,color,surface:pointer?.surface},.00008,state);draftMesh.userData.cpuLayer=-7;scene.add(draftMesh);}
  }
  function removeDraft(){dirty=true;if(draftMesh){scene.remove(draftMesh);disposeObject(draftMesh);draftMesh=null;}}
  function eraseAt(event){
    const pick=drawingAt(event);if(!pick)return;const p=pick.point;
    let nearest=null,best=Infinity;
    for(const line of state.lines||[]){
      if(pointer?.erased?.has(line.id))continue;
      const sample=createInkSurfaceSamplerV19(state.objects,line);if(sample(p.x,p.z)===null||Math.abs(sample(p.x,p.z)-p.y)>.005)continue;
      const pts=inkWorldPointsV19(line,state.objects);
      for(let i=1;i<pts.length;i++){
        const a=pts[i-1],b=pts[i],dx=b[0]-a[0],dz=b[1]-a[1],den=dx*dx+dz*dz,t=den?clamp(((p.x-a[0])*dx+(p.z-a[1])*dz)/den,0,1):0;
        const dist=Math.hypot(p.x-a[0]-dx*t,p.z-a[1]-dz*t);
        if(dist<number(line.width,.02)/2+.045&&dist<best){best=dist;nearest=line;}
      }
    }
    if(nearest){beginEdit();pointer?.erased?.add(nearest.id);options.onLineDelete?.(nearest.id);}
  }
  function capture(event){
    canvas.setPointerCapture(event.pointerId);
    if(event.pointerType==='touch'){
      // OrbitControls keeps both touch IDs so a second finger can change from
      // moving a part to pinch/pan without a synthetic pointer event.
      controls.enableRotate=false;controls.enablePan=false;
    }else{controls.enabled=false;event.stopPropagation();}
  }
  function castGizmo(event){
    if(kind!=='field'||!fieldGizmo.visible)return null;
    scene.updateMatrixWorld(true);setRay(event);
    const hit=raycaster.intersectObjects(gizmoHandles.filter(h=>h.visible),false)[0];if(hit)return hit;
    const rect=canvas.getBoundingClientRect(),reach=event.pointerType==='touch'?18:10;let closest=null,best=reach;
    for(const handle of gizmoHandles){if(!handle.visible||!['resize','image-resize'].includes(handle.userData.fieldHandle.mode))continue;const world=handle.getWorldPosition(new THREE.Vector3()),screen=world.clone().project(camera),dx=event.clientX-(rect.left+(screen.x+1)*rect.width/2),dy=event.clientY-(rect.top+(1-screen.y)*rect.height/2),distance=Math.hypot(dx,dy);if(screen.z>=-1&&screen.z<=1&&distance<best){closest={object:handle,point:world};best=distance;}}
    return closest;
  }
  function objectQuaternion(object){return Array.isArray(object.quaternion)?new THREE.Quaternion().fromArray(object.quaternion):new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),number(object.rotation));}
  function beginHandle(event,hit){
    if(state.selected?.kind==='image'&&state.field.image){
      const data=hit.object.userData.fieldHandle,center=currentPivot(),pivot=new THREE.Vector3(center.x,center.y,center.z),axis=new THREE.Vector3(0,1,0),plane=new THREE.Plane().setFromNormalAndCoplanarPoint(axis,data.mode==='image-resize'?hit.object.getWorldPosition(new THREE.Vector3()):pivot);setRay(event);const point=raycaster.ray.intersectPlane(plane,new THREE.Vector3());if(!point)return false;
      pointer={id:event.pointerId,startX:event.clientX,startY:event.clientY,selection:FIELD_IMAGE_SELECTION_V23,moved:false,blocked:true,image:true,initialImage:state.field.image,gizmo:{...data,axisVector:axis,center:pivot,plane,startPoint:point.clone()}};
      capture(event);return true;
    }
    const object=state.objects.find(o=>o.id===state.selected?.id);if(!object||object.editLocked)return false;
    const handle=hit.object,data=handle.userData.fieldHandle,center=currentPivot(),axis=data.mode==='resize'?handle.userData.worldAxis.clone():new THREE.Vector3(data.axis==='x'?1:0,data.axis==='y'?1:0,data.axis==='z'?1:0);
    const pivot=new THREE.Vector3(center.x,center.y,center.z);setRay(event);
    const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(axis,pivot),point=raycaster.ray.intersectPlane(plane,new THREE.Vector3());
    if(data.mode==='rotate'&&!point)return false;
    pointer={id:event.pointerId,startX:event.clientX,startY:event.clientY,selection:{kind:'object',id:object.id},moved:false,blocked:true,object,initialObject:structuredClone(object),gizmo:{...data,axisVector:axis,center:pivot,startCoordinate:pointerAxisCoordinate(raycaster.ray.origin,raycaster.ray.direction,pivot,axis),plane,startPoint:point?.clone()},startQuaternion:objectQuaternion(object),x:number(object.x),z:number(object.z)};
    capture(event);return true;
  }
  function moveHandle(event){
    const data=pointer.gizmo,initial=pointer.initialObject;
    if(!pointer.moved)return;
    if(pointer.image){
      beginEdit();setRay(event);const point=raycaster.ray.intersectPlane(data.plane,new THREE.Vector3());if(!point)return;
      state.field.image=data.mode==='image-resize'?resizeFieldImageCornerV23(pointer.initialImage,{x:point.x-data.startPoint.x+imageCornerV23(pointer.initialImage,data.signX,data.signZ).x,z:point.z-data.startPoint.z+imageCornerV23(pointer.initialImage,data.signX,data.signZ).z},data.signX,data.signZ,{snap:state.field?.snapEnabled!==false&&!event.altKey,step:number(state.field?.snapStep,.01),aspect:event.shiftKey}):transformFieldImageV23(pointer.initialImage,{rotation:pointer.initialImage.rotation+rotationDragAngle(data.startPoint,point,data.center,data.axisVector,{snap:!event.altKey,step:event.shiftKey?Math.PI/2:Math.PI/12})});
      updateStructures();updatePoses();dirty=true;canvas.style.cursor='grabbing';if(event.pointerType!=='touch')event.stopPropagation();return;
    }
    beginEdit();if(!pointer.dragStarted){beginObjectDrag(state,pointer.object.id);pointer.dragStarted=true;}
    setRay(event);let next;
    if(data.mode==='resize'){
      const coordinate=pointerAxisCoordinate(raycaster.ray.origin,raycaster.ray.direction,data.center,data.axisVector);
      let delta=coordinate!==null&&data.startCoordinate!==null?coordinate-data.startCoordinate:-(event.clientY-pointer.startY)*2*Math.tan(camera.fov*Math.PI/360)*camera.position.distanceTo(data.center)/Math.max(100,canvas.clientHeight);
      const original=number(initial[data.key],fieldObjectDimensions(initial)[data.key]);
      const size=resizedDimension(original,delta,{sign:data.sign,symmetric:false,snap:state.field?.snapEnabled!==false&&!event.altKey,step:number(state.field?.snapStep,.01),min:data.key==='height'?.005:.01,max:fieldDimensionLimit(initial,data.key)});
      const offset=(size-original)*data.sign/2;
      next=applyFieldPropertyPatch(initial,{...clampFieldDimensions(initial,{[data.key]:size}),x:number(initial.x)+data.axisVector.x*offset,z:number(initial.z)+data.axisVector.z*offset});
    }else{
      const hit=raycaster.ray.intersectPlane(data.plane,new THREE.Vector3());if(!hit)return;
      const angle=rotationDragAngle(data.startPoint,hit,data.center,data.axisVector,{snap:!event.altKey,step:event.shiftKey?Math.PI/2:Math.PI/12});
      const q=new THREE.Quaternion().setFromAxisAngle(data.axisVector,angle).multiply(pointer.startQuaternion);next=applyFieldPropertyPatch(initial,initial.type==='zone'||initial.type.startsWith('track-')?{rotation:number(initial.rotation)+angle}:{quaternion:q.toArray()});
    }
    Object.assign(pointer.object,next);placeFieldObject(state,pointer.object,next.x,next.z,{preserveBottom:true});objectsKey='';needsStateUpdate=true;updateStructures();needsStateUpdate=false;updatePoses();dirty=true;canvas.style.cursor='grabbing';if(event.pointerType!=='touch')event.stopPropagation();
  }
  function commitImage(pointerState){if(pointerState.image)options.onImageMove?.(state.field.image);}
  function commitLine(pointerState){if(pointerState.line){const line=pointerState.line;options.onLineMove?.(line.id,typeof line.text==='string'?{x:line.x,z:line.z,rotation:number(line.rotation)}:{points:line.points,surface:line.surface});}}
  function commitObject(pointerState){
    const obj=pointerState.object;if(!obj)return;
    const patch={};for(const key of ['x','y','z','rotation','width','height','depth','radius','quaternion','physicsPosition'])if(obj[key]!==undefined)patch[key]=obj[key];options.onMove?.(obj.id,patch);
  }
  function pointerDown(event){
    if(disposed||!active)return;
    if(kind==='field'&&event.pointerType!=='touch'&&event.button!==0){
      const action=fieldMouseAction(event.button,tool);if(action==='orbit'){panGesture=false;retargetFieldCamera();}else if(action==='pan'){panGesture=true;focusAttached=false;focusTransition=false;}
      controls.enabled=true;controls.enableRotate=true;controls.enablePan=true;return;
    }
    if(event.button!==0)return;
    if(event.pointerType==='touch'){
      activeTouches.add(event.pointerId);
      if(activeTouches.size>1){
        if(pointer?.dragStarted){if(pointer.robot){const target=endRobotDrag(state);if(target)options.onStartChange?.(target,{preserveSim:true});}else endObjectDrag(state,pointer.object.id);}
        if(pointer?.edited){if(pointer.part)partMove('end',event,pointer.lastPosition);else{commitObject(pointer);commitLine(pointer);commitImage(pointer);options.onEditEnd?.({kind:pointer.mode||pointer.selection?.kind,id:pointer.selection?.id,...(pointer.robot?{preservePhysics:true}:{})});}}
        removeDraft();pointer=null;controls.enabled=true;controls.enableRotate=true;controls.enablePan=true;retargetFieldCamera();return;
      }
    }
    if(needsStateUpdate){updateStructures();updatePoses();needsStateUpdate=false;}
    if(kind==='robot'&&!mini&&tool==='measure'){
      const hit=ruler?.isPointMode()?cast(event):null;
      if(hit)pointer={id:event.pointerId,startX:event.clientX,startY:event.clientY,measure:true,point:hit.point.clone(),surface:hit.object,moved:false,blocked:false};return;
    }
    if(kind==='field'&&tool==='start'&&isRobotPoseLockedV19(state)){options.onSelect?.({kind:'robot',id:'robot'});return;}
    if(kind==='field'&&['draw','line','erase','start'].includes(tool)){
      const pick=drawingAt(event);if(!pick)return;const {point,surface}=pick;
      pointer={id:event.pointerId,startX:event.clientX,startY:event.clientY,mode:tool,points:[[point.x,point.z]],point,surface,blocked:true,moved:false,erased:new Set()};
      capture(event);beginEdit();if(tool==='erase')eraseAt(event);else if(tool==='start')setDraft([[point.x,point.z+.1],[point.x,point.z-.1]],'#6385e9',.025);return;
    }
    const gizmoHit=castGizmo(event);if(gizmoHit&&beginHandle(event,gizmoHit))return;
    const hit=cast(event);
    if(!hit||tool==='camera'){
      if(kind==='field'){
        if(tool==='camera'||event.pointerType==='touch')retargetFieldCamera();
        pointer={id:event.pointerId,startX:event.clientX,startY:event.clientY,selection:null,blank:true,moved:false,blocked:tool!=='camera'&&event.pointerType!=='touch'};
        if(pointer.blocked)capture(event);
      }return;
    }
    const selection=hit.selection,isObject=kind==='field'&&selection.kind==='object',isRobot=kind==='field'&&selection.kind==='robot',isLine=kind==='field'&&selection.kind==='line',isImage=kind==='field'&&selection.kind==='image';
    if(kind==='robot'&&!mini&&tool==='move-part'&&selection.kind==='part'&&number(state.robot.explode)<.01){
      const node=robot.parts.get(selection.id),placement=node?.userData.placement;
      if(placement?.movable){const plane=new THREE.Plane(new THREE.Vector3(0,1,0),-node.position.y),ground=partPlaneAt(event,plane);if(!ground)return;
        pointer={id:event.pointerId,startX:event.clientX,startY:event.clientY,selection,moved:false,blocked:true,part:true,placement:{...placement},plane,ground,x:number(placement.x,node.position.x),z:number(placement.z,node.position.z)};capture(event);return;}
    }
    pointer={id:event.pointerId,startX:event.clientX,startY:event.clientY,selection,moved:false,blocked:isObject||isRobot||isLine||isImage,robot:isRobot,image:isImage};
    if(isObject){const obj=state.objects.find(o=>o.id===selection.id);if(obj){pointer.object=obj;pointer.initialObject=structuredClone(obj);pointer.x=number(obj.x);pointer.z=number(obj.z);pointer.rotation=number(obj.rotation);pointer.startQuaternion=objectQuaternion(obj);pointer.locked=!!obj.editLocked;pointer.blocked=!obj.editLocked;pointer.plane=new THREE.Plane(new THREE.Vector3(0,1,0),-hit.point.y);pointer.ground=partPlaneAt(event,pointer.plane)?.clone();}}
    else if(isImage){const image=state.field.image;pointer.initialImage=image;pointer.x=image.x;pointer.z=image.z;pointer.rotation=image.rotation;pointer.plane=new THREE.Plane(new THREE.Vector3(0,1,0),-hit.point.y);pointer.ground=partPlaneAt(event,pointer.plane)?.clone();}
    else if(isLine){const line=state.lines?.find(l=>l.id===selection.id);if(line){if(line.surface?.kind==='object'){line.points=inkWorldPointsV19(line,state.objects);const support=state.objects.find(o=>o.id===line.surface.objectId);if(support)line.surface=objectInkSurfaceV19(support);}const bounds=fieldLineBounds(line);pointer.line=line;pointer.initialLine=structuredClone(line);pointer.x=bounds.x;pointer.z=bounds.z;pointer.locked=!!line.editLocked;pointer.blocked=!pointer.locked;pointer.plane=new THREE.Plane(new THREE.Vector3(0,1,0),-hit.point.y);pointer.ground=partPlaneAt(event,pointer.plane)?.clone();}}
    else if(isRobot){pointer.locked=isRobotPoseLockedV19(state);pointer.blocked=!pointer.locked;pointer.x=number(state.sim.x);pointer.z=number(state.sim.z);pointer.rotation=number(state.sim.yaw);pointer.plane=new THREE.Plane(new THREE.Vector3(0,1,0),-hit.point.y);pointer.ground=partPlaneAt(event,pointer.plane)?.clone();}
    if(pointer.blocked)capture(event);else if(kind==='field'&&event.pointerType==='touch'){options.onSelect?.(selection);pointer.selected=true;retargetFieldCamera();}
  }
  function pointerMove(event){
    if(!pointer||pointer.id!==event.pointerId){if(kind==='field'&&!mini&&!pointer&&event.pointerType!=='touch'&&['select','move','rotate'].includes(tool)){const handle=castGizmo(event);canvas.style.cursor=handle?(handle.object.userData.fieldHandle.mode==='rotate'?'crosshair':handle.object.userData.fieldHandle.axis==='y'?'ns-resize':'ew-resize'):tool==='rotate'?'crosshair':'default';}return;}
    const dx=event.clientX-pointer.startX,dy=event.clientY-pointer.startY;pointer.gesture=advanceFieldGesture({...pointer.gesture,startX:pointer.startX,startY:pointer.startY,threshold:event.pointerType==='touch'?6:3,locked:pointer.locked,editing:pointer.edited,moved:pointer.moved},{type:'move',x:event.clientX,y:event.clientY,touchCount:activeTouches.size});pointer.moved=!!pointer.gesture.moved;
    if(pointer.gizmo){moveHandle(event);return;}
    if(pointer.part){
      if(!pointer.moved)return;
      const p=partPlaneAt(event,pointer.plane);if(!p)return;
      if(!pointer.edited){pointer.edited=true;partMove('start',event);}
      const bounds=pointer.placement.bounds||{},x=pointer.x+p.x-pointer.ground.x,z=pointer.z+p.z-pointer.ground.z;
      pointer.lastPosition={x:clamp(x,number(bounds.minX,-.5),number(bounds.maxX,.5)),z:clamp(z,number(bounds.minZ,-.5),number(bounds.maxZ,.5))};
      partMove('change',event,pointer.lastPosition);updatePoses();dirty=true;canvas.style.cursor='grabbing';if(event.pointerType!=='touch')event.stopPropagation();return;
    }
    if(pointer.mode){
      if(pointer.mode==='erase'){eraseAt(event);if(event.pointerType!=='touch')event.stopPropagation();return;}
      const p=drawingAt(event,pointer.surface)?.point;if(!p)return;
      if(pointer.mode==='draw'){
        const last=pointer.points[pointer.points.length-1];if(Math.hypot(p.x-last[0],p.z-last[1])>.008&&pointer.points.length<1200)pointer.points.push([p.x,p.z]);
        setDraft(pointer.points);
      }else if(pointer.mode==='line')setDraft([pointer.points[0],[p.x,p.z]]);
      else if(pointer.mode==='start')setDraft([pointer.points[0],[p.x,p.z]],'#6385e9',.025);
      pointer.lastPoint=p;if(event.pointerType!=='touch')event.stopPropagation();return;
    }
    if(!pointer.blocked||!pointer.moved||!pointer.ground)return;
    if(pointer.locked||!canBeginFieldEdit({object:pointer.object,tool,button:0,touchCount:activeTouches.size}))return;
    if(!pointer.selected){options.onSelect?.(pointer.selection);pointer.selected=true;}
    beginEdit();if(pointer.image){
      const p=partPlaneAt(event,pointer.plane);if(!p)return;
      if(tool==='rotate'){let angle=dx*.012;if(!event.altKey)angle=Math.round(angle/(Math.PI/12))*(Math.PI/12);state.field.image=transformFieldImageV23(pointer.initialImage,{rotation:pointer.rotation+angle});}
      else{const target=softSnapFieldPoint({x:pointer.x+p.x-pointer.ground.x,z:pointer.z+p.z-pointer.ground.z},{gridStep:number(state.field?.gridStep,.3),distance:number(state.field?.snapDistance,.015),enabled:state.field?.snapEnabled!==false,altKey:event.altKey,gridOffsets:gridOffsets()});state.field.image=transformFieldImageV23(pointer.initialImage,{x:target.x,z:target.z});}
      updateStructures();updatePoses();dirty=true;canvas.style.cursor='grabbing';if(event.pointerType!=='touch')event.stopPropagation();return;
    }if(pointer.line){
      const p=partPlaneAt(event,pointer.plane);if(!p)return;
      if(tool==='rotate'){let angle=dx*.012;if(!event.altKey)angle=Math.round(angle/(Math.PI/12))*(Math.PI/12);Object.assign(pointer.line,rotatedFieldLine(pointer.initialLine,angle));}
      else{const target=softSnapFieldPoint({x:pointer.x+p.x-pointer.ground.x,z:pointer.z+p.z-pointer.ground.z},{gridStep:number(state.field?.gridStep,.3),distance:number(state.field?.snapDistance,.015),enabled:state.field?.snapEnabled!==false,altKey:event.altKey,gridOffsets:gridOffsets()}),b=fieldLineBounds(pointer.initialLine),f=fieldDimensions(state);Object.assign(pointer.line,translatedFieldLine(pointer.initialLine,clamp(target.x-pointer.x,-f.width/2-b.minX,f.width/2-b.maxX),clamp(target.z-pointer.z,-f.depth/2-b.minZ,f.depth/2-b.maxZ)));}
      linesKey='';needsStateUpdate=true;updateStructures();needsStateUpdate=false;updatePoses();dirty=true;canvas.style.cursor='grabbing';if(event.pointerType!=='touch')event.stopPropagation();return;
    }if(!pointer.dragStarted&&(pointer.robot||pointer.object)){if(pointer.robot)beginRobotDrag(state);else beginObjectDrag(state,pointer.object.id);pointer.dragStarted=true;}
    if(tool==='rotate'){
      let angle=dx*.012;if(!event.altKey)angle=Math.round(angle/(event.shiftKey?Math.PI/2:Math.PI/12))*(event.shiftKey?Math.PI/2:Math.PI/12);
      if(pointer.robot)placeRobotOnSurface(state,state.sim.x,state.sim.z,pointer.rotation+angle,{drag:true});
      else{const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),angle).multiply(pointer.startQuaternion);Object.assign(pointer.object,applyFieldPropertyPatch(pointer.initialObject,pointer.object.type==='zone'||pointer.object.type.startsWith('track-')?{rotation:pointer.rotation+angle}:{quaternion:q.toArray()}));placeFieldObject(state,pointer.object,pointer.object.x,pointer.object.z,{preserveBottom:true});}
    }else{
      const p=pointer.plane?partPlaneAt(event,pointer.plane):groundAt(event);if(!p)return;
      const position=snapped({x:pointer.x+p.x-pointer.ground.x,z:pointer.z+p.z-pointer.ground.z},pointer.object,event);
      if(pointer.robot)placeRobotOnSurface(state,position.x,position.z,state.sim.yaw,{drag:true});
      else placeFieldObject(state,pointer.object,position.x,position.z);
    }
    if(pointer.object&&(pointer.object.type==='zone'||pointer.object.type.startsWith('track-')))updateStructures();
    updatePoses();dirty=true;canvas.style.cursor='grabbing';if(event.pointerType!=='touch')event.stopPropagation();
  }
  function pointerUp(event){
    if(event.type==='pointercancel')panGesture=false;
    if(kind==='field'&&event.pointerType!=='touch'&&(event.button===1||event.button===2)){panGesture=false;return;}
    if(event.pointerType==='touch')activeTouches.delete(event.pointerId);
    if(!pointer||pointer.id!==event.pointerId)return;
    const saved=pointer;
    const releasedRobotPose=saved.dragStarted&&saved.robot?endRobotDrag(state):null;
    if(saved.dragStarted&&!saved.robot)endObjectDrag(state,saved.object.id);
    if(event.type==='pointercancel'){
      // Keep edits already made, but never turn an interrupted gesture into a
      // click, a new line, or a new start position.
      if(saved.part&&saved.edited)partMove('end',event,saved.lastPosition);
      else if(saved.edited){if(releasedRobotPose)options.onStartChange?.(releasedRobotPose,{preserveSim:true});commitObject(saved);commitLine(saved);commitImage(saved);}
      removeDraft();
    }else if(saved.measure){
      if(!saved.moved&&event.type!=='pointercancel')ruler?.addPoint(saved.point,saved.surface);
    }else if(saved.part){
      if(saved.edited)partMove('end',event,saved.lastPosition);
      else if(!saved.moved)options.onSelect?.(saved.selection);
    }else if(saved.mode){
      if(saved.mode==='draw'||saved.mode==='line'){
        const last=saved.lastPoint||saved.point,points=saved.mode==='line'?[saved.points[0],[last.x,last.z]]:simplifyPoints(saved.points);
        const length=points.reduce((sum,p,i)=>i?sum+Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1]):sum,0);
        if(points.length>1&&length>.015)options.onLineCreate?.({id:'line-'+Date.now().toString(36),points,surface:saved.surface,width:clamp(number(state.field?.lineWidth,.02),.005,.12),color:state.field?.lineColor||'#29343d'});
      }else if(saved.mode==='start'){
        const p=snapped(saved.point),last=saved.lastPoint||saved.point,dx=last.x-saved.point.x,dz=last.z-saved.point.z;
        const yaw=Math.hypot(dx,dz)>.06?Math.atan2(-dx,-dz):number(state.field?.start?.yaw);
        options.onStartChange?.({...p,y:saved.point.y,yaw});
      }
      removeDraft();
    }else if(saved.moved&&saved.blocked){
      if(saved.robot)options.onStartChange?.(releasedRobotPose||{x:state.sim.x,y:state.sim.y,z:state.sim.z,yaw:state.sim.yaw,pitch:state.sim.pitch,roll:state.sim.roll},{preserveSim:!!releasedRobotPose});
      else if(saved.image){commitImage(saved);if(!saved.selected)options.onSelect?.(saved.selection);}
      else if(saved.line){commitLine(saved);if(!saved.selected)options.onSelect?.(saved.selection);}
      else if(saved.object){commitObject(saved);if(!saved.selected)options.onSelect?.(saved.selection);}
    }else if(!saved.moved&&!saved.selected)options.onSelect?.(saved.selection);
    const finishedGesture=advanceFieldGesture({...saved.gesture,editing:!!saved.edited},{type:event.type==='pointercancel'?'cancel':'up'});if(finishedGesture.end&&!saved.part)options.onEditEnd?.({kind:saved.mode||saved.selection?.kind,id:saved.selection?.id,...(saved.robot?{preservePhysics:true}:{})});
    pointer=null;panGesture=false;controls.enabled=true;controls.enableRotate=true;controls.enablePan=true;canvas.style.cursor=['draw','line','erase','start','rotate','measure'].includes(tool)?'crosshair':['camera','move-part'].includes(tool)?'grab':'default';
    if(saved.blocked){try{canvas.releasePointerCapture(event.pointerId);}catch(_){}if(event.pointerType!=='touch')event.stopPropagation();}
  }
  function dragOver(event){if(kind!=='field')return;const types=Array.from(event.dataTransfer?.types||[]);if(types.includes('application/x-asa-object')||types.includes('text/plain')){event.preventDefault();if(event.dataTransfer)event.dataTransfer.dropEffect='copy';}}
  function drop(event){
    if(kind!=='field')return;const raw=event.dataTransfer?.getData('application/x-asa-object')||event.dataTransfer?.getData('text/plain');if(!raw)return;
    let type=raw,variantId=null;try{if(raw[0]==='{'){const payload=JSON.parse(raw);type=payload.type;variantId=payload.variantId||payload.id||null;}}catch(_){}if(!OBJECTS[type])return;
    const p=groundAt(event);if(!p)return;event.preventDefault();event.stopPropagation();
    options.onAddObject?.(type,{...snapped(p,getObjectDefaults(type),event),rotation:0,variantId});
  }
  function doubleClick(event){event.preventDefault();if(!['draw','line','erase','start','measure'].includes(tool)){setCamera('perspective');options.onCameraChange?.('perspective');}}
  const noContext=event=>event.preventDefault();
  const wheelFocus=()=>{if(kind==='field'&&preset!=='top')retargetFieldCamera();};
  const cancelPointer=()=>{if(pointer)pointerUp({pointerId:pointer.id,pointerType:activeTouches.size?'touch':'mouse',type:'pointercancel',stopPropagation(){}});activeTouches.clear();panGesture=false;controls.enabled=true;controls.enableRotate=true;controls.enablePan=true;};
  const cancelOnEscape=event=>{if(event.key==='Escape')cancelPointer();};
  const lostCapture=event=>{if(pointer?.id===event.pointerId)pointerUp({pointerId:event.pointerId,pointerType:event.pointerType,type:'pointercancel',clientX:event.clientX,clientY:event.clientY,stopPropagation(){}});};
  window.addEventListener('blur',cancelPointer);canvas.addEventListener('keydown',cancelOnEscape,true);
  canvas.addEventListener('wheel',wheelFocus,{capture:true,passive:true});canvas.addEventListener('lostpointercapture',lostCapture,true);
  canvas.addEventListener('pointerdown',pointerDown,true);canvas.addEventListener('pointermove',pointerMove,true);canvas.addEventListener('pointerup',pointerUp,true);canvas.addEventListener('pointercancel',pointerUp,true);
  canvas.addEventListener('dblclick',doubleClick);canvas.addEventListener('contextmenu',noContext);container.addEventListener('dragover',dragOver);container.addEventListener('drop',drop);
  const onContextLost=event=>{event.preventDefault();contextLost=true;suspendFrame();};
  const onContextRestored=()=>{contextLost=false;needsResize=true;needsStateUpdate=true;dirty=true;resumeFrame();};
  canvas.addEventListener('webglcontextlost',onContextLost);canvas.addEventListener('webglcontextrestored',onContextRestored);
  const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(container);
  function suspendFrame(){if(frame){cancelAnimationFrame(frame);frame=0;}}
  function resumeFrame(){if(disposed||!active||!visible||contextLost||document.hidden)return;if(!frame)frame=requestAnimationFrame(render);}
  function setActive(value){
    if(disposed)return;const next=!!value;if(active===next){if(next)resumeFrame();return;}active=next;
    if(!active){cancelPointer();suspendFrame();return;}
    const rect=container.getBoundingClientRect();visible=rect.width>1&&rect.height>1;needsStateUpdate=true;dirty=true;needsResize=true;lastVisualKey='';resize();resumeFrame();
  }
  const observer=new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting!==false;if(visible){dirty=true;needsResize=true;resumeFrame();}else suspendFrame();},{threshold:0});observer.observe(container);
  const documentVisibility=()=>{if(document.hidden)suspendFrame();else{dirty=true;needsStateUpdate=true;resumeFrame();}};document.addEventListener('visibilitychange',documentVisibility);
  // Rasterize only visible changes. The shared host still updates telemetry and
  // physics at its own cadence; a stationary CAD preview consumes no drawing time.
  const cameraChanged=()=>{dirty=true;interactionUntil=performance.now()+180;resumeFrame();};controls.addEventListener('change',cameraChanged);
  function visualKey(){
    const sim=state.sim||{};
    const {customParts,...visualRobot}=state.robot;
    return JSON.stringify([visualRobot,state.selected,state.view,
      kind==='field'?[{...state.field,image:fieldImageKey(state.field?.image)},fieldImageStatus(state.field?.image).status,state.lines,(state.objects||[]).map(o=>[o.id,o.type,o.width,o.height,o.depth,o.radius,o.color,o.lineWidth,o.lineColor,o.scale,o.x,o.y,o.z,o.rotation,o.physicsPosition,o.quaternion,o.rollX,o.rollZ,o.locked,o.editLocked,o.material,o.inverted,o.variantId,o.zoneType,o.sequence,o.direction,o.bookTitle,o.surfacePattern,o.suctionSurface,o.inkEnabled]),sim.x,sim.y,sim.z,sim.yaw,sim.pitch,sim.roll,sim.distance,sim.sensorConnected,state.view?.rays?sim.sensorRay:null,sim.course?.passed,sim.course?.finished,sim.manipulatorTask?.completedZoneIds,state.view?.trail!==false?sim.trace?.version:null,state.view?.lineSensors?sim.lineSensorRays:null,sim.experienceEvents?.at(-1)?.id,sim.penStrokeVersion]:null,
      sim.wheelAngleL,sim.wheelAngleR,sim.servoAngle,sim.running]);
  }
  let lastRender=0;
  function render(now){
    frame=0;if(disposed||!active||!visible||contextLost||document.hidden)return;
    if(container.clientWidth<2||container.clientHeight<2){needsResize=true;return;}
    frame=requestAnimationFrame(render);const resized=needsResize?applyViewport():false;
    advanceFocus(now);controls.update();
    if(state.sim.running||feedback?.isAnimating())dirty=true;
    if(!dirty&&!focusTransition)return;
    const interval=viewFrameIntervalV16({software:!!renderer.isSoftwareRenderer,mini,interacting:!!pointer||now<interactionUntil});
    if(!resized&&now-lastRender<interval)return;
    if(needsStateUpdate){updateStructures();needsStateUpdate=false;}
    updatePoses(now);updateModelEdges(robot.group,camera);if(kind==='field'){for(const object of objectGroups.values())updateModelEdges(object,camera);if(catalogGhost)updateModelEdges(catalogGhost,camera);}renderer.render(scene,camera);renderCount++;ruler?.update();balance?.update();lastRender=now;dirty=false;
  }
  updateStructures();updatePoses();needsStateUpdate=false;resize();setCamera('perspective');lastVisualKey=visualKey();resumeFrame();
  return {
    setState(next){if(next)state=next;if(!active||!visible||document.hidden){needsStateUpdate=true;dirty=true;return;}const key=visualKey();if(key!==lastVisualKey){lastVisualKey=key;needsStateUpdate=true;dirty=true;}},
    setActive,
    isActive:()=>active&&visible&&!document.hidden,
    getRenderStats:()=>({cameraPreset:preset,renderer:renderer.isSoftwareRenderer?'canvas3d':'webgl2',frames:renderCount,cameraPosition:camera.position.toArray(),cameraTarget:controls.target.toArray(),camera:{fov:camera.fov,aspect:camera.aspect,near:camera.near,far:camera.far},selectionContour:selectionHalo.visible?Array.from(selectionHalo.geometry.attributes.position.array):null,catalogPreview:{visible:!!catalogGhost?.visible,guide:catalogGuide?.visible?Array.from(catalogGuide.geometry.attributes.position.array):null},selectionRadius:selectionHalo.visible?[Math.max(Math.abs(selectionHalo.geometry.boundingBox?.min.x??-1),Math.abs(selectionHalo.geometry.boundingBox?.max.x??1))*selectionHalo.scale.x,Math.max(Math.abs(selectionHalo.geometry.boundingBox?.min.z??-1),Math.abs(selectionHalo.geometry.boundingBox?.max.z??1))*selectionHalo.scale.z]:null,poseUpdates:poseUpdateCount,triangles:renderer.info?.render?.triangles||0,calls:renderer.info?.render?.calls||0}),
    setCamera,
    getFieldPoint:fieldPoint,
    screenToField(clientX,clientY){return pointerInsideCanvas(clientX,clientY,canvas.getBoundingClientRect())?groundAt({clientX,clientY}):null;},
    setCatalogPreview,
    getScaleBar:scaleBar,
    setTool(next){tool=['select','move','move-part','rotate','camera','draw','line','erase','start','measure'].includes(next)?next:'select';controls.mouseButtons.LEFT=tool==='camera'?THREE.MOUSE.ROTATE:null;ruler?.setEnabled(tool==='measure');canvas.style.cursor=['draw','line','erase','start','rotate','measure'].includes(tool)?'crosshair':['camera','move','move-part'].includes(tool)?'grab':'default';dirty=true;},
    zoom(amount) { if(kind==='field'&&preset!=='top')retargetFieldCamera();const offset = camera.position.clone().sub(controls.target); offset.multiplyScalar(amount > 0 ? 0.85 : 1.17); const len = clamp(offset.length(), controls.minDistance, controls.maxDistance); offset.setLength(len); camera.position.copy(controls.target).add(offset); controls.update(); },
    fit() { setCamera('perspective', true); },
    resize,
    dispose() {
      if (disposed) return; disposed = true; cancelAnimationFrame(frame); resizeObserver.disconnect();observer.disconnect();document.removeEventListener('visibilitychange',documentVisibility);controls.removeEventListener('change',cameraChanged);controls.dispose(); penHistory?.dispose();disposeObject(scene);
      canvas.removeEventListener('webglcontextlost',onContextLost);canvas.removeEventListener('webglcontextrestored',onContextRestored);
      window.removeEventListener('blur',cancelPointer);canvas.removeEventListener('keydown',cancelOnEscape,true);
      canvas.removeEventListener('wheel',wheelFocus,true);canvas.removeEventListener('lostpointercapture',lostCapture,true);
      canvas.removeEventListener('pointerdown', pointerDown, true); canvas.removeEventListener('pointermove', pointerMove, true); canvas.removeEventListener('pointerup', pointerUp, true); canvas.removeEventListener('pointercancel', pointerUp, true); canvas.removeEventListener('dblclick',doubleClick);canvas.removeEventListener('contextmenu',noContext);container.removeEventListener('dragover',dragOver);container.removeEventListener('drop',drop);
      ruler?.dispose();balance?.dispose();renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    },
  };
}

export {stepSimulation,stepEditorPhysics,resetSimulation,invalidateSimulation,placeFieldObject,getCourseSummary};
if(typeof window!=='undefined')window.Robotics3D = { createView, stepSimulation, stepEditorPhysics, resetSimulation, invalidateSimulation, placeFieldObject,getCourseSummary, defaultObjects, defaultLines, getObjectDefaults,buildFieldObject };
