/** ASA round robot: original 160 mm decks, purchased N20 / D3 wheel geometry.
 * Metres, +Y up, front -Z. No catalogue import: this module is shared with it.
 * Geometry fit is a CAD check, never a claim of physical validation.
 */
import * as THREE from 'three';
import { importedCadModels } from './asset-data.js';
import { ROUND_V8_MODELS, ROUND_V8_FILES } from '../assets/round-v8/generated.js';

const n=(value,fallback=0)=>Number.isFinite(+value)?+value:fallback;
const mounts=[[-.044,-.049],[.044,-.049],[-.044,.049],[.044,.049]];
const shaftDatum=[-.00811923,.00501187,0];
const authored={sourceRole:'authored',geometryLevel:'authored-fabrication',sourceFormat:'STL / DXF / SVG',manufacturable:true,manufacturer:'ASA Lab · собственная конструкция'};
export const ROUND_V8_CATALOG=[
 {id:'chassis-round-160',label:'Круглое основание · Ø160 мм',category:'chassis',slots:['chassis'],art:'chassis',shape:'round-v8',width:.160,depth:.160,height:.004,trackWidth:.114,motorType:'n20',mass:.0871,...authored,fabricationId:'chassis-round-160',description:'Собственная круглая пластина Ø160 × 4 мм для N20 и колёс Ø42 мм. Отдельные окна колёс, отверстия креплений и двух ярусов. Компоновка вдохновлена классом miniQ, геометрия Амперки не копировалась. Подтверждены размеры модели; физическая сборка ещё не проверена.',spec:'Ø160 × 4 мм · N20 · STL / DXF / SVG'},
 {id:'topPlate-round-160',label:'Верхний ярус · Ø160 мм',category:'support',slots:['topPlate'],art:'chassis',shape:'round-v8',width:.160,depth:.160,height:.004,mass:.0871,...authored,fabricationId:'topPlate-round-160',description:'Второй экземпляр круглой пластины с теми же отверстиями. Между пластинами четыре покупные стойки M3 × 35 мм.',spec:'Ø160 × 4 мм · второй экземпляр основания'},
 {id:'wheel-n20-42',label:'Колесо N20 · Ø42 × 19 мм',category:'wheel',slots:['wheelLeft','wheelRight'],art:'wheel',style:'miniq',shaft:'d3',diameter:.042,width:.019,depth:.042,height:.042,mass:.012,...authored,fabricationId:'wheel-n20-42',source:'https://amperka.ru/product/wheel-42x19',description:'Размерная реконструкция покупного колеса 42 × 19 мм под D-вал 3 мм. Диск, шина и цельное колесо доступны отдельно для пробной печати; изготовленная посадка и сцепление ещё не проверены.',spec:'Ø42 × 19 мм · D3 · диск / шина / целиком'},
 {id:'mount-n20-round',label:'Кронштейны N20 · пара',category:'support',slots:['motorMounts'],art:'chassis',shape:'n20-clamp-v8',width:.010,depth:.030,height:.0122,mass:.00114,quantity:2,...authored,fabricationId:'mount-n20-round',description:'П-образный кронштейн с проёмом 12,4 × 10,4 мм для N20. Две детали, по два винта M2 × 8 с гайками на каждую. Поверхность фланцев прилегает к низу основания.',spec:'2 шт. · 10 × 30 × 12,2 мм · M2'},
 {id:'caster-riser-round',label:'Проставка шаровой опоры · 14,5 мм',category:'support',slots:['casterRiser'],art:'chassis',shape:'caster-riser-round',width:.022,depth:.018,height:.0145,mass:.00549,quantity:1,...authored,fabricationId:'caster-riser-round',description:'Цельная печатная проставка между основанием и шаровой опорой Pololu 953. Два проходных отверстия 2,3 мм с межосевым расстоянием 14,7 мм. Крепление длинными винтами M2 × 25 и гайками.',spec:'22 × 18 × 14,5 мм · два винта M2'},
 {id:'standoffs-hex-35',label:'Стойки шестигранные M3 × 35',category:'support',slots:['standoffs'],art:'chassis',shape:'hex-standoffs',thread:'M3 × 0,5',width:.0055,depth:.00635,height:.035,mass:.0077,quantity:4,manufacturer:'Стандартный крепёж M3',description:'Четыре покупные шестигранные стойки M3 длиной 35 мм с внутренней резьбой с обеих сторон. Короткие винты с двух сторон; не печатная резьба.',spec:'4 шт. · M3 · 35 мм'}
];
export const ROUND_V8_DEFAULT_PARTS=Object.freeze({
 chassis:'chassis-round-160',topPlate:'topPlate-round-160',motorLeft:'motor-n20',motorRight:'motor-n20',wheelLeft:'wheel-n20-42',wheelRight:'wheel-n20-42',motorMounts:'mount-n20-round',standoffs:'standoffs-hex-35',caster:'caster-ball',casterRiser:'caster-riser-round',controller:'controller-uno',driver:'driver-l298n',battery:'battery-2x18650',sensor:'sensor-hcsr04',lineSensor:'lineSensor-tcrt5000',breadboard:'breadboard-mini170',powerSwitch:'power-switch',auxSwitch:null,servo:null,auxServo:null,fasteners:'fasteners-m3-kit'
});
export const ROUND_V8_COMPATIBLE_BATTERIES=Object.freeze(['battery-2x18650','battery-3aa','battery-4aa']);

