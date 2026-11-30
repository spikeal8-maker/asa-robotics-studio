import {manipulatorTaskLayoutV19,manipulatorTaskProgramV19} from '../src/manipulator-task-v17.js';
import {isRobotPoseLockedV19} from '../src/field-lock-v19.js';
import {resetMotorTelemetryV19} from '../src/motor-telemetry-v19.js';
import {SMART_TCRT_AO_V19} from '../src/line-sensor-v19.js';
import {installManipulatorInputsV20,clearManipulatorInputsV20} from '../src/manipulator-inputs-v20.js';
// VM harnesses execute functions extracted from the current main.js. Keep the
// new application imports real: stubbing them would hide migration, actuator,
// source-mode execution and student project-transport regressions.
import {normalizeDriveModelV17} from '../src/drive-model-v17.js';
import {templateProgramV17,templateProgramV19,templateFoamTaskV17} from '../src/program-runtime-v14.js';
import {studentProjectTransportV17} from '../src/program-student-policy-v17.js';
import {sourceExecutionNoticeV17} from '../src/program-ui-state-v17.js';
import {prepareSourceProgramV17,stepSourceProgramV17,resetSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {normalizeManipulator,setManipulatorTool,setManipulatorToolActive,setManipulatorSensorV20} from '../src/manipulator-v15.js';
import {applyAuthoredFieldPatchV18,addAuthoredFieldObjectV18,cleanAuthoredFieldObjectV18} from '../src/field-authoring-v18.js';

export const MAIN_DEPENDENCIES_V17=Object.freeze({
 diagnostics:null,manipulatorTaskLayoutV19,manipulatorTaskProgramV19,isRobotPoseLockedV19,resetMotorTelemetryV19,SMART_TCRT_AO_V19,
 normalizeDriveModelV17,templateProgramV17,templateProgramV19,templateFoamTaskV17,
 studentProjectTransportV17,sourceExecutionNoticeV17,prepareSourceProgramV17,stepSourceProgramV17,resetSourceProgramV17,
 normalizeManipulator,setManipulatorTool,setManipulatorToolActive,setManipulatorSensorV20,installManipulatorInputsV20,clearManipulatorInputsV20,
 applyAuthoredFieldPatchV18,addAuthoredFieldObjectV18,cleanAuthoredFieldObjectV18,
});
