// VM harnesses execute functions extracted from the current main.js. Keep the
// new application imports real: stubbing them would hide migration, actuator,
// source-mode execution and student project-transport regressions.
import {normalizeDriveModelV17} from '../src/drive-model-v17.js';
import {templateProgramV17,templateFoamTaskV17} from '../src/program-runtime-v14.js';
import {studentProjectTransportV17} from '../src/program-student-policy-v17.js';
import {sourceExecutionNoticeV17} from '../src/program-ui-state-v17.js';
import {prepareSourceProgramV17,stepSourceProgramV17,resetSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {setManipulatorTool,setManipulatorToolActive} from '../src/manipulator-v15.js';
import {applyAuthoredFieldPatchV18,addAuthoredFieldObjectV18,cleanAuthoredFieldObjectV18} from '../src/field-authoring-v18.js';

export const MAIN_DEPENDENCIES_V17=Object.freeze({
 diagnostics:null,
 normalizeDriveModelV17,templateProgramV17,templateFoamTaskV17,
 studentProjectTransportV17,sourceExecutionNoticeV17,prepareSourceProgramV17,stepSourceProgramV17,resetSourceProgramV17,
 setManipulatorTool,setManipulatorToolActive,
 applyAuthoredFieldPatchV18,addAuthoredFieldObjectV18,cleanAuthoredFieldObjectV18,
});
