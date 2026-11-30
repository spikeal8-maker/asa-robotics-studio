/** A read-only view of the executable block graph, never a second source draft. */
import {generateProgramCodeV14,normalizeProgramV14,templateProgramV19} from './program-runtime-v14.js';
import {ROBOT_LIFECYCLE_TYPES_V16} from './program-simple-v16.js';

export function programLearningSourceV19(raw,robot={},language='python'){
  const program=normalizeProgramV14(raw);
  if(program.control!=='simple')throw new Error('Режим «Блоки и код рядом» доступен в простом управлении');
  return generateProgramCodeV14({...program,workspace:program.workspace||templateProgramV19('empty')},robot,language==='cpp'?'cpp':'python',{runtimeOnly:true});
}

/** Native documents retain all detached stacks and positions. This set only
 * describes the same entry-connected graph used by scratchStateToProgramV15. */
export function executableScratchIdsV19(scratch){
  const active=new Set();
  function visit(block){
    if(!block)return;
    const enabled=block.enabled!==false&&!block.disabledReasons?.length;
    if(enabled){
      if(block.id)active.add(block.id);
      for(const input of Object.values(block.inputs||{}))visit(input.block||input.shadow);
    }
    visit(block.next?.block);
  }
  for(const block of scratch?.blocks?.blocks||[]){
    if(!ROBOT_LIFECYCLE_TYPES_V16.includes(block.type)||block.enabled===false||block.disabledReasons?.length)continue;
    if(block.id)active.add(block.id);
    visit(block.inputs?.DO?.block);
  }
  return active;
}
