import {JSDOM} from 'jsdom';

// Scratch's real WorkspaceSvg, flyout, renderer, events and scale methods run.
// JSDOM lacks layout/SVG geometry; these boundary doubles do not test browser
// painting or hit-testing. The release browser journey covers those separately.
export function scratchDomHarnessV17(css,{width=320,height=430}={}){
  const dom=new JSDOM('<div id="editor"></div>',{pretendToBeVisual:true,url:'https://studio.invalid/'}),window=dom.window,document=window.document;
  const keys=['window','document','Element','HTMLElement','SVGElement','SVGSVGElement','Node','MutationObserver','DOMParser','XMLSerializer','navigator','Event','MouseEvent','KeyboardEvent','getComputedStyle','requestAnimationFrame','cancelAnimationFrame','ResizeObserver'];
  const previous=Object.fromEntries(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  for(const key of keys.slice(0,14))Object.defineProperty(globalThis,key,{value:key==='window'?window:key==='document'?document:window[key],writable:true,configurable:true});
  Object.defineProperty(globalThis,'getComputedStyle',{value:window.getComputedStyle.bind(window),writable:true,configurable:true});
  let frameId=0;const frames=new Map();
  globalThis.requestAnimationFrame=callback=>{frames.set(++frameId,callback);return frameId;};
  globalThis.cancelAnimationFrame=id=>frames.delete(id);
  globalThis.ResizeObserver=class {observe(){}disconnect(){}};
  window.HTMLCanvasElement.prototype.getContext=()=>({measureText:text=>({width:String(text).length*7})});
  const matrix=()=>({a:1,b:0,c:0,d:1,e:0,f:0,inverse(){return this;},multiply(){return this;},translate(){return this;},scale(){return this;}});
  window.SVGElement.prototype.getBBox=function(){return {x:0,y:0,width:Math.max(20,(this.textContent||'').length*7),height:20};};
  window.SVGElement.prototype.getScreenCTM=matrix;window.SVGElement.prototype.getCTM=matrix;
  window.SVGSVGElement.prototype.createSVGPoint=()=>({x:0,y:0,matrixTransform(){return this;}});
  window.SVGSVGElement.prototype.createSVGMatrix=matrix;
  const container=document.querySelector('#editor');
  const hostWidth=()=>width-(parseFloat(container.style.getPropertyValue('--ps-category-width'))||56)-6;
  Object.defineProperty(window.HTMLElement.prototype,'clientWidth',{get(){return this.closest('.ps-scratch')?hostWidth():width;},configurable:true});
  Object.defineProperty(window.HTMLElement.prototype,'clientHeight',{get:()=>height,configurable:true});
  window.Element.prototype.getBoundingClientRect=function(){const w=this.clientWidth||hostWidth();return {x:0,y:0,left:0,top:0,right:w,bottom:height,width:w,height};};
  const style=document.createElement('style');style.textContent=css;document.head.append(style);
  return {
    dom,window,document,container,setWidth(value){width=value;},
    async frames(count=5){for(let n=0;n<count;n++){await new Promise(resolve=>setTimeout(resolve,5));const pending=[...frames.values()];frames.clear();for(const callback of pending)callback(performance.now());await new Promise(resolve=>setTimeout(resolve,5));}},
    dispose(){frames.clear();window.close();for(const [key,descriptor]of Object.entries(previous))if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}
  };
}
