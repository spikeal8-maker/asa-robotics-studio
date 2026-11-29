import * as THREE from 'three';
import {buildFieldAnnotation} from '../src/scene.js';
import {createFieldZoneDecal} from '../src/field-feedback-v12.js';

const geometry=g=>({positions:Array.from(g.attributes.position.array),indices:g.index?Array.from(g.index.array):null,uv:g.attributes.uv?Array.from(g.attributes.uv.array):null});
const floor=new THREE.PlaneGeometry(6,6);floor.rotateX(-Math.PI/2);
const points=Array.from({length:241},(_,i)=>{const t=i/240*Math.PI*2;return[Math.cos(t)*1.6,Math.sin(t)*1.15];});
const ribbon=buildFieldAnnotation({id:'depth-regression',points,width:.035,color:'#242b35'},{objects:[]});
const zone=createFieldZoneDecal({zoneType:'checkpoint',sequence:12,width:.3,depth:.3,color:'#5579cf'});
const label=zone.getObjectByName('zone-sequence-number'),outline=zone.userData.zoneOutline;
zone.updateMatrixWorld(true);
const meshData=node=>({...geometry(node.geometry.clone().applyMatrix4(node.matrixWorld)),color:node.material.color.getRGB(new THREE.Color(),THREE.SRGBColorSpace).toArray(),order:node.renderOrder,depthWrite:node.material.depthWrite,polygonOffset:node.material.polygonOffset,factor:node.material.polygonOffsetFactor,units:node.material.polygonOffsetUnits,texture:node.material.map?{width:node.material.map.image.width,height:node.material.map.image.height,data:Buffer.from(node.material.map.image.data).toString('base64')}:null});
const views=[{name:'top',position:[0,5,0],up:[0,0,-1]},{name:'oblique',position:[3.5,3.5,4.5]},{name:'low',position:[2,.65,4.8]},{name:'far',position:[7,6,8]}].map(v=>{const c=new THREE.PerspectiveCamera(42,800/600,.025,80);c.position.fromArray(v.position);if(v.up)c.up.fromArray(v.up);c.lookAt(0,0,0);c.updateMatrixWorld(true);return{name:v.name,matrix:new THREE.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse).toArray()};});
const body=new THREE.BoxGeometry(.36,.025,.36);body.translate(0,.0125,0);
console.log(JSON.stringify({floor:geometry(floor),ribbon:meshData(ribbon),label:meshData(label),outline:meshData(outline),body:geometry(body),views}));
