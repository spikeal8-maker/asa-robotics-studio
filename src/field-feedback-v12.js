import * as THREE from 'three';
import {fieldInkDepthV16} from './field-decals-v16.js';
import {zoneShapeV17,ZONE_COLORS_V17,checkpointLabelOffsetV17} from './field-zones-v17.js';

const finite=(v,f=0)=>Number.isFinite(Number(v))?Number(v):f;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const validPoint=p=>Array.isArray(p)&&p.length>=3&&p.slice(0,3).every(Number.isFinite);
// Printed ink stays within 20 micrometres of the floor. Millimetre-high planes
// visibly cut through the wheel contact patches in a low camera view.
const DECAL_HEIGHT=.00002;
const TRACE_LIMIT=1600,STOP_LIMIT=96;

function flatLines(points,color,opacity=.8) {
  const geometry=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(points.flat(),3));
  const line=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color,transparent:true,opacity,depthTest:true,depthWrite:false,toneMapped:false}));
  line.userData.noFeatureEdges=true;line.userData.cpuDepthBias=0;line.userData.cpuDepthTolerance=.0000002;line.userData.cpuLineWidth=1.1;line.renderOrder=2;return line;
}
function cornerPoints(width,depth,y,length=.025) {
  const points=[];
  for(const x of [-1,1])for(const z of [-1,1]){
    const px=x*width/2,pz=z*depth/2;
    points.push([px-x*length,y,pz],[px,y,pz],[px,y,pz],[px,y,pz-z*length]);
  }
  return points;
}
function decorative(root) {
  root.traverse(node=>{node.userData.noPick=true;node.userData.noFeatureEdges=true;node.raycast=()=>{};});return root;
}

function checkpointNumberTexture(text) {
  const size=128;
  if(typeof document!=='undefined'){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;const context=canvas.getContext('2d');
    if(typeof context?.fillText==='function'){
      context.clearRect(0,0,size,size);context.textAlign='center';context.textBaseline='middle';context.font=`600 ${text.length>2?38:88}px Arial, sans-serif`;
      context.fillStyle='#ffffff';context.fillText(text,64,68,118);
      const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.generateMipmaps=true;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.anisotropy=8;return texture;
    }
  }
  // The deterministic CPU renderer also works in offline/headless exports.
  // This fallback is an actual glyph alpha mask, not a solid label rectangle.
  const glyphs={0:['01110','11011','11011','11011','11011','11011','01110'],1:['00110','01110','00110','00110','00110','00110','01111'],2:['01110','11011','00011','00110','01100','11000','11111'],3:['11110','00011','00011','01110','00011','00011','11110'],4:['00011','00111','01111','11011','11111','00011','00011'],5:['11111','11000','11000','11110','00011','00011','11110'],6:['01110','11000','11000','11110','11011','11011','01110'],7:['11111','00011','00110','00110','01100','01100','01100'],8:['01110','11011','11011','01110','11011','11011','01110'],9:['01110','11011','11011','01111','00011','00011','01110'],S:['01111','11000','11000','01110','00011','00011','11110'],F:['11111','11000','11000','11110','11000','11000','11000']};
  Object.assign(glyphs,{'С':['01111','11000','11000','11000','11000','11000','01111'],'Т':['11111','00100','00100','00100','00100','00100','00100'],'А':['01110','11011','11011','11111','11011','11011','11011'],'Р':['11110','11011','11011','11110','11000','11000','11000'],'Ф':['00100','01110','10101','10101','10101','01110','00100'],'И':['11001','11001','11011','11101','11001','11001','11001'],'Н':['11011','11011','11011','11111','11011','11011','11011'],'Ш':['10101','10101','10101','10101','10101','10101','11111']});
  const pixels=new Uint8Array(size*size*4),mask=new Uint8Array(size*size),scale=text.length>3?3:text.length>2?5:text.length>1?8:12,x0=Math.round((size-(text.length*6-1)*scale)/2),y0=Math.round((size-7*scale)/2);
  [...text].forEach((char,index)=>(glyphs[char]||glyphs[1]).forEach((row,y)=>[...row].forEach((v,x)=>{if(v!=='1')return;for(let j=0;j<scale;j++)for(let i=0;i<scale;i++){const px=x0+(index*6+x)*scale+i,py=y0+y*scale+j;if(px>=0&&px<size&&py>=0&&py<size)mask[py*size+px]=1;}})));
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    if(mask[y*size+x])pixels.set([255,255,255,255],(y*size+x)*4);
  }
  const texture=new THREE.DataTexture(pixels,size,size,THREE.RGBAFormat);texture.flipY=true;texture.colorSpace=THREE.SRGBColorSpace;texture.needsUpdate=true;return texture;
}

