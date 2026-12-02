/** Student transport policy. Local autosave still keeps the student's complete
 * graph; files exchanged by the public app do not import/export block answers.
 * This is a product workflow, not an authorization or DRM boundary. */
import {normalizeProgramUiV17} from './program-ui-state-v17.js';
export function studentProgramTransportV17(raw={}){
  const {codeDrafts,textStartMode}=normalizeProgramUiV17(raw);
  return {mode:raw.mode==='cpp'?'cpp':raw.mode==='python'?'python':'blocks',control:raw.control==='arduino'?'arduino':'simple',pattern:textStartMode==='blank'?'empty':'avoid',speed:35,threshold:20,turn:90,avoid:textStartMode!=='blank',workspace:null,workspaces:{},cppCustom:typeof raw.cppCustom==='string'?raw.cppCustom.slice(0,1_000_000):null,codeDrafts,textStartMode};
}
export function studentProjectTransportV17(document){
  const copy=structuredClone(document);copy.program=studentProgramTransportV17(document.program);
  // Each family keeps its permitted source drafts and language/control choice.
  // Whitelisting the bank and rebuilding each entry removes every block graph,
  // including inactive workspaces and unrecognized nested transport fields.
  const bank={};
  for(const family of ['mobile','arm-articulated','arm-articulated-long','arm-parallel']){
    const program=document.robotProgramBank?.[family];
    if(program&&typeof program==='object'&&!Array.isArray(program))bank[family]=studentProgramTransportV17(program);
  }
  if(Object.keys(bank).length)copy.robotProgramBank=bank;else delete copy.robotProgramBank;
  copy.studentBlockProgramsExcluded=true;
  return copy;
}
const protectedWorkspaces=new WeakSet(),wrappedLibraries=new WeakSet();
export function installStudentClipboardPolicyV17(S,workspace){
  protectedWorkspaces.add(workspace);
  if(!wrappedLibraries.has(S)){
    wrappedLibraries.add(S);
    const registry=S.ShortcutRegistry.registry;
    for(const name of ['copy','cut','paste']){
      const original=registry.getRegistry()[name];if(!original)continue;
      registry.register({...original,allowCollision:true,preconditionFn(ws,...args){return !protectedWorkspaces.has(ws)&&(original.preconditionFn?.(ws,...args)??true);},callback(ws,...args){if(protectedWorkspaces.has(ws))return false;return original.callback?.(ws,...args)??false;}},true);
    }
    // Issue #7 permits internal fragment duplication. Its native placement
    // transaction is installed per workspace; external clipboard stays closed.
    for(const id of ['workspacePaste','blockCopy','blockCut']){
      const original=S.ContextMenuRegistry.registry.getItem(id);if(!original)continue;
      S.ContextMenuRegistry.registry.unregister(id);
      S.ContextMenuRegistry.registry.register({...original,preconditionFn(scope){if(protectedWorkspaces.has(scope.workspace||scope.block?.workspace))return 'hidden';return original.preconditionFn?.(scope)??'enabled';},callback(scope,...args){if(protectedWorkspaces.has(scope.workspace||scope.block?.workspace))return;return original.callback?.(scope,...args);}});
    }
  }
  return ()=>protectedWorkspaces.delete(workspace);
}
