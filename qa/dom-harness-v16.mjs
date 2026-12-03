export function fakeDom(){
  const keys=['document','window','ResizeObserver','IntersectionObserver','requestAnimationFrame','cancelAnimationFrame'],before=new Map(keys.map(k=>[k,{own:Object.hasOwn(globalThis,k),value:globalThis[k]}]));
  const frames=new Map(),resizes=[],intersections=[];let serial=0,now=0,doc;
  class Node{
    constructor(){this.style={};this.dataset={};this.attrs={};this.events=new Map();this.children=[];this.clientWidth=280;this.clientHeight=220;this.width=1;this.height=1;this.putCount=0;this.classList={add(){},remove(){},toggle(){}};this.ownerDocument=doc;}
    setAttribute(k,v){this.attrs[k]=v;}getAttribute(k){return this.attrs[k];}
    appendChild(node){this.children.push(node);node.parent=this;return node;}remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
    addEventListener(k,fn){if(!this.events.has(k))this.events.set(k,new Set());this.events.get(k).add(fn);}removeEventListener(k,fn){this.events.get(k)?.delete(fn);}
    getRootNode(){return doc;}getBoundingClientRect(){return{left:0,top:0,width:this.clientWidth,height:this.clientHeight,right:this.clientWidth,bottom:this.clientHeight};}
    querySelector(){return null;}querySelectorAll(){return [];}setPointerCapture(){}releasePointerCapture(){}hasPointerCapture(){return false;}
    getContext(type){if(type!=='2d')return null;const node=this;return{createImageData:(w,h)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}),putImageData(image){node.image=image.data.slice();node.putCount++;},createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}}),fillRect(){},clearRect(){},beginPath(){},arc(){},fill(){},stroke(){},moveTo(){},lineTo(){},drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(node.width*node.height*4)})};}
  }
  doc=new Node();doc.hidden=false;doc.createElement=()=>new Node();const window=new Node();window.devicePixelRatio=1;
  Object.assign(globalThis,{document:doc,window,requestAnimationFrame:fn=>{const id=++serial;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),ResizeObserver:class{constructor(fn){this.fn=fn;resizes.push(this);}observe(){}disconnect(){this.disconnected=true;}},IntersectionObserver:class{constructor(fn){this.fn=fn;intersections.push(this);}observe(){}disconnect(){this.disconnected=true;}}});
  return{Node,frames,resizes,intersections,doc,now:()=>now,step(){now+=160;const work=[...frames.values()];frames.clear();work.forEach(fn=>fn(now));},restore(){for(const[k,v]of before){if(v.own)globalThis[k]=v.value;else delete globalThis[k];}}};
}