function atMount(config,slot,datum){const v=config.placements?.[slot]||{};return{x:n(v.x,datum.x),z:n(v.z,datum.z),y:datum.mountY+n(v.y,datum.y),rotation:n(v.rotation,datum.rotation),offsetY:n(v.y,datum.y),deck:'mount'};}
export function getRoundMechanics(config={},getComponent=()=>null){
 const p=config.parts||{...ROUND_V8_DEFAULT_PARTS};
 const spec=slot=>({...getComponent(p[slot]),...config.specs?.[slot]});
 const radiusL=n(spec('wheelLeft').diameter,.042)/2,radiusR=n(spec('wheelRight').diameter,.042)/2,radius=(radiusL+radiusR)/2;
 const baseY=.028,thickness=.004,gap=n(spec('standoffs').height,.035),topThickness=.004,topY=baseY+thickness+gap;
 const defaults={},motors={},wheels={};
 for(const side of [-1,1]){
  const key=side<0?'Left':'Right',slot='motor'+key,wheelSlot='wheel'+key;
  defaults[slot]={x:side*.043,z:-.0085,y:0,rotation:0,deck:'mount',mountY:side<0?radiusL:radiusR};
  const position=atMount(config,slot,defaults[slot]),yaw=position.rotation;
  motors[slot]={...position,side,shaftCenter:[...shaftDatum],envelope:{shaft:[...shaftDatum],height:.01002374,innerBody:.02576101,outerBody:0,outerShaft:.01002373,holeOffsetZ:0,verifiedFit:true},fixedRotation:{x:0,y:side<0?0:Math.PI,z:0},innerBracketOffset:-side*.012,outerBracketOffset:-side*.012,bracketOffsetZ:0,bracketBottomOffsetY:-.0052,verifiedFit:true};
  wheels[wheelSlot]={x:position.x+side*.014*Math.cos(yaw),y:position.y,z:position.z-side*.014*Math.sin(yaw),rotation:yaw,radius:side<0?radiusL:radiusR,axleToWheel:.014};
 }
 defaults.motorMounts={x:0,z:0,y:0,rotation:0,deck:'mount',mountY:0};
 defaults.standoffs={x:0,z:0,y:0,rotation:0,deck:'mount',mountY:baseY+thickness};
 defaults.caster={x:0,z:.066,y:0,rotation:0,deck:'mount',mountY:0};
 defaults.casterRiser={x:0,z:.066,y:0,rotation:0,deck:'mount',mountY:.0135};
 defaults.powerSwitch={x:-.052,z:.026,y:0,rotation:0,deck:'mount',mountY:p.topPlate?topY+topThickness:baseY+thickness};
 defaults.auxSwitch={x:0,z:0,y:0,rotation:0,deck:'mount',mountY:topY+topThickness};
 const mechanicalPlacements=Object.fromEntries(Object.entries(defaults).map(([slot,datum])=>[slot,atMount(config,slot,datum)]));
 const caster={...mechanicalPlacements.caster,requestedId:p.caster,effectiveId:p.caster,adaptationRequired:false,height:.0135,shape:'ball',adapterThickness:0,spacerHeight:.0145,mountingPattern:{x:.00735,z:0},swivelBoltOffsetZ:0,swivelRotation:0};
 const issues=[];
 if(p.wheelLeft!=='wheel-n20-42'||p.wheelRight!=='wheel-n20-42')issues.push({level:'error',severity:'error',slot:'wheelLeft',message:'На круглой платформе предусмотрены колёса N20 Ø42 мм.'});
 if(p.servo||p.auxServo)issues.push({level:'error',severity:'error',slot:'servo',message:'На круглой платформе нет посадки сервопривода.'});
 if(p.battery&&!ROUND_V8_COMPATIBLE_BATTERIES.includes(p.battery))issues.push({level:'error',severity:'error',slot:'battery',message:'Здесь помещаются только 2×18650, 3 AA или 4 AA.'});
 if(p.topPlate&&p.standoffs!=='standoffs-hex-35')issues.push({level:'error',severity:'error',slot:'standoffs',message:'Двухъярусная круглая сборка рассчитана на стойки 35 мм.'});
 const ordinary={battery:{x:0,z:p.battery==='battery-2x18650'?.031:.034,y:0,rotation:p.battery==='battery-2x18650'?Math.PI/2:0,deck:'base'},controller:{x:0,z:.032,y:0,rotation:-Math.PI/2,deck:p.topPlate?'upper':'base'},driver:{x:0,z:-.037,y:0,rotation:0,deck:'base'},breadboard:{x:0,z:-.018,y:0,rotation:Math.PI/2,deck:p.topPlate?'upper':'base'},sensor:{x:0,z:-.065,y:0,rotation:0,deck:p.topPlate?'upper':'base'},lineSensor:{x:0,z:0,y:-.014,rotation:0,deck:'base'}};
 for(const [slot,value]of Object.entries(config.placements||{})){const d=defaults[slot]||ordinary[slot];if(!d)continue;const different=['x','y','z','rotation'].some(k=>value[k]!=null&&Math.abs(n(value[k])-n(d[k]))>1e-7)||(value.deck&&value.deck!==d.deck);const alternateUno=slot==='controller'&&Math.abs(n(value.rotation,d.rotation)-Math.PI/2)<1e-7&&['x','y','z'].every(k=>Math.abs(n(value[k],d[k])-d[k])<1e-7)&&(!value.deck||value.deck===d.deck);if(different&&!alternateUno)issues.push({level:'info',severity:'info',slot,message:'Ручное положение: совпадение с отверстиями и зазоры нужно проверить. Новые отверстия автоматически не добавляются.'});}
 const mechanicalProfile={verifiedProfile:true,roundV8:true,innerBracketX:.031,bracketZ:-.0085,motorPocketDepth:0,rearMountZ:.066,rearHoleX:.00735,rearHoleZ:0,servo:{x:0,z:0,adapterHeight:0,mountFace:0},powerSwitch:{x:-.052,z:.026,width:.0095,depth:.0145}};
 return{p,width:.16,depth:.16,radiusL,radiusR,radius,baseY,nominalBaseY:baseY,smallCasterLift:0,thickness,gap,topY,topThickness,v6Profile:false,roundV8:true,track:Math.abs(wheels.wheelRight.x-wheels.wheelLeft.x),wheelZ:(wheels.wheelLeft.z+wheels.wheelRight.z)/2,mounts:mounts.map(a=>[...a]),profile:{width:.16,depth:.16,thickness,mounts:mounts.map(a=>[...a])},mechanicalProfile,casterZ:caster.z,caster,motors,wheels,defaults,mechanicalPlacements,issues,servoMount:{x:0,y:baseY+thickness,z:0,adapterHeight:0,mountFace:0,compatible:false},measuredFrom:'ASA round 160 mm authored geometry; SparkFun ROB-12125 CAD; nominal 42×19 D3 wheel and Pololu 953 dimensions'};
}

