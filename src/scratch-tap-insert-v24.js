/** Insert a built-in palette block with a click/tap or keyboard activation.
 * Native Scratch events, serialization, type checks and undo own the change.
 * This does not import a student's graph or replace any argument/field. */
export function installScratchPaletteInsertionV24(S,workspace,{host,afterInsert,onError}={}){
  const flyout=workspace.getFlyout(),palette=flyout?.getWorkspace();
  if(!palette)return {refresh(){},dispose(){}};
  let selectedId=null,disposed=false;
  const announcement=host.ownerDocument.createElement('span');
  announcement.className='ps-block-insert-announcement';announcement.setAttribute('role','status');announcement.setAttribute('aria-live','polite');host.append(announcement);

  function rememberSelection(event){
    if(event.type===S.Events.SELECTED&&event.newElementId&&workspace.getBlockById(event.newElementId))selectedId=event.newElementId;
    else if(event.type===S.Events.CLICK&&event.targetType==='workspace')selectedId=null;
  }
  function selectedBlock(){
    const selected=S.getSelected?.();
    return selected?.workspace===workspace?selected:workspace.getBlockById(selectedId);
  }
  function destination(block){
    if(!block.previousConnection)return null;
    let target=selectedBlock();
    // A selected number is an editable argument, never an instruction to
    // replace its parent's value. New expression blocks remain detached.
    if(target?.outputConnection)return null;
    if(!target){
      const starts=workspace.getTopBlocks(false).filter(item=>['robot_start','asa_setup'].includes(item.type));
      if(starts.length===1)target=starts[0];
    }
    if(!target)return null;
    const body=target.getInput('DO')?.connection;
    if(body){let tail=target.getInputTargetBlock('DO');while(tail?.getNextBlock())tail=tail.getNextBlock();return tail?.nextConnection||(!tail?body:null);}
    return target.nextConnection;
  }
  function connectWithoutLoss(block,connection){
    const previous=block.previousConnection,checker=workspace.connectionChecker;
    if(!connection||!checker.canConnect(connection,previous,false))return false;
    const following=connection.targetConnection,tail=block.lastConnectionInStack(false);
    if(following&&(!tail||!checker.canConnect(tail,following,false)))return false;
    if(following)connection.disconnect();
    try{
      connection.connect(previous);
      if(following)tail.connect(following);
    }catch(error){
      if(previous.isConnected())previous.disconnect();
      if(following&&!following.isConnected()&&!connection.isConnected())connection.connect(following);
      throw error;
    }
    return true;
  }
  function positionDetached(block,near){
    const point=near?.getRelativeToSurfaceXY(),metrics=workspace.getMetrics(),scale=workspace.scale||1;
    const x=point?point.x+24:(metrics.viewLeft+32)/scale,y=point?point.y+near.getHeightWidth().height+28:(metrics.viewTop+32)/scale;
    const current=block.getRelativeToSurfaceXY();block.moveBy(x-current.x,y-current.y);
  }
  function insert(id){
    if(disposed||workspace.isReadOnly())return false;
    const original=palette.getBlockById(id)?.getRootBlock();
    if(!original||original.workspace!==palette||!original.isEnabled())return false;
    const saved=S.serialization.blocks.save(original,{saveIds:false,addCoordinates:false,addNextBlocks:false});
    if(!saved)return false;
    const group=S.Events.getGroup(),near=selectedBlock();
    S.Events.setGroup(group||true);
    try{
      const block=S.serialization.blocks.append(saved,workspace,{recordUndo:true});
      if(!connectWithoutLoss(block,destination(block)))positionDetached(block,near);
      block.select();selectedId=block.id;
      announcement.textContent='Добавлен блок: '+block.toString(120);
      afterInsert?.(block);
      return true;
    }catch(error){onError?.(error);return false;}
    finally{S.Events.setGroup(group||false);}
  }
  function paletteEvent(event){
    // Native CLICK is emitted after an un-dragged block gesture, not a field
    // edit, scrollbar gesture or drag. No pointer handlers compete with Scratch.
    if(event.type===S.Events.CLICK&&event.targetType==='block'&&event.workspaceId===palette.id)insert(event.blockId);
  }
  function keydown(event){
    if(event.ctrlKey||event.metaKey||event.altKey||event.isComposing||!['Enter',' '].includes(event.key))return;
    const card=event.target.closest?.('[data-asa-insert-v24]');
    if(!card||event.target!==card)return;
    event.preventDefault();event.stopPropagation();insert(card.getAttribute('data-asa-insert-v24'));
  }
  function refresh(){
    if(disposed)return;
    for(const block of palette.getTopBlocks(false)){
      const card=block.getSvgRoot();if(!card)continue;
      card.setAttribute('data-asa-insert-v24',block.id);card.setAttribute('tabindex','0');card.setAttribute('role','button');
      card.setAttribute('aria-label','Добавить блок: '+block.toString(120));card.setAttribute('aria-keyshortcuts','Enter Space');
    }
  }
  workspace.addChangeListener(rememberSelection);palette.addChangeListener(paletteEvent);host.addEventListener('keydown',keydown,true);refresh();
  return {refresh,dispose(){disposed=true;workspace.removeChangeListener(rememberSelection);palette.removeChangeListener(paletteEvent);host.removeEventListener('keydown',keydown,true);announcement.remove();}};
}
