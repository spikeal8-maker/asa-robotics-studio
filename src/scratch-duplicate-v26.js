/** Internal fragment duplication uses the pinned native Scratch serializer,
 * ID stripping, dragger, connection preview and undo events. Pending copies are not
 * authored changes: only placement publishes their create/move event group. */
import {ROBOT_LIFECYCLE_TYPES_V16} from './program-simple-v16.js';

const libraries=new WeakMap();
const label='Дублировать фрагмент';
const explanation='Выбранный блок, вложенные блоки и продолжение. Переместите копию и нажмите для размещения. Стрелки — перемещение, Enter — разместить, Escape — отменить.';

function registerMenu(S){
  if(libraries.has(S))return libraries.get(S);
  const registry=S.ContextMenuRegistry.registry,original=registry.getItem('blockDuplicate'),controllers=new WeakMap(),managed=new WeakSet();
  if(!original)throw new Error('В Scratch отсутствует действие дублирования блока.');
  registry.unregister(original.id);
  registry.register({...original,
    displayText(scope){
      const controller=controllers.get(scope.block?.workspace||scope.workspace);
      if(!controller)return typeof original.displayText==='function'?original.displayText(scope):original.displayText;
      const text=controller.document.createElement('span');text.textContent=label;text.title=explanation;return text;
    },
    preconditionFn(scope,event){
      if(scope.block?.isDeadOrDying())return 'hidden';
      const ws=scope.block?.workspace||scope.workspace,controller=controllers.get(ws);
      if(managed.has(ws)&&!controller)return 'hidden';
      if(!controller)return original.preconditionFn(scope,event);
      if(!controller.canDuplicate(scope.block))return 'hidden';
      return original.preconditionFn(scope,event);
    },
    callback(scope,...args){
      if(scope.block?.isDeadOrDying())return false;
      const ws=scope.block?.workspace||scope.workspace,controller=controllers.get(ws);
      if(managed.has(ws)&&!controller)return false;
      if(controller)return controller.begin(scope.block,...args);
      return original.callback(scope,...args);
    }
  });
  const entry={controllers,managed,original};libraries.set(S,entry);return entry;
}