export function getRoundPlacementOptions(config,slot,layout=getRoundMechanics(config)){
 const l=typeof layout==='function'?getRoundMechanics(config,layout):layout,p=l.p;
 if(l.defaults[slot]){const d=l.defaults[slot];return{slot,kind:'mechanical-mount',correction:true,grid:.001,decks:[{id:'mount',label:'Точки крепления',y:d.mountY}],default:{x:d.x,z:d.z,y:d.y,rotation:d.rotation,deck:'mount'},presets:[{id:'nominal',label:'Штатное крепление',x:d.x,z:d.z,y:d.y,rotation:d.rotation,deck:'mount'}],mountPoints:[[d.x,d.z]],bounds:{minX:d.x-.012,maxX:d.x+.012,minZ:d.z-.012,maxZ:d.z+.012,minY:-.005,maxY:.005}};}
 const upper=p.topPlate?'upper':'base',values={battery:{x:0,z:p.battery==='battery-2x18650'?.031:.034,y:0,rotation:p.battery==='battery-2x18650'?Math.PI/2:0,deck:'base'},controller:{x:0,z:.032,y:0,rotation:-Math.PI/2,deck:upper},driver:{x:0,z:-.037,y:0,rotation:0,deck:'base'},breadboard:{x:0,z:-.018,y:0,rotation:Math.PI/2,deck:upper},sensor:{x:0,z:-.065,y:0,rotation:0,deck:upper},lineSensor:{x:0,z:0,y:-.014,rotation:0,deck:'base'}};
 const d=values[slot];if(!d)return null;
 const presets=[{id:'nominal',label:'Штатные отверстия',...d}];if(slot==='controller')presets.push({id:'usb-opposite',label:'USB в другую сторону',...d,rotation:Math.PI/2});
 return{slot,kind:'component',grid:.001,default:d,presets,decks:[{id:'base',label:'Нижний ярус',y:l.baseY+l.thickness},...(p.topPlate?[{id:'upper',label:'Верхний ярус',y:l.topY+l.topThickness}]:[]),{id:'underside',label:'Под основанием',y:l.baseY}],bounds:{minX:-.060,maxX:.060,minZ:-.066,maxZ:.066,minY:slot==='lineSensor'?-.016:0,maxY:.020}};
}
export function getRoundLinePlacements(count=2){if(typeof count==='object')count=n(count.lineSensorCount,2);const xs=count<2?[0]:count<3?[-.016,.016]:[-.016,0,.016];return xs.map(x=>({x,z:-.037,rotation:0,hole:[x,-.042]}));}