/** Checkpoints are ink on the ground, not a second raised floor. The fill does
 * not write depth, so it cannot cut through wheels or an overlying robot. */
function roundedZoneShape(width,depth,radius){
  const shape=new THREE.Shape(),x=-width/2,z=-depth/2,r=Math.min(radius,width/2,depth/2);
  shape.moveTo(x+r,z);shape.lineTo(x+width-r,z);shape.quadraticCurveTo(x+width,z,x+width,z+r);
  shape.lineTo(x+width,z+depth-r);shape.quadraticCurveTo(x+width,z+depth,x+width-r,z+depth);
  shape.lineTo(x+r,z+depth);shape.quadraticCurveTo(x,z+depth,x,z+depth-r);
  shape.lineTo(x,z+r);shape.quadraticCurveTo(x,z,x+r,z);return shape;
}
export function createFieldZoneDecal(def={},state=null) {
  const {width,depth,terminal,radius,rim}=zoneShapeV17(def),color=def.color||ZONE_COLORS_V17[def.zoneType]||ZONE_COLORS_V17.checkpoint;
  const group=new THREE.Group();group.name='field-zone-decal';
  const shape=terminal?roundedZoneShape(width,depth,radius):null;
  const geometry=terminal?new THREE.ShapeGeometry(shape,12):new THREE.CircleGeometry(.5,64).scale(width,depth,1);
  const patch=new THREE.Mesh(geometry,fieldInkDepthV16(new THREE.MeshBasicMaterial({color,opacity:.018,side:THREE.DoubleSide,toneMapped:false}),1));
  patch.name='zone-ground-fill';patch.rotation.x=-Math.PI/2;patch.position.y=DECAL_HEIGHT;patch.renderOrder=1;patch.userData.cpuLayer=-16;patch.userData.noFeatureEdges=true;group.add(patch);
  let rimGeometry;
  if(terminal){const ring=roundedZoneShape(width,depth,radius),inner=roundedZoneShape(width-rim*2,depth-rim*2,Math.max(.001,radius-rim));ring.holes.push(new THREE.Path(inner.getPoints(12).reverse()));rimGeometry=new THREE.ShapeGeometry(ring,12);}
  else {rimGeometry=new THREE.RingGeometry(.5-rim/Math.min(width,depth),.5,96);rimGeometry.scale(width,depth,1);}
  const outline=new THREE.Mesh(rimGeometry,fieldInkDepthV16(new THREE.MeshBasicMaterial({color,opacity:.95,side:THREE.DoubleSide,toneMapped:false}),4));outline.rotation.x=-Math.PI/2;outline.position.y=DECAL_HEIGHT;outline.renderOrder=4;outline.name='zone-ground-outline';outline.userData.cpuLayer=-15;group.add(outline);
  if(!terminal){
    const r=.5-rim/Math.min(width,depth)/2,cpuLineGeometry=new THREE.BufferGeometry().setFromPoints(Array.from({length:97},(_,i)=>{const a=i/96*Math.PI*2;return new THREE.Vector3(Math.cos(a)*width*r,Math.sin(a)*depth*r,0);}));
    outline.userData.cpuLineGeometry=cpuLineGeometry;outline.userData.cpuLinePlanar=true;outline.userData.cpuLineWidth=1.1;outline.userData.cpuDepthBias=0;outline.userData.cpuDepthTolerance=.0000002;rimGeometry.addEventListener('dispose',()=>cpuLineGeometry.dispose());
  }
  group.userData.zoneSurface=patch;group.userData.zoneOutline=outline;
  const text=def.zoneType==='start'?'СТАРТ':def.zoneType==='finish'?'ФИНИШ':String(clamp(Math.round(finite(def.sequence,1)),1,999)),offset=checkpointLabelOffsetV17(def,state?.lines);
  const label=new THREE.Mesh(new THREE.PlaneGeometry(1,1),fieldInkDepthV16(new THREE.MeshBasicMaterial({map:checkpointNumberTexture(text),color,side:THREE.DoubleSide,toneMapped:false}),4));
  label.name='zone-sequence-number';label.userData.checkpointText=text;label.userData.cpuLayer=-11;label.userData.noFeatureEdges=true;label.rotation.x=-Math.PI/2;label.position.set(offset.x,DECAL_HEIGHT,offset.z);label.scale.setScalar(offset.size);label.renderOrder=5;group.add(label);group.userData.zoneLabel=label;
  if(def.direction!==null&&def.direction!==undefined&&def.direction!==''){
    const extent=Math.min(width,depth)*.10,y=DECAL_HEIGHT;
    const arrow=flatLines([[0,y,.6*extent],[0,y,-extent],[-extent*.4,y,-extent*.5],[0,y,-extent],[0,y,-extent],[extent*.4,y,-extent*.5]],color,.6);
    const angle=finite(def.direction)-finite(def.rotation);arrow.rotation.y=angle;arrow.position.set(Math.sin(angle)*depth*.29,0,Math.cos(angle)*depth*.29);arrow.name='zone-direction';group.add(arrow);
  }
  if(state)group.userData.projectedLayout=true;
  return group;
}
export function updateFieldZonePresentationV17(group,def,state,lineVersion=''){
  group.visible=state.view?.checkpoints!==false;
  const label=group.userData.zoneLabel;if(!label)return;
  label.visible=state.view?.checkpointNumbers!==false;
  if(group.userData.projectedLayout)return;
  const key=[lineVersion,def.x,def.z,def.rotation,def.width,def.depth,def.scale,def.zoneType].join('|');
  if(group.userData.labelLayoutKey!==key){const offset=checkpointLabelOffsetV17(def,state.lines);label.position.x=offset.x;label.position.z=offset.z;label.scale.setScalar(offset.size);group.userData.labelLayoutKey=key;}
}

