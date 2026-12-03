/** A presentation of the active source, never an editor or a saved draft. */
import {normalizeProgramV14,templateProgramV19} from './program-runtime-v14.js';
import {programCodeKeyV17,PROGRAM_CODE_FONTS_V24} from './program-ui-state-v17.js';
import {tokenizeProgramSourceV18} from './program-text-editor-v18.js';
import {generateStudioEditorSourceV29,getPreparedSourceProgramV17} from './program-source-runtime-v17.js';
import {programToScratchStateV15} from './program-scratch-adapter-v15.js';
import {programSensorCapabilitiesV20} from './manipulator-inputs-v20.js';
import {injectScratchWorkspaceV29,disposeScratchWorkspaceV29} from './scratch-lifecycle-v29.js';

let nativePromise;
function nativeLibrary(){
 return nativePromise??=Promise.all([
  import('scratch-blocks'),import('./scratch-workspace-v15.js'),
  import('../assets/asa-lab-v15/source/arduino-block-ui.ts'),import('./scratch-media-v15.js'),
  import('./program-student-policy-v17.js')
 ]).then(([S,definitions,appearance,media,policy])=>({S,...definitions,...appearance,...media,...policy}));
}
const escape=text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const robotPresentationKey=robot=>JSON.stringify([robot.manipulator?.kind,robot.manipulator?.profile,robot.manipulator?.tool,robot.manipulator?.sensors,robot.parts?.sensor,robot.parts?.lineSensor,robot.lineSensorCount,robot.inputs,robot.sensorLayoutV27||null]);

export function programObserverSourceV29(state){
 const program=normalizeProgramV14(state?.program||{}),robot=state?.robot||{};
 const workspace=program.workspace||templateProgramV19(robot.manipulator?'empty':program.pattern,program.control,program);
 if(program.mode==='blocks')return {mode:'blocks',control:program.control,workspace,layout:program.editorLayout};
 const key=programCodeKeyV17(program,robot),draft=program.codeDrafts[key];
 const prepared=state.sim?.running||state.sim?.paused?getPreparedSourceProgramV17(state):null;
 const source=draft?.text??(program.textStartMode==='blank'?'':prepared?.language===program.mode?prepared.source:generateStudioEditorSourceV29({...program,workspace},robot,program.mode));
 return {mode:program.mode,control:program.control,key,source,layout:program.editorLayout};
}

