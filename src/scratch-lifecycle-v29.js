/** Studio-owned lifetime adapter for the pinned Scratch 2.1 / Blockly 12 pair.
 * Upstream sources and global prototypes remain unchanged. */

export function injectScratchWorkspaceV29(S,host,options){
 const widget=S.WidgetDiv.getDiv();
 // Blockly 12.5 calls WidgetDiv.createDom on every injection. It reuses the
 // same node, but adds another global-shortcut keydown wrapper each time.
 // Keep its first native binding. Observe only this node during the one
 // synchronous injection; remove that call's duplicate, then restore the
 // exact instance descriptor. Other nodes/listeners and field editors stay
 // intact, including a field open in another workspace.
 if(!widget?.isConnected||widget.ownerDocument!==host.ownerDocument||widget.ownerDocument.querySelector('div.blocklyWidgetDiv')!==widget)return S.inject(host,options);
 const descriptor=Object.getOwnPropertyDescriptor(widget,'addEventListener'),add=widget.addEventListener,duplicates=[];
 Object.defineProperty(widget,'addEventListener',{configurable:true,writable:true,value:function(type,listener,settings){
  const result=Reflect.apply(add,this,arguments);
  if(this===widget&&type==='keydown'&&typeof listener==='function'&&settings?.capture===false)duplicates.push(listener);
  return result;
 }});
 try{return S.inject(host,options);}
 finally{
  for(const listener of duplicates)widget.removeEventListener('keydown',listener,false);
  if(descriptor)Object.defineProperty(widget,'addEventListener',descriptor);else delete widget.addEventListener;
 }
}

export function disposeScratchWorkspaceV29(S,workspace){
 if(!workspace||S.Workspace.getById(workspace.id)!==workspace)return;
 // Blockly Trashcan.dispose removes its icon, but leaves its contents flyout
 // registered in the global WorkspaceDB. That child owns targetWorkspace,
 // keeping the disposed editor and its detached DOM alive after every visit.
 const trashcan=workspace.trashcan,trashFlyout=trashcan?.flyout;
 if(trashFlyout&&trashFlyout.getWorkspace().options.parentWorkspace===workspace){
  trashFlyout.dispose();trashcan.flyout=null;
 }
 // Scratch replaces Blockly's zoom component without replacing the private
 // workspace.zoomControls_ reference. Dispose the actual registered component
 // too; the parent still performs its complete, unmodified native disposal.
 const zoom=workspace.getComponentManager().getComponent('zoomControls');
 if(zoom instanceof S.ScratchZoomControls&&zoom!==workspace.zoomControls_)zoom.dispose();
 workspace.dispose();
}
