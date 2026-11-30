/** Save must reach the project before a textarea or Blockly consumes keydown.
 * The capture listener owns only Ctrl/Cmd+S; native editor shortcuts are kept. */
export function installProjectSaveShortcutV17(target,onSave){
  const keydown=event=>{
    if(!(event.ctrlKey||event.metaKey)||event.altKey||event.isComposing||!(event.code==='KeyS'||String(event.key).toLowerCase()==='s'))return;
    event.preventDefault();
    event.stopPropagation();
    if(!event.repeat)onSave();
  };
  target.addEventListener('keydown',keydown,true);
  return ()=>target.removeEventListener('keydown',keydown,true);
}

/** Finish only editors belonging to this workspace. WidgetDiv is shared by all
 * native Scratch instances, so a global hide could commit a different editor. */
export function commitScratchFieldEditorsV17(S,workspace){
  for(const block of workspace.getAllBlocks(false))for(const input of block.inputList)for(const field of input.fieldRow){
    S.WidgetDiv.hideIfOwner(field);
    S.DropDownDiv.hideIfOwner(field,true);
  }
}
