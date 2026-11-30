import * as THREE from 'three';

/** Page edges are a quiet texture on one solid. Thin, separately outlined
 * boxes looked like five dark shelves in a small catalogue card. */
function pageTexture(height){
  const size=128,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const fibre=Math.sin(x*12.9898+y*78.233)*43758.5453,grain=fibre-Math.floor(fibre)-.5;
    const line=Math.sin(y/size*height/.00032*Math.PI*2),shade=1+grain*.012+line*.012,i=(y*size+x)*4;
    data[i]=Math.round(238*shade);data[i+1]=Math.round(234*shade);data[i+2]=Math.round(221*shade);data[i+3]=255;
  }
  const texture=new THREE.DataTexture(data,size,size);texture.colorSpace=THREE.SRGBColorSpace;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.userData.cpuMipmaps=true;texture.needsUpdate=true;return texture;
}

function coverTexture(def,color,spine=false){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=spine?128:768;
  const ctx=canvas.getContext('2d');if(!ctx)return null;
  const {width:w,height:h}=canvas,title=String(def.bookTitle||def.label||'КНИГА').slice(0,64);
  ctx.fillStyle=color;ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#00000018';ctx.fillRect(0,0,spine?0:28,h);
  ctx.strokeStyle='#e6dcc288';ctx.lineWidth=2;ctx.strokeRect(spine?14:42,spine?14:48,w-(spine?28:76),h-(spine?28:96));
  ctx.fillStyle='#f4eedf';ctx.textAlign='center';ctx.textBaseline='middle';
  if(spine){ctx.font='bold 32px Georgia, serif';ctx.fillText(title,w/2,h/2,w*.88);}
  else{
    const words=title.split(/\s+/).slice(0,4),lineHeight=62;
    ctx.font='bold 48px Georgia, serif';
    words.forEach((word,index)=>ctx.fillText(word,w/2+8,h*.43+(index-(words.length-1)/2)*lineHeight,w*.78));
    ctx.strokeStyle='#e6dcc2';ctx.beginPath();ctx.moveTo(w*.36,h*.68);ctx.lineTo(w*.68,h*.68);ctx.stroke();
    if(/ОЖЕГОВ/i.test(title)){ctx.font='22px Georgia, serif';ctx.fillText('РУССКИЙ ЯЗЫК',w/2+8,h*.77,w*.76);}
  }
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;texture.userData.cpuMipmaps=true;return texture;
}

/** Visual binding only. Declared width, depth, height, mass and the collision
 * box remain the caller's authored values; no book data is rewritten. */
export function createFieldBookModelV20(def,dimensions,coverMaterial){
  const {width,height,depth}=dimensions,group=new THREE.Group();group.name='bound-book';
  const cover=Math.min(.003,height*.12,width*.1,depth*.08),inset=Math.min(.002,width*.04,depth*.04);
  const solid=(name,w,h,d,mat,x,y,z)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);mesh.name=name;mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);return mesh;};
  const pages=new THREE.MeshStandardMaterial({color:'#ffffff',map:pageTexture(height-cover*2),roughness:.96});
  const pageBlock=solid('book-page-block',width-cover-inset,height-cover*2,depth-inset*2,pages,(cover-inset)/2,height/2,0);pageBlock.userData.noFeatureEdges=true;
  solid('book-back-cover',width,cover,depth,coverMaterial,0,cover/2,0);
  solid('book-front-cover',width,cover,depth,coverMaterial,0,height-cover/2,0);
  solid('book-spine',cover,height,depth,coverMaterial,-width/2+cover/2,height/2,0);
  const color=coverMaterial.userData.surfaceColor||def.color||'#4e6384';
  const label=(name,map,w,h)=>{const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshStandardMaterial({color:map?'#ffffff':color,map,roughness:.88}));mesh.name=name;mesh.userData.noFeatureEdges=true;mesh.userData.noPick=true;mesh.raycast=()=>{};group.add(mesh);return mesh;};
  const front=label('book-cover-title',coverTexture(def,color),Math.max(width*.8,width-inset*2),Math.max(depth*.8,depth-inset*2));front.rotation.x=-Math.PI/2;front.position.y=height+.000025;
  const spine=label('book-spine-title',coverTexture(def,color,true),depth*.88,height*.72);spine.rotation.y=-Math.PI/2;spine.position.set(-width/2-.000025,height/2,0);
  return group;
}
