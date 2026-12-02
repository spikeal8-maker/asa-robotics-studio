import {normalizeProgramV14,generateProgramCodeV14,templateProgramV19} from './program-runtime-v14.js';
import {programCodeKeyV17,programSourceFingerprintV17} from './program-ui-state-v17.js';

/** Prepare a complete validated program value before changing the project.
 * Text examples use their own graph for generation, never as a replacement for
 * the user's independent Blocks source. A full task may explicitly select a
 * different control, while all other source banks remain intact. */
export function replaceProgramSourceV25(raw,robot,workspace,{mode=raw?.mode,control=raw?.control,settings={}}={}){
  const previous=normalizeProgramV14(raw||{}),selectedMode=['python','cpp'].includes(mode)?mode:'blocks',selectedControl=control==='arduino'?'arduino':'simple';
  const workspaces={...previous.workspaces};
  workspaces[previous.control]=previous.workspace||templateProgramV19(robot?.manipulator?'empty':previous.pattern,previous.control,previous);
  const example=normalizeProgramV14({...previous,...settings,mode:selectedMode,control:selectedControl,workspace});
  if(selectedMode==='blocks')return normalizeProgramV14({...previous,...settings,mode:selectedMode,control:selectedControl,workspace:example.workspace,workspaces:{...workspaces,[selectedControl]:example.workspace}});
  const text=generateProgramCodeV14(example,robot,selectedMode,{runtimeOnly:true}),generatedFrom=programSourceFingerprintV17(generateProgramCodeV14(example,robot,selectedMode));
  const preserved=workspaces[selectedControl]||templateProgramV19(robot?.manipulator?'empty':previous.pattern,selectedControl,previous);
  return normalizeProgramV14({...previous,mode:selectedMode,control:selectedControl,workspace:preserved,workspaces,codeDrafts:{...previous.codeDrafts,[programCodeKeyV17(example,robot)]:{text,generatedFrom}}});
}