function meshGroup(data){
 const group=new THREE.Group();
 for(const part of data?.parts||[]){const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(part.positions,3));if(part.indices)geometry.setIndex(part.indices);if(part.normals)geometry.setAttribute('normal',new THREE.Float32BufferAttribute(part.normals,3));else geometry.computeVertexNormals();const color=new THREE.Color(part.color||'#b4c2cd');if(color.getHSL({}).l<.07)color.lerp(new THREE.Color('#8291a0'),.28);const material=new THREE.MeshStandardMaterial({color,roughness:.64,metalness:/metal|housing|shaft/i.test(part.name||'')?.42:.04});const mesh=new THREE.Mesh(geometry,material);mesh.name=part.name||'part';mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);}
 if(data?.mountingHoles)group.userData.mountingHoles=structuredClone(data.mountingHoles);
 return group;
}
export function buildRoundPart(spec={}){
 const keys={'chassis-round-160':'plate','topPlate-round-160':'plate','wheel-n20-42':'wheel','mount-n20-round':'clamp','caster-riser-round':'riser','caster-ball':'caster'};
 if(spec.id==='motor-n20'){const group=meshGroup(importedCadModels['sparkfun-n20-12125']);group.userData.shaftCenter=[...shaftDatum];group.userData.source='https://github.com/sparkfun/3D_Models/tree/master/products/12125';group.userData.geometryRole='manufacturer-cad';group.userData.sourceMeshClosed=false;return group;}
 const key=keys[spec.id];if(!key)return null;
 const group=meshGroup(ROUND_V8_MODELS[key]);
 if(key==='caster'){const ball=new THREE.Mesh(new THREE.SphereGeometry(.00635,40,24),new THREE.MeshStandardMaterial({color:'#c6d3dd',metalness:.66,roughness:.28}));ball.position.y=.00635;ball.name='Steel ball Ø12.7';ball.castShadow=true;group.add(ball);}
 group.userData.geometryRole=key==='caster'?'dimension-reconstruction':'authored-fabrication';group.userData.roundV8=true;return group;
}