/** The fallback start indicator exists only without a user/course start zone.
 * Its open corners keep the grid readable and make no solid square under CAD. */
export function createFieldStartMarker(state,start=state.field?.start||{}) {
  if((state.objects||[]).some(object=>object.type==='zone'&&object.zoneType==='start'))return null;
  if(state.field?.preset==='empty'&&state.field?.gridAlignment==='edge')return null;
  const group=new THREE.Group();group.name='field-start-marker';
  group.position.set(finite(start.x),0,finite(start.z));group.rotation.y=finite(start.yaw);
  group.add(flatLines(cornerPoints(.3,.3,DECAL_HEIGHT+.0002,.027),'#7191d5',.7));
  group.add(flatLines([[-.025,DECAL_HEIGHT+.0003,.018],[0,DECAL_HEIGHT+.0003,-.025],[0,DECAL_HEIGHT+.0003,-.025],[.025,DECAL_HEIGHT+.0003,.018]],'#7191d5',.65));
  return decorative(group);
}

/** Bounded reusable buffers: render updates never rebuild a robot, create an
 * offscreen renderer, or stringify the complete movement history. */
export function createFieldFeedback() {
  const group=new THREE.Group();group.name='field-feedback';
  const trailGroup=new THREE.Group();trailGroup.name='robot-trail';group.add(trailGroup);
  const trailGeometry=new THREE.BufferGeometry();trailGeometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(TRACE_LIMIT*3),3).setUsage(THREE.DynamicDrawUsage));trailGeometry.setDrawRange(0,0);
  const trail=new THREE.Line(trailGeometry,new THREE.LineBasicMaterial({color:'#278ccc',transparent:true,opacity:.92,depthWrite:false,toneMapped:false}));
  trail.name='robot-motion-trace';trail.userData.cpuDepthBias=0;trail.userData.cpuDepthTolerance=.0000002;trail.userData.cpuLineWidth=1.8;trail.renderOrder=3;trail.frustumCulled=false;
  const trailHalo=new THREE.Line(trailGeometry,new THREE.LineBasicMaterial({color:'#ffffff',transparent:true,opacity:.86,depthWrite:false,toneMapped:false}));trailHalo.name='robot-motion-trace-contrast';trailHalo.userData.cpuDepthBias=0;trailHalo.userData.cpuDepthTolerance=.0000002;trailHalo.userData.cpuLineWidth=3.5;trailHalo.renderOrder=2;trailHalo.frustumCulled=false;trailGroup.add(trailHalo,trail);
  const stopDots=new THREE.InstancedMesh(new THREE.CircleGeometry(.0042,12),new THREE.MeshBasicMaterial({color:'#278ccc',transparent:true,opacity:.78,depthWrite:false,side:THREE.DoubleSide,toneMapped:false}),STOP_LIMIT);
  stopDots.name='robot-stop-dots';stopDots.count=0;stopDots.frustumCulled=false;stopDots.renderOrder=3;trailGroup.add(stopDots);
  const dummy=new THREE.Object3D();dummy.rotation.x=-Math.PI/2;
  const sensors=new THREE.Group();sensors.name='line-sensor-footprints';group.add(sensors);
  const sensorNodes=Array.from({length:3},(_,index)=>{
    const node=new THREE.Group();node.name='line-sensor-'+index;
    const ray=flatLines([[0,0,0],[0,0,0]],'#719be9',.45);ray.name='line-sensor-ray';ray.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);ray.frustumCulled=false;
    const spot=new THREE.Mesh(new THREE.CircleGeometry(.0048,16),new THREE.MeshBasicMaterial({color:'#719be9',transparent:true,opacity:.6,depthWrite:false,side:THREE.DoubleSide,toneMapped:false}));spot.rotation.x=-Math.PI/2;spot.name='line-sensor-sample';spot.renderOrder=4;
    const halo=new THREE.Mesh(new THREE.RingGeometry(.006,.008,20),spot.material.clone());halo.rotation.x=-Math.PI/2;halo.material.opacity=.48;halo.name='line-sensor-halo';halo.renderOrder=4;
    node.add(ray,spot,halo);sensors.add(node);return {node,ray,spot,halo};
  });
  const finish=new THREE.Group();finish.name='course-finish-effect';finish.visible=false;group.add(finish);
  const ripples=Array.from({length:2},(_,index)=>{
    const ring=new THREE.Mesh(new THREE.RingGeometry(.964,1,64),new THREE.MeshBasicMaterial({color:'#43a888',transparent:true,opacity:.6,depthWrite:false,side:THREE.DoubleSide,toneMapped:false}));ring.rotation.x=-Math.PI/2;ring.name='finish-ripple-'+index;ring.renderOrder=5;finish.add(ring);return ring;
  });
  const check=flatLines([[-.023,.002,0],[-.007,.002,.017],[-.007,.002,.017],[.028,.002,-.022]],'#329875',.8);check.name='finish-check';check.userData.cpuLineWidth=2;finish.add(check);
  decorative(group);
  let lastTrace=null,lastTraceVersion=-1,lastFinishId=null,finishStarted=-Infinity,finishRadius=.15,disposed=false;

  function updateTrace(state) {
    trailGroup.visible=state.view?.trail!==false;
    if(!trailGroup.visible)return;
    const trace=state.sim?.trace||null;
    if(trace===lastTrace&&trace?.version===lastTraceVersion)return;
    lastTrace=trace;lastTraceVersion=trace?.version;
    const points=(trace?.points||[]).slice(-TRACE_LIMIT),positions=trailGeometry.attributes.position;let count=0;
    for(const point of points){if(!validPoint(point))continue;positions.setXYZ(count++,point[0],point[1],point[2]);}
    positions.needsUpdate=true;trailGeometry.setDrawRange(0,count);trail.visible=trailHalo.visible=count>1;
    let stops=0;
    for(const point of (trace?.stops||[]).slice(-STOP_LIMIT)){
      if(!validPoint(point))continue;dummy.position.set(point[0],point[1]+.0003,point[2]);dummy.updateMatrix();stopDots.setMatrixAt(stops++,dummy.matrix);
    }
    stopDots.count=stops;stopDots.visible=stops>0;stopDots.instanceMatrix.needsUpdate=true;
  }

  function updateSensors(state) {
    sensors.visible=state.view?.lineSensors===true;
    if(!sensors.visible)return;
    const rays=state.sim?.lineSensorRays||[];
    for(let index=0;index<sensorNodes.length;index++){
      const {node,ray,spot,halo}=sensorNodes[index],sample=rays[index];node.visible=!!sample&&validPoint(sample.origin)&&validPoint(sample.end);if(!node.visible)continue;
      const color=sample.readable===false?'#d9a15a':sample.signal?'#35a88c':'#719be9';
      const points=ray.geometry.attributes.position;points.setXYZ(0,...sample.origin);points.setXYZ(1,...sample.end);points.needsUpdate=true;ray.material.color.set(color);
      spot.position.set(sample.end[0],sample.end[1]+.0007,sample.end[2]);halo.position.copy(spot.position);spot.material.color.set(color);halo.material.color.set(color);spot.material.opacity=sample.readable===false?.26:.65;
    }
  }

  function updateFinish(state,now) {
    const events=state.sim?.experienceEvents||[];let event=null;
    for(let index=events.length-1;index>=0;index--)if(events[index].type==='finish'){event=events[index];break;}
    if(!event){lastFinishId=null;finishStarted=-Infinity;finish.visible=false;return;}
    if(event.id!==lastFinishId){
      lastFinishId=event.id;
      finishStarted=-Infinity;
      const age=finite(state.sim?.time)-finite(event.time),position=event.position;
      if(state.view?.finishEffects!==false&&age<1.75&&validPoint(position)){
        finishStarted=now;finish.position.set(position[0],position[1]+.001,position[2]);
        const zone=(state.objects||[]).find(object=>object.id===event.objectId);
        finishRadius=clamp(Math.min(finite(zone?.width,.3),finite(zone?.depth,.3))*.44,.06,.22);
      }
    }
    if(state.view?.finishEffects===false)finishStarted=-Infinity;
    const elapsed=(now-finishStarted)/1500;
    finish.visible=state.view?.finishEffects!==false&&elapsed>=0&&elapsed<1;
    if(!finish.visible)return;
    for(let index=0;index<ripples.length;index++){
      const progress=(elapsed-index*.18)/.82,ring=ripples[index];ring.visible=progress>=0&&progress<1;
      const radius=finishRadius*(.58+progress*.8);ring.scale.set(radius,radius,1);ring.material.opacity=.58*Math.max(0,1-progress);ring.position.y=.001+index*.00015;
    }
    check.material.opacity=.85*Math.min(1,elapsed*8)*Math.min(1,(1-elapsed)*4);
  }

  return {
    group,
    update(state,now=performance.now()){if(disposed)return;updateTrace(state);updateSensors(state);updateFinish(state,now);},
    // Keep one final frame after expiry to erase the last translucent ring.
    isAnimating:()=>!disposed&&finish.visible,
    dispose(){if(disposed)return;disposed=true;const geometries=new Set(),materials=new Set();group.traverse(node=>{if(node.geometry)geometries.add(node.geometry);if(node.material)materials.add(node.material);});geometries.forEach(geometry=>geometry.dispose());materials.forEach(material=>material.dispose());group.clear();}
  };
}