export function createProgramObserverV29(container,initialState,options={}){
 if(!container)throw Error('Для просмотра программы нужен контейнер.');
 const document=container.ownerDocument;
 let state=initialState,disposed=false,active=options.active!==false,visible=true,frame=0,native=null,workspace=null,releaseClipboard=null;
 let loading=null,documentDirty=true,fitDirty=true,highlightDirty=true,lastInputs=[],lastNativeKey='',lastTextKey='',lastHighlight=null,lastErrorLine=0;
 let renders=0,nativeLoads=0,textRenders=0,fitCount=0,lastFit=null;
 container.classList.add('program-observer-v29');
 container.innerHTML='<div class="po-blocks" role="region" aria-label="Блоки, только просмотр" tabindex="0"><p class="po-loading" role="status">Загрузка блоков…</p></div><div class="po-source" role="region" aria-label="Текст программы, только просмотр" tabindex="0" hidden><div class="po-source-content"><pre class="po-line-numbers" aria-hidden="true"></pre><pre class="po-code"></pre></div></div><p class="po-error" role="status" hidden></p>';
 const blocksHost=container.querySelector('.po-blocks'),sourceHost=container.querySelector('.po-source'),code=container.querySelector('.po-code'),numbers=container.querySelector('.po-line-numbers'),errorHost=container.querySelector('.po-error');
 const canPresent=()=>!disposed&&active&&visible&&!document.hidden;
 function cancelFrame(){if(frame)cancelAnimationFrame(frame);frame=0;}
 function schedule(){if(canPresent()&&!frame)frame=requestAnimationFrame(present);}
 function releaseNative(){releaseClipboard?.();releaseClipboard=null;if(workspace)disposeScratchWorkspaceV29(native.S,workspace);workspace=null;lastNativeKey='';lastHighlight=null;}
 function showError(error){if(disposed)return;releaseNative();blocksHost.hidden=true;sourceHost.hidden=true;errorHost.hidden=false;errorHost.textContent='Не удалось показать программу: '+(error?.message||String(error));options.onError?.(error);}
 function inputSignature(){
  const p=state?.program||{},r=state?.robot||{},draft=p.codeDrafts?.[programCodeKeyV17(p,r)];
  return [p.mode,p.control,p.workspace,p.workspaces,p.pattern,p.speed,p.threshold,p.turn,p.avoid,p.textStartMode,draft?.text,p.editorLayout?.codeFontSize,p.editorLayout?.codeFont,
   robotPresentationKey(r),!!state?.sim?.running,!!state?.sim?.paused];
 }
 function observeChange(){
  const next=inputSignature();if(next.some((value,index)=>value!==lastInputs[index])){lastInputs=next;documentDirty=true;fitDirty=true;}
  const runtime=state?.sim?.programRuntime,id=state?.sim?.running||state?.sim?.paused?runtime?.activeId||null:null;
  const diagnostic=runtime?.error?(runtime.diagnostics||[]).find(item=>Number.isInteger(item.line)&&item.line>0):null,errorLine=diagnostic?.line||0;
  if(id!==lastHighlight||errorLine!==lastErrorLine)highlightDirty=true;
  if(documentDirty||fitDirty||highlightDirty)schedule();
 }
 function comments(){
  if(!workspace)return [];
  return [...workspace.getTopComments(false),...workspace.getAllBlocks(false).flatMap(block=>block.getIcons().map(icon=>icon.getBubble?.()).filter(Boolean))];
 }
 function protectComments(){
  // Pinned Scratch comments are separate native bubble widgets; unlike fields
  // they do not inherit workspace.readOnly. Configure only this view's copies.
  for(const comment of comments()){comment.setEditable?.(false);comment.setMovable?.(false);comment.setDeletable?.(false);if(comment.isMovable)comment.isMovable=()=>false;}
 }
 function fitBlocks(){
  if(!workspace||!canPresent()||blocksHost.hidden)return;
  const width=blocksHost.clientWidth,height=blocksHost.clientHeight;if(width<2||height<2)return;
  const {S}=native;S.svgResize(workspace);
  const bounds=workspace.getBlocksBoundingBox();
  for(const comment of comments()){
   const point=comment.getRelativeToSurfaceXY?.(),size=comment.getSize?.();
   if(point&&size&&[point.x,point.y,size.width,size.height].every(Number.isFinite)){bounds.left=Math.min(bounds.left,point.x);bounds.right=Math.max(bounds.right,point.x+size.width);bounds.top=Math.min(bounds.top,point.y);bounds.bottom=Math.max(bounds.bottom,point.y+size.height);}
  }
  const blockWidth=Math.max(1,bounds.right-bounds.left),blockHeight=Math.max(1,bounds.bottom-bounds.top);
  const scale=Math.max(.0001,Math.min(.85,Math.max(1,width-24)/blockWidth,Math.max(1,height-24)/blockHeight));
  // There are no flyout/zoom controls in this workspace. Native setScale()
  // hides the page-global field widget, including an unfinished edit in a
  // different workspace. Set this view's scale/transform without that action.
  workspace.scale=scale;workspace.grid?.update(scale);S.svgResize(workspace);
  // A read-only view has no scrollbars. Native scroll() clamps the viewport to
  // zero in that configuration, clipping authored blocks at negative/far-away
  // coordinates. Translate only this presentation canvas; never move blocks.
  workspace.scrollX=width/2-(bounds.left+bounds.right)*workspace.scale/2;
  workspace.scrollY=height/2-(bounds.top+bounds.bottom)*workspace.scale/2;
  workspace.translate(workspace.scrollX,workspace.scrollY);
  lastFit={width,height,scale:workspace.scale,bounds:{left:bounds.left,right:bounds.right,top:bounds.top,bottom:bounds.bottom},scroll:[workspace.scrollX,workspace.scrollY]};fitCount++;fitDirty=false;
 }
 function replaceMedia(){
  for(const image of blocksHost.querySelectorAll('image')){
   const href=image.getAttribute('href')||image.getAttributeNS('http://www.w3.org/1999/xlink','href')||'';
   for(const [name,url] of Object.entries(native.SCRATCH_MEDIA))if(href.endsWith(name)){image.setAttribute('href',url);image.setAttributeNS('http://www.w3.org/1999/xlink','xlink:href',url);break;}
  }
 }
 function ensureWorkspace(){
  if(workspace)return;
  const {S,registerRobotScratchBlocksV15,ARDUINO_SCRATCH_THEME,ARDUINO_WORKSPACE_PLUGINS}=native;
  registerRobotScratchBlocksV15();blocksHost.replaceChildren();
  const previousMain=S.getMainWorkspace();
  try{workspace=injectScratchWorkspaceV29(S,blocksHost,{readOnly:true,media:'data:,',toolbox:null,trashcan:false,sounds:false,scratchTheme:S.ScratchBlocksTheme.CLASSIC,theme:ARDUINO_SCRATCH_THEME,plugins:ARDUINO_WORKSPACE_PLUGINS,
   scrollbars:false,zoom:{controls:false,wheel:false,startScale:.7,minScale:.0001,maxScale:1.5},move:{scrollbars:false,drag:false,wheel:false}});}
  finally{if(previousMain&&S.Workspace.getById(previousMain.id))S.common.setMainWorkspace(previousMain);}
  releaseClipboard=native.installStudentClipboardPolicyV17(S,workspace);
 }
 function loadBlocks(snapshot){
  ensureWorkspace();const {S}=native,robot=state?.robot||{};
  workspace.asaRobotV20=robot;workspace.asaCapabilitiesV20=programSensorCapabilitiesV20(robot);workspace.asaRobotKindV19=robot.manipulator?.kind||'';workspace.asaControlV19=snapshot.control;
  const key=JSON.stringify([snapshot.control,robotPresentationKey(robot),snapshot.workspace.scratch||snapshot.workspace]);
  if(key!==lastNativeKey){
   const stateCopy=programToScratchStateV15(snapshot.workspace,snapshot.control);
   S.Events.disable();try{S.serialization.workspaces.load(stateCopy,workspace);protectComments();workspace.clearUndo();}finally{S.Events.enable();}
   lastNativeKey=key;nativeLoads++;lastHighlight=null;fitDirty=true;highlightDirty=true;replaceMedia();
   // Native queued SVG measurements finish independently of the source model.
   Promise.resolve(S.renderManagement.finishQueuedRenders()).then(()=>{if(canPresent()&&workspace){fitDirty=true;schedule();}}).catch(showError);
  }
 }
 function renderText(snapshot){
  const font=PROGRAM_CODE_FONTS_V24.find(item=>item.id===snapshot.layout.codeFont)||PROGRAM_CODE_FONTS_V24[0];
  container.style.setProperty('--po-code-font',font.family);container.style.setProperty('--po-code-size',snapshot.layout.codeFontSize+'px');
  sourceHost.setAttribute('aria-label',(snapshot.mode==='python'?'Python':'C++')+', только просмотр');
  const key=snapshot.mode+'\0'+snapshot.key+'\0'+snapshot.source;
  if(key===lastTextKey)return;
  const sameSource=sourceHost.dataset.sourceKey===snapshot.key,top=sameSource?sourceHost.scrollTop:0,left=sameSource?sourceHost.scrollLeft:0;
  const lines=tokenizeProgramSourceV18(snapshot.source,snapshot.mode);
  code.innerHTML=lines.map((tokens,index)=>'<span class="po-code-line" data-line="'+(index+1)+'">'+tokens.map(token=>'<span class="po-token-'+escape(token.kind)+'">'+escape(token.text)+'</span>').join('')+'</span>').join('\n');
  numbers.textContent=lines.map((_,index)=>index+1).join('\n');sourceHost.dataset.sourceKey=snapshot.key;sourceHost.scrollTop=top;sourceHost.scrollLeft=left;lastTextKey=key;textRenders++;
 }
 function updateHighlight(){
  const runtime=state?.sim?.programRuntime,id=state?.sim?.running||state?.sim?.paused?runtime?.activeId||null:null;
  if(workspace&&id!==lastHighlight)workspace.highlightBlock(id&&workspace.getBlockById(id)?id:null);
  lastHighlight=id;
  const line=runtime?.error?(runtime.diagnostics||[]).find(item=>Number.isInteger(item.line)&&item.line>0)?.line||0:0;
  if(line!==lastErrorLine||documentDirty){for(const node of code.querySelectorAll('.is-error'))node.classList.remove('is-error');code.querySelector('[data-line="'+line+'"]')?.classList.add('is-error');}
  lastErrorLine=line;highlightDirty=false;
 }
 function present(){
  frame=0;if(!canPresent()||container.clientWidth<2||container.clientHeight<2)return;
  try{
   if(documentDirty){
    const snapshot=programObserverSourceV29(state);errorHost.hidden=true;blocksHost.hidden=snapshot.mode!=='blocks';sourceHost.hidden=snapshot.mode==='blocks';
    if(snapshot.mode==='blocks'){
     if(!native){if(!loading)loading=nativeLibrary().then(value=>{loading=null;if(disposed)return;native=value;schedule();}).catch(error=>{loading=null;showError(error);});return;}
     loadBlocks(snapshot);
    }else renderText(snapshot);
   }
   if(fitDirty&&!blocksHost.hidden)fitBlocks();else if(blocksHost.hidden)fitDirty=false;
   if(highlightDirty||documentDirty)updateHighlight();documentDirty=false;renders++;
  }catch(error){documentDirty=false;fitDirty=false;highlightDirty=false;showError(error);}
 }
 function setState(next){if(disposed)return;if(next)state=next;if(canPresent())observeChange();else documentDirty=true;}
 function setActive(value){if(disposed)return;active=!!value;if(!active){cancelFrame();return;}documentDirty=true;fitDirty=true;observeChange();}
 function resize(){if(disposed)return;fitDirty=true;schedule();}
 function visibility(){if(document.hidden)cancelFrame();else{documentDirty=true;fitDirty=true;schedule();}}
 function keyboard(event){if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown',' ','Delete','Backspace'].includes(event.key)){event.stopPropagation();if(event.key==='Delete'||event.key==='Backspace')event.preventDefault();}}
 container.addEventListener('keydown',keyboard);container.addEventListener('keyup',keyboard);document.addEventListener('visibilitychange',visibility);
 const resizeObserver=globalThis.ResizeObserver?new ResizeObserver(resize):null;resizeObserver?.observe(container);
 const intersectionObserver=globalThis.IntersectionObserver?new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting!==false;if(visible){documentDirty=true;fitDirty=true;schedule();}else cancelFrame();}):null;intersectionObserver?.observe(container);
 setState(state);
 return {readOnly:true,setState,setActive,resize,fit:resize,flush:()=>true,
  getRenderStats:()=>({readOnly:true,mode:state?.program?.mode||'blocks',active:canPresent(),renders,nativeLoads,textRenders,fitCount,fit:lastFit,workspaceId:workspace?.id||null,blocks:workspace?.getAllBlocks(false).length||0}),
  dispose(){if(disposed)return;disposed=true;cancelFrame();releaseNative();resizeObserver?.disconnect();intersectionObserver?.disconnect();document.removeEventListener('visibilitychange',visibility);container.removeEventListener('keydown',keyboard);container.removeEventListener('keyup',keyboard);container.replaceChildren();container.classList.remove('program-observer-v29');container.style.removeProperty('--po-code-font');container.style.removeProperty('--po-code-size');}
 };
}