const hardwareMaterial=new THREE.MeshStandardMaterial({color:'#bac8d6',roughness:.40,metalness:.54});
function cylinder(radius,height,y,segments=24){const m=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,height,segments),hardwareMaterial.clone());m.position.y=y;return m;}
function ring(outer,inner,height,hex=false){const shape=new THREE.Shape();if(hex){const r=outer/(2*Math.cos(Math.PI/6));for(let i=0;i<6;i++){const a=i*Math.PI/3;const x=r*Math.cos(a),z=r*Math.sin(a);if(i)shape.lineTo(x,z);else shape.moveTo(x,z);}shape.closePath();}else shape.absarc(0,0,outer/2,0,Math.PI*2,false);const h=new THREE.Path();h.absarc(0,0,inner/2,0,Math.PI*2,true);shape.holes.push(h);const geo=new THREE.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false,curveSegments:24});geo.rotateX(-Math.PI/2);return new THREE.Mesh(geo,hardwareMaterial.clone());}
function screwDown(diameter,length,headBottom,headHeight){const g=new THREE.Group();g.add(cylinder((diameter<.0025?.0038:.0055)/2,headHeight,headBottom+headHeight/2),cylinder(diameter*.47,length,headBottom-length/2));return g;}
function screwUp(diameter,length,headBottom,headHeight){const g=new THREE.Group();g.add(cylinder((diameter<.0025?.0038:.0055)/2,headHeight,headBottom+headHeight/2),cylinder(diameter*.47,length,headBottom+headHeight+length/2));return g;}

/** motor* groups use robot-local world coordinates. driver* is relative to
 * installed board support; caster* has local X/Z and ground-relative Y. */
export function buildRoundSupports(config={},kind,layout=getRoundMechanics(config)){
 const group=new THREE.Group(),p=layout.p;
 if(kind==='motorMounts'||kind==='motorFasteners'){
  for(const slot of ['motorLeft','motorRight']){const m=layout.motors[slot],yaw=m.rotation,node=new THREE.Group();node.position.set(m.x-m.side*.012*Math.cos(yaw),m.y-.0052,m.z+m.side*.012*Math.sin(yaw));node.rotation.y=yaw;
   if(kind==='motorMounts')node.add(meshGroup(ROUND_V8_MODELS.clamp));
   else if(p.fasteners)for(const z of [-.0115,.0115]){const screw=screwDown(.002,.008,.0162,.0014);screw.position.z=z;node.add(screw);const nut=ring(.004,.002,.0016,true);nut.position.set(0,.0089,z);node.add(nut);}
   group.add(node);
  }
 }else if(kind==='driverFasteners'&&p.fasteners){for(const x of [-.0185,.0185])for(const z of [-.0185,.0185]){const node=new THREE.Group();node.position.set(x,0,z);node.add(screwDown(.003,.016,.0061,.0018));const upper=ring(.006,.0032,.0005);upper.position.y=.0056;const lower=ring(.006,.0032,.0005);lower.position.y=-.0045;const nut=ring(.0055,.003,.0024,true);nut.position.y=-.0069;node.add(upper,lower,nut);group.add(node);}}
 else if(kind==='casterFasteners'&&p.fasteners){for(const x of [-.00735,.00735]){const node=new THREE.Group();node.position.x=x;node.add(screwUp(.002,.025,.010,.0014));const washer=ring(.005,.0022,.0005);washer.position.y=layout.baseY+layout.thickness;const nut=ring(.004,.002,.0016,true);nut.position.y=layout.baseY+layout.thickness+.0005;node.add(washer,nut);group.add(node);}}
 else if(kind==='casterRiser')group.add(meshGroup(ROUND_V8_MODELS.riser));
 return group;
}
export function getRoundFabricationFiles(id){return ROUND_V8_FILES[id]||[];}
