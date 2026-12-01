/** A drawing observer uses only physical pen history. Authored guide lines and
 * pen targets are deliberately absent from its input. */
export function drawingStrokeBoundsV21(stroke){
  let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity,count=0;
  for(const point of stroke?.points||[])if(Array.isArray(point)&&point.length===3&&point.every(Number.isFinite)){
    minX=Math.min(minX,point[0]);maxX=Math.max(maxX,point[0]);minZ=Math.min(minZ,point[2]);maxZ=Math.max(maxZ,point[2]);count++;
  }
  return count?{minX,minZ,maxX,maxZ,count}:null;
}

export function drawingFrameV21(bounds,aspect=1){
  const valid=bounds.filter(Boolean),minX=valid.length?Math.min(...valid.map(b=>b.minX)):-.12,maxX=valid.length?Math.max(...valid.map(b=>b.maxX)):.12,minZ=valid.length?Math.min(...valid.map(b=>b.minZ)):-.12,maxZ=valid.length?Math.max(...valid.map(b=>b.maxZ)):.12;
  let width=Math.max(.08,maxX-minX)*1.24,depth=Math.max(.08,maxZ-minZ)*1.24;
  if(width/depth<aspect)width=depth*aspect;else depth=width/aspect;
  return {x:(minX+maxX)/2,z:(minZ+maxZ)/2,width,depth,count:valid.reduce((sum,b)=>sum+b.count,0)};
}

export function drawingPreviewKindsV21(state){
  const pen=state.robot?.manipulator?.tool==='pen';
  return (state.layout?.previews?.[state.tab]||['field']).slice(0,2).map((kind,index)=>pen&&kind==='electronics'&&!state.layout?.previewExplicit?.[state.tab]?.[index]?'drawing':kind);
}

export function createDrawingViewV21(container,{state}={}){
  let current=state,active=true,disposed=false,version=-1,source=null,lastSize='',zoom=1,dirty=true;
  const entries=new Map(),host=document.createElement('div');host.className='drawing-observer-v21';
  host.innerHTML='<canvas role="img" aria-label="Рисунок, оставленный пером манипулятора"></canvas><div class="drawing-observer-empty">След пера появится при касании поля</div><div class="drawing-observer-tools"><span data-drawing-scale></span><button type="button" data-drawing-fit aria-label="Показать рисунок целиком">Весь рисунок</button></div>';
  container.append(host);const canvas=host.querySelector('canvas'),ctx=canvas.getContext('2d'),empty=host.querySelector('.drawing-observer-empty'),scaleLabel=host.querySelector('[data-drawing-scale]');
  const fit=()=>{zoom=1;dirty=true;render();};host.querySelector('[data-drawing-fit]').addEventListener('click',fit);
  function updateEntries(){
    const sim=current?.sim||{},strokes=sim.penStrokes||[];
    if(source===strokes&&version===(sim.penStrokeVersion||0))return;
    source=strokes;version=sim.penStrokeVersion||0;dirty=true;
    const ids=new Set(strokes.map(stroke=>stroke.id));for(const id of entries.keys())if(!ids.has(id))entries.delete(id);
    for(const stroke of strokes){
      const old=entries.get(stroke.id),revision=stroke.revision||0,count=stroke.points?.length||0;
      if(old?.source===stroke&&old.revision===revision&&old.count===count)continue;
      const bounds=drawingStrokeBoundsV21(stroke),path=new Path2D();
      let begun=false;for(const point of stroke.points||[])if(Array.isArray(point)&&point.length===3&&point.every(Number.isFinite)){if(begun)path.lineTo(point[0],point[2]);else{path.moveTo(point[0],point[2]);begun=true;}}
      entries.set(stroke.id,{source:stroke,revision,count,bounds,path});
    }
  }
  function render(){
    if(disposed||!active||!ctx)return;updateEntries();
    const w=container.clientWidth,h=container.clientHeight;if(w<2||h<2)return;
    const dpr=Math.min(window.devicePixelRatio||1,1.5),size=[w,h,dpr].join(':');
    if(lastSize!==size){lastSize=size;canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);dirty=true;}
    if(!dirty)return;dirty=false;
    const frame=drawingFrameV21([...entries.values()].map(entry=>entry.bounds),w/h),scale=w/frame.width*zoom;
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);ctx.fillStyle='#fffefb';ctx.fillRect(0,0,w,h);
    ctx.strokeStyle='#e7e4dc';ctx.lineWidth=1;ctx.strokeRect(9.5,9.5,w-19,h-19);
    ctx.translate(w/2-scale*frame.x,h/2-scale*frame.z);ctx.scale(scale,scale);ctx.lineCap='round';ctx.lineJoin='round';
    for(const {source:stroke,path,bounds} of entries.values()){
      if(!bounds)continue;ctx.strokeStyle=/^#[0-9a-f]{6}$/i.test(stroke.color||'')?stroke.color:'#4264d5';ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=Math.max(.00025,Math.min(.005,Number(stroke.width)||.002));
      if(bounds.count===1){ctx.beginPath();ctx.arc(bounds.minX,bounds.minZ,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();}else ctx.stroke(path);
    }
    empty.hidden=frame.count>0;scaleLabel.textContent=frame.count?'Ширина '+Math.round(frame.width/zoom*100)+' см':'Реальный след пера';
  }
  const resize=()=>{dirty=true;render();},observer=new ResizeObserver(resize);observer.observe(container);render();
  return {setState(value){current=value;render();},setActive(value){active=!!value;if(active)render();},resize,fit,zoom(direction){zoom=Math.max(.5,Math.min(8,zoom*(direction>0?1.2:1/1.2)));dirty=true;render();},dispose(){disposed=true;observer.disconnect();entries.clear();host.remove();}};
}
