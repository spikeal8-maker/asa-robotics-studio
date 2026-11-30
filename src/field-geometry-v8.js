/** Shared field dimensions and solid profiles. Metres, +Y up, -Z forward. */
export const FIELD_TILE_SIZE = .3;
export const TERRAIN_TYPES = Object.freeze(['ramp','platform','hill']);
export const isTerrainType = type => TERRAIN_TYPES.includes(type);
const n=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const FIELD_OBJECT_DEFAULTS = Object.freeze({
 wall:{width:.8,depth:.11,height:.24,color:'#d0cfc9',label:'Стена',locked:true},
 block:{width:.12,depth:.06,height:.12,color:'#d9b98a',label:'Брусок',mass:.45,locked:false},
 brick:{width:.25,depth:.12,height:.065,color:'#b56f54',label:'Кирпич',mass:3.51,locked:false},
 cup:{width:.102,depth:.072,height:.055,color:'#d9d9ce',label:'Кофейная чашка вверх дном',mass:.18,locked:false},
 book:{width:.17,depth:.24,height:.045,color:'#526793',label:'Книга',mass:.65,locked:false},
 ball:{radius:.025,color:'#f07b68',label:'Мяч',mass:.006,locked:false},
 can:{radius:.033,height:.115,color:'#b8c4ce',label:'Банка',mass:.015,locked:false},
 ramp:{width:.3,depth:.3,height:.03,color:'#f4f4ee',material:'pvc',shellThickness:.002,label:'Заезд / съезд',locked:true},
 platform:{width:.3,depth:.3,height:.03,color:'#f4f4ee',material:'pvc',shellThickness:.002,label:'Подиум',locked:true},
 hill:{width:.3,depth:.3,height:.02,color:'#f4f4ee',material:'pvc',shellThickness:.002,label:'Подъём и спуск',locked:true},
 arch:{width:.3,depth:.08,height:.18,color:'#f4f4ee',material:'pvc',shellThickness:.002,label:'Арка',locked:true},
 zone:{width:.3,depth:.3,height:.002,color:'#95b4e9',label:'Чекпойнт',zoneType:'checkpoint',direction:null,sequence:1},
 'track-straight':{width:.3,depth:.3,height:.002,color:'#fafafa',label:'Прямая · 30 × 30'},
 'track-curve':{width:.3,depth:.3,height:.002,color:'#fafafa',label:'Поворот · 30 × 30'},
 'track-cross':{width:.3,depth:.3,height:.002,color:'#fafafa',label:'Перекрёсток · 30 × 30'},
 'track-tjunction':{width:.3,depth:.3,height:.002,color:'#fafafa',label:'Т-развилка · 30 × 30'},
 'track-diagonal':{width:.3,depth:.3,height:.002,color:'#fafafa',label:'Диагональ · 30 × 30'},
 'track-edge-corner':{width:.3,depth:.3,height:.002,color:'#fafafa',label:'От края к углу · 30 × 30'},
});
export function fieldObjectDimensions(o={}) {
 const scale=clamp(n(o.scale,1),.1,5),d=FIELD_OBJECT_DEFAULTS[o.type]||{width:.3,depth:.3,height:.01};
 const round=o.type==='ball'||o.type==='can',radius=n(o.radius,d.radius??.04),diameter=radius*2;
 return {width:clamp((round?diameter:n(o.width,d.width??.3))*scale,.005,10),depth:clamp((round?diameter:n(o.depth,d.depth??.3))*scale,.005,10),height:clamp((o.type==='ball'?diameter:n(o.height,d.height??.01))*scale,.002,10),radius:clamp(radius*scale,.005,2),scale};
}
export function fieldLocalPoint(x,z,o) {const c=Math.cos(n(o.rotation)),s=Math.sin(n(o.rotation)),dx=x-n(o.x),dz=z-n(o.z);return{x:c*dx-s*dz,z:s*dx+c*dz};}
function section(type,z,d){return type==='platform'?d.height:type==='hill'?d.height*Math.max(0,1-Math.abs(z)/(d.depth/2)):d.height*clamp(.5-z/d.depth,0,1);}
const terrainMeshCache=new WeakMap();
function rotateByQuaternion(v,q){const [x,y,z]=v,[qx,qy,qz,qw]=q,tx=2*(qy*z-qz*y),ty=2*(qz*x-qx*z),tz=2*(qx*y-qy*x);return [x+qw*tx+qy*tz-qz*ty,y+qw*ty+qz*tx-qx*tz,z+qw*tz+qx*ty-qy*tx];}
function terrainPose(o){
 const d=fieldObjectDimensions(o),raw=o.quaternion,valid=Array.isArray(raw)&&raw.length===4&&raw.every(Number.isFinite)&&Math.hypot(...raw)>1e-9;
 if(!valid)return null;const length=Math.hypot(...raw),q=raw.map(v=>v/length);
 const key=[d.width,d.depth,d.height,n(o.x),n(o.z),n(o.y),...q].join(',');let mesh=terrainMeshCache.get(o);if(mesh?.key===key)return mesh;
 const poly=getTerrainPolyhedron(o),cy=n(o.y)+d.height/2,vertices=poly.vertices.map(v=>{const p=rotateByQuaternion([v[0],v[1]-d.height/2,v[2]],q);return[p[0]+n(o.x),p[1]+cy,p[2]+n(o.z)];});
 mesh={key,vertices,faces:poly.faces,bottom:Math.min(...vertices.map(p=>p[1])),minX:Math.min(...vertices.map(p=>p[0])),maxX:Math.max(...vertices.map(p=>p[0])),minZ:Math.min(...vertices.map(p=>p[2])),maxZ:Math.max(...vertices.map(p=>p[2]))};terrainMeshCache.set(o,mesh);return mesh;
}
export function terrainSurfaceAt(o,x,z){
 if(!isTerrainType(o.type))return null;const mesh=terrainPose(o);
 if(mesh){
  if(x<mesh.minX-1e-8||x>mesh.maxX+1e-8||z<mesh.minZ-1e-8||z>mesh.maxZ+1e-8)return null;
  let top=-Infinity,bottom=Infinity;for(const face of mesh.faces)for(let i=1;i<face.length-1;i++){
   const [a,b,c]=[mesh.vertices[face[0]],mesh.vertices[face[i]],mesh.vertices[face[i+1]]],det=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);if(Math.abs(det)<1e-12)continue;
   const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/det,v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/det,w=1-u-v;
   if(u>=-1e-8&&v>=-1e-8&&w>=-1e-8){const height=u*a[1]+v*b[1]+w*c[1];top=Math.max(top,height);bottom=Math.min(bottom,height);}
  }
  return Number.isFinite(top)?{bottom,top}:null;
 }
 const p=fieldLocalPoint(x,z,o),d=fieldObjectDimensions(o);
 if(Math.abs(p.x)>d.width/2+1e-8||Math.abs(p.z)>d.depth/2+1e-8)return null;
 const bottom=n(o.y);return{bottom,top:bottom+section(o.type,p.z,d)};
}
/** referenceY prevents a robot under a raised bridge from jumping onto its roof. */
export function createTerrainSampler(objects=[]){
 const entries=objects.filter(o=>isTerrainType(o.type));
 return (x,z,referenceY=Infinity)=>{let top=0;for(const o of entries){const surface=terrainSurfaceAt(o,x,z);if(surface&&surface.bottom<=referenceY+1e-8)top=Math.max(top,surface.top);}return top;};
}
export function getTerrainPolyhedron(o){
 const {width:w,depth:d,height:h}=fieldObjectDimensions(o);
 if(o.type==='platform')return{vertices:[[-w/2,0,d/2],[w/2,0,d/2],[w/2,0,-d/2],[-w/2,0,-d/2],[-w/2,h,d/2],[w/2,h,d/2],[w/2,h,-d/2],[-w/2,h,-d/2]],faces:[[0,3,2,1],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7]]};
 if(o.type!=='ramp'&&o.type!=='hill')throw Error('Неизвестный тип рельефа: '+o.type);
 const ridge=o.type==='hill'?0:-d/2;
 return{vertices:[[-w/2,0,d/2],[w/2,0,d/2],[w/2,0,-d/2],[-w/2,0,-d/2],[-w/2,h,ridge],[w/2,h,ridge]],faces:[[0,3,2,1],[0,1,5,4],[3,4,5,2],[0,4,3],[1,2,5]]};
}
export function modularRampCourse({x=0,z=0,width=.3,depth=.3,height=.03,y=0}={}){
 return [{...FIELD_OBJECT_DEFAULTS.ramp,id:'module-climb',type:'ramp',x,z:z+depth,width,depth,height,y,rotation:0},{...FIELD_OBJECT_DEFAULTS.platform,id:'module-platform',type:'platform',x,z,width,depth,height,y,rotation:0},{...FIELD_OBJECT_DEFAULTS.ramp,id:'module-descent',type:'ramp',x,z:z-depth,width,depth,height,y,rotation:Math.PI}];
}
export function terrainSlopeDegrees(o){const d=fieldObjectDimensions(o);return o.type==='platform'?0:Math.atan2(d.height,o.type==='hill'?d.depth/2:d.depth)*180/Math.PI;}
export function subdivideFieldLine(input=[],maxStep=.01){
 const points=input.filter(p=>Array.isArray(p)&&p.length>=2&&Number.isFinite(+p[0])&&Number.isFinite(+p[1])).map(p=>[+p[0],+p[1]]),out=[];
 if(!points.length)return out;out.push(points[0]);
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],count=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/maxStep));for(let j=1;j<=count;j++){const t=j/count;out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);}}
 return out;
}
