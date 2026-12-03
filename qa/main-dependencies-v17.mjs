import {getSensorLayoutV27} from '../src/sensor-layout-v27.js';
import {getRobotSensorMountCheckV27} from '../src/robot-model.js';
import {sensorLayoutMarkupV29,readSensorLayoutProposalV29,refreshSensorLayoutProposalV29} from '../src/sensor-layout-ui-v29.js';
import {createProgramObserverV29} from '../src/program-observer-v29.js';
import {studioUserAvatarMarkupV26,createStudioSettingsV26} from '../src/studio-settings-v26.js';
import {previewCameraV26,normalizePreviewCamerasV26} from '../src/field-camera-v17.js';
import {createSavedProjectGuardV25,programSourceSelectionV25,restoreProgramSourceV25,stableProjectValueV25} from '../src/project-saved-state-v25.js';
import {flushProgramEditorsV25} from '../src/project-shortcuts-v17.js';
import {getRobotCollisionEnvelope,getRobotPusherPose} from '../src/robot-model.js';
import {createPusherExperiment} from '../src/pusher-experiment-v6.js';
import {studioObserverKindsV24,studioObserverVisibleV24,studioFieldDockCollapsedV24,programPreviewToggleMarkupV24,syncStudioLayoutV24} from '../src/studio-layout-v24.js';
import {campusDefaultLessonV24,campusLessonDefinitionV24,prepareCampusRobotV24,createCampusLessonSceneV24} from '../src/lesson-campus-v24.js';
import {programLessonWorkspaceV24} from '../src/program-lessons-v24.js';
import {generateProgramCodeV14} from '../src/program-runtime-v14.js';
import {programCodeKeyV17,programSourceFingerprintV17,normalizeProgramUiV17} from '../src/program-ui-state-v17.js';
import {manipulatorSelectionPresetsV23} from '../src/manipulator-ui-v15.js';
import {observationHeaderMarkupV23,updateObservationPanelsV23,createObservationPickerV23} from '../src/observation-panels-v23.js';
import {studioHelpMarkupV23} from '../src/studio-help-v23.js';
import {manipulatorTaskLayoutV19,manipulatorTaskProgramV19} from '../src/manipulator-task-v17.js';
import {isRobotPoseLockedV19} from '../src/field-lock-v19.js';
import {resetMotorTelemetryV19} from '../src/motor-telemetry-v19.js';
import {SMART_TCRT_AO_V19} from '../src/line-sensor-v19.js';
import {installManipulatorInputsV20,clearManipulatorInputsV20,programSensorCapabilitiesV20} from '../src/manipulator-inputs-v20.js';
import {manipulatorFieldDescriptorV21,robotProgramFamilyV21} from '../src/manipulator-fields-v21.js';
import {PROGRAM_EXAMPLES_V21,programExampleWorkspaceV21} from '../src/program-examples-v21.js';
import {programExampleDetailsV25} from '../src/program-example-details-v25.js';
import {replaceProgramSourceV25} from '../src/program-source-actions-v25.js';
import {lessonDefinitionV22,prepareLessonRobotV22} from '../src/lesson-fields-v22.js';
import {courseResultsMarkupV21,updateCourseResultsV21,recordCourseStopV21} from '../src/course-results-v21.js';
import {labProgramSettingsV21} from '../src/course-lab-v21.js';
import {createDrawingViewV21,drawingPreviewKindsV21} from '../src/drawing-view-v21.js';
import {createStudioInputControlsV21} from '../src/studio-input-controls-v21.js';
// VM harnesses execute functions extracted from the current main.js. Keep the
// new application imports real: stubbing them would hide migration, actuator,
// source-mode execution and student project-transport regressions.
import {normalizeDriveModelV17} from '../src/drive-model-v17.js';
import {templateProgramV17,templateProgramV19,templateFoamTaskV17} from '../src/program-runtime-v14.js';
import {studentProjectTransportV17} from '../src/program-student-policy-v17.js';
import {sourceExecutionNoticeV17} from '../src/program-ui-state-v17.js';
import {prepareSourceProgramV17,stepSourceProgramV17,resetSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {normalizeManipulator,MANIPULATOR_PRESETS,setManipulatorTool,setManipulatorToolActive,setManipulatorSensorV20} from '../src/manipulator-v15.js';
import {applyAuthoredFieldPatchV18,addAuthoredFieldObjectV18,cleanAuthoredFieldObjectV18} from '../src/field-authoring-v18.js';

export const MAIN_DEPENDENCIES_V17=Object.freeze({getSensorLayoutV27,getRobotSensorMountCheckV27,sensorLayoutMarkupV29,readSensorLayoutProposalV29,refreshSensorLayoutProposalV29,createProgramObserverV29,studioSettingsV26:null,studioUserAvatarMarkupV26,createStudioSettingsV26,previewCameraV26,normalizePreviewCamerasV26,savedProjectGuardV25:null,views:[],createSavedProjectGuardV25,programSourceSelectionV25,restoreProgramSourceV25,stableProjectValueV25,PROGRAM_EXAMPLES_V21,programExampleDetailsV25,replaceProgramSourceV25,getRobotPusherPose,createPusherExperiment,normalizeProgramUiV17,flushProgramEditorsV25,getRobotCollisionEnvelope,studioObserverKindsV24,studioObserverVisibleV24,studioFieldDockCollapsedV24,programPreviewToggleMarkupV24,syncStudioLayoutV24,campusDefaultLessonV24,campusLessonDefinitionV24,prepareCampusRobotV24,createCampusLessonSceneV24,programLessonWorkspaceV24,generateProgramCodeV14,programCodeKeyV17,programSourceFingerprintV17,manipulatorSelectionPresetsV23,
 diagnostics:null,observationHeaderMarkupV23,updateObservationPanelsV23,createObservationPickerV23,studioHelpMarkupV23,manipulatorTaskLayoutV19,manipulatorTaskProgramV19,isRobotPoseLockedV19,resetMotorTelemetryV19,SMART_TCRT_AO_V19,
 normalizeDriveModelV17,templateProgramV17,templateProgramV19,templateFoamTaskV17,
 studentProjectTransportV17,sourceExecutionNoticeV17,prepareSourceProgramV17,stepSourceProgramV17,resetSourceProgramV17,
 normalizeManipulator,MANIPULATOR_PRESETS,setManipulatorTool,setManipulatorToolActive,setManipulatorSensorV20,installManipulatorInputsV20,clearManipulatorInputsV20,
 applyAuthoredFieldPatchV18,addAuthoredFieldObjectV18,cleanAuthoredFieldObjectV18,
 manipulatorFieldDescriptorV21,robotProgramFamilyV21,programExampleWorkspaceV21,lessonDefinitionV22,prepareLessonRobotV22,courseResultsMarkupV21,updateCourseResultsV21,recordCourseStopV21,labProgramSettingsV21,
 createDrawingViewV21,drawingPreviewKindsV21,createStudioInputControlsV21,programSensorCapabilitiesV20,
 previewLabels:{field:'Поле',robot:'Робот',electronics:'Электроника',program:'Программа',drawing:'Рисунок'},
});