export function installScratchDuplicationV26(S,workspace,{host,beforeStart,afterPlace,onError}={}){
  const document=host.ownerDocument,window=document.defaultView,{controllers,managed,original}=registerMenu(S);
  controllers.get(workspace)?.dispose();
  let pending=null,ending=false,disposed=false,notice=null,noticeTimer=0;
  // Native previews and neighbour bumping consult this public workspace
  // state. This placement owns a drag without manufacturing private Gesture
  // fields; all ordinary native gestures still delegate to the original.
  const nativeIsDragging=workspace.isDragging;
  const isDragging=function(){return !!pending||ending||nativeIsDragging.call(this);};
  workspace.isDragging=isDragging;
  const settling=new Set();
  const coordinate=(x,y)=>new S.utils.Coordinate(x,y);
  const grouped=(group,fn)=>{const previous=S.Events.getGroup();S.Events.setGroup(group);try{return fn();}finally{S.Events.setGroup(previous||false);}};
  const silent=fn=>{S.Events.disable();try{return fn();}finally{S.Events.enable();}};
  function canDuplicate(block){
    return !disposed&&!pending&&!workspace.isReadOnly()&&block?.workspace===workspace&&!block.isDeadOrDying()&&!block.isInFlyout&&!block.isShadow()&&!ROBOT_LIFECYCLE_TYPES_V16.includes(block.type)&&block.isDeletable()&&block.isMovable();
  }
  function pointOf(event){return Number.isFinite(event?.clientX)&&Number.isFinite(event?.clientY)?coordinate(event.clientX,event.clientY):null;}
  function pointerEvent(point,source,type='pointermove'){
    const EventClass=window.PointerEvent||window.MouseEvent;
    return new EventClass(type,{bubbles:true,cancelable:true,clientX:point.x,clientY:point.y,pointerId:source?.pointerId??1,pointerType:source?.pointerType||'mouse',button:0,buttons:source?.buttons||0});
  }
  function inside(point){if(!point)return false;const rect=host.getBoundingClientRect();return point.x>=rect.left&&point.x<=rect.right&&point.y>=rect.top&&point.y<=rect.bottom;}
  function controls(target){return target?.closest?.('.blocklyFlyout,.blocklyToolboxDiv,.blocklyScrollbarHorizontal,.blocklyScrollbarVertical,.blocklyZoom,.blocklyTrash,button,input,textarea,select');}
  function consume(event){event.preventDefault();event.stopImmediatePropagation();}
  function move(point,event){
    const token=pending;if(!token)return;
    token.point=point;token.event=pointerEvent(point,event);
    // Derive coordinates from the native current viewport on every move, so
    // zoom and scrolling do not leave the copy detached from the pointer.
    const desired=S.utils.svgMath.screenToWsCoordinates(workspace,coordinate(point.x+12,point.y+12));
    const delta=coordinate((desired.x-token.start.x)*workspace.scale,(desired.y-token.start.y)*workspace.scale);
    grouped(token.group,()=>silent(()=>token.dragger.onDrag(token.event,delta)));
  }
  function clearNotice(){window.clearTimeout(noticeTimer);noticeTimer=0;notice?.remove();notice=null;}
  function restoreIcons(token){for(const restore of token.restoreIcons)restore();token.restoreIcons.length=0;settling.delete(token);}
  function unbind(token,keepBanner=false){
    for(const name of ['pointermove','pointerdown','pointerup','pointercancel'])document.removeEventListener(name,pointer,true);
    document.removeEventListener('keydown',placementKey,true);document.removeEventListener('visibilitychange',visibility);
    window.removeEventListener('blur',blur);if(!keepBanner)token.banner.remove();
  }
  function cancel(reason='Дублирование отменено. Возврат к исходному фрагменту.'){
    const token=pending;if(!token)return false;
    pending=null;unbind(token,!disposed);
    ending=true;
    try{grouped(token.group,()=>silent(()=>{
      if(!token.block.isDeadOrDying()){
        token.block.revertDrag();token.dragger.onDragEnd(token.event);
        if(!token.block.isDeadOrDying())token.block.dispose(false);
      }
    }));}finally{ending=false;}
    restoreIcons(token);
    clearNotice();
    if(!disposed){notice=token.banner;notice.textContent=typeof reason==='string'?reason:'Дублирование отменено. Возврат к исходному фрагменту.';noticeTimer=window.setTimeout(clearNotice,2400);}
    if(!disposed&&workspace.getBlockById(token.originalId))workspace.getBlockById(token.originalId).select();
    return true;
  }
  function place(){
    const token=pending;if(!token)return false;
    pending=null;unbind(token);
    ending=true;
    try{
      grouped(token.group,()=>{
        S.Events.fire(token.createEvent);
        token.dragger.onDragEnd(token.event);
      });
      settling.add(token);
      S.renderManagement.finishQueuedRenders().then(()=>restoreIcons(token));
      afterPlace?.();return true;
    }catch(error){onError?.(error);return false;}finally{ending=false;}
  }
  function pointer(event){
    const token=pending;if(!token)return;
    if(event.type==='pointercancel'){
      if(token.pointerId===null||token.pointerId===event.pointerId){consume(event);cancel();}return;
    }
    if(event.type==='pointerdown'){
      if(event.button!==0||!inside(pointOf(event))||controls(event.target)){
        // A toolbar action (including Save) acts on the authored graph, not
        // an unplaced copy. Let that original action continue after cancel.
        cancel();return;
      }
      if(token.pointerId!==null&&token.pointerId!==event.pointerId){consume(event);return;}
      token.pointerId=event.pointerId??1;consume(event);move(pointOf(event),event);return;
    }
    if(token.pointerId!==null&&(event.pointerId??1)!==token.pointerId){consume(event);return;}
    if(event.type==='pointermove'){
      if(event.pointerType==='touch'&&token.pointerId===null)return;
      consume(event);move(pointOf(event),event);return;
    }
    // The pointerup that selected the menu item must never place a copy.
    // A subsequent mouse click or touch tap/drag owns the placement.
    if(event.type==='pointerup'&&token.pointerId!==null){
      consume(event);
      if(!inside(pointOf(event))){cancel();return;}
      move(pointOf(event),event);place();
    }
  }
  function placementKey(event){
    if(!pending)return;
    if(event.key==='Escape'){consume(event);cancel();return;}
    if(['Delete','Backspace'].includes(event.key)){consume(event);cancel();return;}
    if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10')){cancel();return;}
    if(event.ctrlKey||event.metaKey||event.altKey||event.key==='Tab'){
      const undo=(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z';
      cancel();if(undo)consume(event);return;
    }
    const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if(direction){consume(event);const step=event.shiftKey?1:10;move(coordinate(pending.point.x+direction[0]*step,pending.point.y+direction[1]*step),event);return;}
    if(event.key==='Enter'||event.key===' '){consume(event);place();}
  }
  function visibility(){if(document.hidden)cancel();}
  function blur(){cancel();}
  function contextKey(event){
    if(disposed||pending||event.isComposing||!((event.shiftKey&&event.key==='F10')||event.key==='ContextMenu')||event.target.closest?.('input,textarea,select,[contenteditable=true]'))return;
    const block=S.getSelected?.();if(block?.workspace!==workspace)return;
    consume(event);block.showContextMenu(event);
  }
  function begin(block,menuOpenEvent,menuSelectEvent,location){
    if(!canDuplicate(block)||original.preconditionFn({block},menuOpenEvent)!=='enabled')return false;
    if(beforeStart?.()===false)return false;
    const data=block.toCopyData(true);if(!data)return false;
    clearNotice();
    workspace.cancelCurrentGesture();
    const rect=block.getSvgRoot().getBoundingClientRect();
    const point=pointOf(menuSelectEvent)||pointOf(menuOpenEvent)||location||coordinate(rect.left+16,rect.top+16);
    const group=S.utils.idGenerator.genUid(),event=pointerEvent(point,menuSelectEvent||menuOpenEvent),start=S.utils.svgMath.screenToWsCoordinates(workspace,coordinate(point.x+12,point.y+12));
    let copy,dragger;const restoreIcons=[];
    try{
      const token=grouped(group,()=>silent(()=>{
        if(!workspace.isCapacityAvailable(data.typeCounts))return null;
        workspace.setResizesEnabled(false);
        // The native paster schedules unconditional deferred focus, which can
        // run after a pending copy is cancelled/disposed. Use its same public
        // Scratch ID utility and native deserializer, with guarded focus below.
        copy=S.serialization.blocks.append(S.scratchBlocksUtils.stripIds(data.blockState),workspace,{recordUndo:false});
        if(['argument_reporter_boolean','argument_reporter_string_number'].includes(copy.type))copy.setDragStrategy(new S.dragging.BlockDragStrategy(copy));
        // Scratch comment icons emit location events while queued renders
        // settle. Keep those native updates in this transaction rather than
        // creating a second Undo operation after placement.
        for(const child of copy.getDescendants(false)){
          const icon=child.getIcon(S.icons.IconType.COMMENT);if(!icon)continue;
          const onLocationChange=icon.onLocationChange;
          icon.onLocationChange=function(...args){return grouped(group,()=>pending?.group===group?silent(()=>onLocationChange.apply(this,args)):onLocationChange.apply(this,args));};
          restoreIcons.push(()=>{icon.onLocationChange=onLocationChange;});
        }
        copy.moveTo(start);copy.select();
        const createEvent=new S.Events.BlockCreate(copy);
        const Dragger=S.registry.getClassFromOptions(S.registry.Type.BLOCK_DRAGGER,workspace.options,true);
        workspace.recordDragTargets();
        dragger=new Dragger(copy,workspace);dragger.onDragStart(event);
        return {block:copy,dragger,createEvent,restoreIcons,originalId:block.id,group,start,point,event,pointerId:null};
      }));
      if(!token)return false;
      const banner=document.createElement('div');banner.className='ps-duplicate-placement';banner.setAttribute('role','status');banner.setAttribute('aria-live','polite');
      banner.style.cssText='position:absolute;z-index:20;bottom:8px;left:8px;right:8px;max-width:520px;display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid #8797aa;border-radius:8px;background:#fff;color:#243247;font:12px/1.35 system-ui;box-shadow:0 2px 8px #0002;pointer-events:auto';
      const text=document.createElement('span');text.textContent='Копия фрагмента следует за указателем. Нажмите для размещения; стрелки — перемещение, Enter — разместить.';
      const button=document.createElement('button');button.type='button';button.textContent='Отмена';button.title='Отменить дублирование (Escape)';button.setAttribute('aria-label','Отменить дублирование');button.addEventListener('click',cancel);banner.append(text,button);host.append(banner);
      pending={...token,banner};
      move(point,event);
      for(const name of ['pointermove','pointerdown','pointerup','pointercancel'])document.addEventListener(name,pointer,true);
      document.addEventListener('keydown',placementKey,true);document.addEventListener('visibilitychange',visibility);window.addEventListener('blur',blur);
      return true;
    }catch(error){
      if(copy&&!copy.isDeadOrDying())silent(()=>{if(dragger){copy.revertDrag();dragger.onDragEnd(event);}if(!copy.isDeadOrDying())copy.dispose(false);});
      for(const restore of restoreIcons)restore();workspace.setResizesEnabled(true);
      onError?.(error);return false;
    }
  }
  const controller={document,canDuplicate,begin,cancel,isPending:()=>!!pending,dispose(){if(disposed)return;disposed=true;cancel();for(const token of settling)restoreIcons(token);clearNotice();host.removeEventListener('keydown',contextKey,true);if(workspace.isDragging===isDragging)workspace.isDragging=nativeIsDragging;controllers.delete(workspace);}};
  controllers.set(workspace,controller);managed.add(workspace);host.addEventListener('keydown',contextKey,true);return controller;
}
