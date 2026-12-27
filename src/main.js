import {MANIPULATOR_PIN_MAP_V15} from './electronics-view-v14.js';
import {createProgramObserverV29} from './program-observer-v29.js';
import {sensorLayoutMarkupV29,readSensorLayoutProposalV29,refreshSensorLayoutProposalV29} from './sensor-layout-ui-v29.js';
import {previewCameraV26,normalizePreviewCamerasV26} from './field-camera-v17.js';
import {manipulatorTaskLayoutV19,manipulatorTaskProgramV19} from './manipulator-task-v17.js';
import {isRobotPoseLockedV19} from './field-lock-v19.js';
import {resetMotorTelemetryV19} from './motor-telemetry-v19.js';
import {SMART_TCRT_AO_V19} from './line-sensor-v19.js';
import {installManipulatorInputsV20,clearManipulatorInputsV20,programSensorCapabilitiesV20} from './manipulator-inputs-v20.js';
import {createStudioInputControlsV21} from './studio-input-controls-v21.js';
import {PROGRAM_EXAMPLES_V21,programExampleWorkspaceV21} from './program-examples-v21.js';
import {programExampleDetailsV25} from './program-example-details-v25.js';
import {replaceProgramSourceV25} from './program-source-actions-v25.js';
import {createSavedProjectGuardV25,programSourceSelectionV25,restoreProgramSourceV25,stableProjectValueV25} from './project-saved-state-v25.js';
import {confirmProjectTransitionV25} from './project-confirmation-v25.js';
import {manipulatorFieldDescriptorV21,robotProgramFamilyV21} from './manipulator-fields-v21.js';
import {courseResultsMarkupV21,updateCourseResultsV21,recordCourseStopV21} from './course-results-v21.js';
import {labProgramSettingsV21} from './course-lab-v21.js';
import {lessonDefinitionV22,prepareLessonRobotV22} from './lesson-fields-v22.js';
import {campusDefaultLessonV24,campusLessonDefinitionV24,prepareCampusRobotV24,createCampusLessonSceneV24} from './lesson-campus-v24.js';
import {programLessonWorkspaceV24} from './program-lessons-v24.js';
import {programCodeKeyV17,programSourceFingerprintV17,normalizeProgramUiV17} from './program-ui-state-v17.js';
import {createDrawingViewV21,drawingPreviewKindsV21} from './drawing-view-v21.js';
import {observationHeaderMarkupV23,updateObservationPanelsV23,createObservationPickerV23} from './observation-panels-v23.js';
import {studioHelpMarkupV23} from './studio-help-v23.js';
import {studioObserverKindsV24,studioObserverVisibleV24,studioFieldDockCollapsedV24,programPreviewToggleMarkupV24,syncStudioLayoutV24} from './studio-layout-v24.js';
import './scene.js';
import './editors.js';
import {normalizeProgramV14,stepProgramV14,resetProgramV14,templateArmProgramV15,templateProgramV17,templateProgramV19,templateFoamTaskV17,generateProgramCodeV14} from './program-runtime-v14.js';
import {normalizeDriveModelV17} from './drive-model-v17.js';
import {serializeProjectFileV26,parseProjectFileV26,projectFilenameV26,PROJECT_FILE_LIMIT_V26} from './project-file-v26.js';
import {studioUserAvatarMarkupV26,createStudioSettingsV26} from './studio-settings-v26.js';
import {installProjectSaveShortcutV17,flushProgramEditorsV25} from './project-shortcuts-v17.js';
import {createStudioDiagnosticsV17} from './studio-diagnostics-v17.js';
import {prepareSourceProgramV17,stepSourceProgramV17,resetSourceProgramV17} from './program-source-runtime-v17.js';
import {icon,thumbnail} from './ui-kit.js';
import {PART_CATALOG,CATEGORIES,SLOT_LABELS,getComponent,defaultRobotParts,normalizeRobot as normalizeCatalogRobot,getAssemblyIssues,kitParts} from './catalog.js';
import {importedCadModels} from './asset-data.js';
import {invalidateSimulation,placeRobotOnSurface} from './physics.js';
import {normalizeManipulator,createManipulatorConfig,MANIPULATOR_PRESETS,MANIPULATOR_LIMITS,setManipulatorTool,setManipulatorToolActive,setManipulatorSensorV20} from './manipulator-v15.js';
import {updateManipulatorControls,manipulatorSelectionPresetsV23} from './manipulator-ui-v15.js';
import {SERVO_RANGE,readAssemblySettings,migrateStarterLayoutV8} from './layout-settings-v6.js';
import {createPusherExperiment} from './pusher-experiment-v6.js';
import {createConstructorUI} from './constructor-ui.js';
import {getSensorLayoutV27} from './sensor-layout-v27.js';
import {getRobotSensorMountCheckV27,getRobotPlacementOptions,getRobotMechanics,getRobotPusherPose,getRobotMassProperties} from './robot-model.js';
import {validateCustomParts,importCustomPart,makeCustomPrimitive,getCustomComponent,customPartPose,customGeometryWarnings,CUSTOM_LIMITS} from './custom-parts-v8.js';
import {getInstallationCompatibility,getStandardCompatibilityIssues,getRobotPresetId} from './compatibility-v8.js';
import {modularRampCourse,isTerrainType} from './field-geometry-v8.js';
import {FIELD_OBJECT_CATALOG,getFieldVariant,makeFieldObject,normalizeFieldObject,fieldObjectName,createFieldPresetV9} from './field-catalog-v9.js';
import {normalizeFieldMark,translatedFieldMark} from './field-annotations-v11.js';
import {createFieldUI} from './field-ui-v9.js';
import {resolveRobotStartV18} from './field-start-v18.js';
import {applyAuthoredFieldPatchV18,addAuthoredFieldObjectV18,cleanAuthoredFieldObjectV18} from './field-authoring-v18.js';
import {applyCourseWidth} from './field-controls-v14.js';
import {createFieldWorkspaceManager} from './field-manager-ui-v12.js';
import {createFieldAudio} from './field-audio-v12.js';
import {normalizeFieldImage,prepareFieldImageFile,ensureFieldImage,fieldImageStatus} from './field-image-v13.js';
import {patchFieldImage} from './field-image-controls-v13.js';
import {createFieldDocument} from './field-library-v12.js';
import {applyFieldPropertyPatch,rotateFieldObjectQuarter,getFieldObjectExtents} from './field-properties-v10.js';
// The build bootstrap supplies the exact standalone source before rendering.
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>Array.from(r.querySelectorAll(s));
const clone=x=>structuredClone(x), clamp=(v,a,b)=>Math.min(b,Math.max(a,Number(v)||0));
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=prefix=>prefix+'-'+Date.now().toString(36)+'-'+(++idCounter).toString(36);let idCounter=0;
const labels={field:'Поле',robot:'Робот',electronics:'Электроника',program:'Код'},tabIcons={field:'field',robot:'robot',electronics:'chip',program:'code'};
const previewLabels={...labels,drawing:'Рисунок'};tabIcons.drawing='pencil';
const objectNames={wall:'Стена',ball:'Мяч',block:'Брусок',can:'Банка',ramp:'Заезд / съезд',platform:'Подиум',hill:'Подъём и спуск',arch:'Арка',book:'Книга',zone:'Контрольная зона','track-straight':'Прямая','track-curve':'Поворот 90°','track-cross':'Перекрёсток','track-tjunction':'Т-развилка'};
const fieldTools=[['select','select','Перенос предметов'],['camera','hand','Вращение камеры'],['rotate','rotate','Повернуть предмет'],['draw','pencil','Рисовать линию'],['line','line','Прямой отрезок'],['erase','eraser','Стереть линию'],['start','flag','Поставить робота']];
const defaultLayout=()=>({observerWidth:264,inspectorWidth:304,programObserverWidth:0,programSecondaryAuto:true,previewExplicit:{},previewCameras:{},sensorDetailsExpanded:false,ratio:1.55,observerHidden:false,inspectorHidden:false,mobileFieldDockCollapsed:false,mobileProgramPreviewOpen:false,previews:{field:['program','robot'],robot:['field','electronics'],electronics:['field','robot'],program:['field','robot']}});
const defaultField=()=>({width:5,depth:5,tileSize:.3,gridStep:.3,snapStep:.01,snapDistance:.015,snapEnabled:true,surface:'white',robotEditLocked:true,border:true,shape:'rectangle',color:'#f1f0e9',checkpointOrder:true,stopAtFinish:false,lineWidth:.02,lineColor:'#252d3d',start:{x:-.55,z:.65,yaw:0},preset:'lab'});
const defaultSim=()=>{const sim={x:-1.45,z:1.3,y:0,yaw:0,pitch:0,roll:0,time:0,running:false,left:0,right:0,distance:0,wheelAngleL:0,wheelAngleR:0,servoAngle:0};resetMotorTelemetryV19({},sim);return sim;};
const starterRobot=normalizeRobot({parts:{...defaultRobotParts(),lineSensor:SMART_TCRT_AO_V19.id},lineSensorCount:2,lineSensorLayout:'terrain',roundLineLayout:'terrain',color:'#4263ed',explode:0});
const starterField=createFieldPresetV9('empty',{robot:starterRobot});
let state={tab:'field',name:'Мой первый робот',robot:starterRobot,field:{...defaultField(),...starterField.field},lines:starterField.lines,objects:starterField.objects,sim:defaultSim(),circuit:{powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true},program:normalizeProgramV14({mode:'blocks',speed:35,threshold:20,turn:90,cppCustom:null,...starterField.program,control:'simple',pattern:'empty',avoid:false,textStartMode:'blank',workspace:{version:1,setup:[],loop:[]}}),view:{grid:true,checkpoints:true,checkpointNumbers:true,rays:false,lineSensors:false,trail:true,sound:false,finishEffects:true},selected:null,tool:'select',layout:defaultLayout()};
state.robotProgramBank={};
let baselineObjects=clone(state.objects),views=[],mainView=null,history=[],future=[],dirty=false,lastSaved='',menuOpen=false,toastTimer=0,fieldCategory='objects',robotPane='catalog',partCategory='chassis',selectedCatalogId='chassis-jetbot',selectedSlot=null,searchQuery='',manual={forward:0,turn:0},pressed=new Set(),frameCount=0;
const STORE='asa-robotics-studio-v17';
let savedProjectGuardV25=null,studioSettingsV26=null;
let fieldClipboard=null;
let fieldObjectEdit=null;
const compactViewport=window.matchMedia('(max-width: 900px)');
let robotCamera='perspective',partDragActive=false;
let constructorUI=null,fieldUI=null,fieldManager=null,fieldAudio=null,observationPickerV23=null;
let fieldCamera='perspective',diagnostics=null;
function button(action,ico,text,cls='',title=''){return '<button class="button '+cls+'" data-action="'+action+'" title="'+esc(title||text)+'" type="button">'+(ico?icon(ico):'')+(text?'<span>'+text+'</span>':'')+'</button>';}
function ib(action,ico,title,cls=''){return '<button class="icon-button '+cls+'" type="button" data-action="'+action+'" title="'+esc(title)+'" aria-label="'+esc(title)+'">'+icon(ico)+'</button>';}
function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3900);}
function normalizeRobot(robot){
 robot.inputs={keyboard:robot.inputs?.keyboard!==false,pointer:robot.inputs?.pointer!==false};robot.driveModel=normalizeDriveModelV17(robot.driveModel);robot.builderMode=robot.builderMode==='custom'?'custom':'standard';robot.customParts||=[];robot.customRevision||=0;robot.mechanicalIssues=[];normalizeCatalogRobot(robot);
 robot.manipulator=normalizeManipulator(robot.manipulator);if(robot.manipulator){robot.driveReady=true;robot.mass=3.4;robot.explode=0;return robot;}
 const mechanics=getRobotMechanics(robot);
 if(Number.isFinite(mechanics.track))robot.trackWidth=mechanics.track;
 if(Number.isFinite(mechanics.wheelZ))robot.wheelZ=mechanics.wheelZ;
 if(Number.isFinite(mechanics.baseY))robot.baseY=mechanics.baseY;
 robot.mechanicalIssues=(mechanics.issues||[]).map(issue=>({severity:issue.severity==='error'?'error':'info',text:issue.message,code:issue.code}));
 robot.mechanicalIssues.push(...getStandardCompatibilityIssues(robot),...customGeometryWarnings(robot));robot.mass=getRobotMassProperties(robot).totalMass;
 if(robot.sensorLayoutV27){
  const check=getRobotSensorMountCheckV27(robot);
  robot.mechanicalIssues.push(...check.issues.filter(i=>i.severity==='error').map(i=>({severity:'error',text:i.message,code:i.code})));
 }
 robot.driveReady=!getAssemblyIssues(robot).some(issue=>issue.severity==='error');
 return robot;
}
function adaptRearSupport(robot){
 if(robot.manipulator)return '';
 const caster=getRobotMechanics(robot).caster;
 if(caster?.adaptationRequired&&caster.effectiveId&&robot.parts.caster!==caster.effectiveId){robot.parts.caster=caster.effectiveId;delete robot.placements?.caster;normalizeRobot(robot);return 'Для малых колёс установлена шаровая задняя опора';}
 return '';
}
function setServoAngle(value){state.robot.servoAngle=clamp(value,SERVO_RANGE.min,SERVO_RANGE.max);refreshViews();markDirty();}
function togglePowerSwitch(slot='powerSwitch'){checkpoint();const key=slot==='auxSwitch'?'accessoryPowerOn':'powerSwitchOn';state.robot[key]=state.robot[key]===false;refreshViews();renderToolbar();if(state.tab==='robot')constructorUI?.refreshPanel();else renderInspector();markDirty();}
function spatialAssemblyChangeAllowedV29(change){
 if(!state.robot.sensorLayoutV27)return true;
 const proposed=clone(state.robot);change(proposed);normalizeCatalogRobot(proposed);
 const check=getRobotSensorMountCheckV27(proposed);
 if(check.valid)return true;
 toast(check.issues.filter(issue=>issue.severity==='error').map(issue=>issue.message).join(' · '));
 renderInspector();return false;
}
function setAssemblySetting(key,value){
 const allowed={servoLevel:['lower','upper'],lineSensorLayout:['terrain','front','inset','narrow','wide'],rangeMount:['bracket'],roundRangeMount:['upper','under'],roundLineLayout:['terrain','front','wide','near']};
 if(!allowed[key]?.includes(value)||state.robot[key]===value)return;
 if(state.robot.sensorLayoutV27&&!spatialAssemblyChangeAllowedV29(r=>{r[key]=value;for(const slot of key==='servoLevel'?['servo','sensor']:['rangeMount','roundRangeMount'].includes(key)?['sensor','breadboard']:['lineSensor'])delete r.placements?.[slot];}))return;
 checkpoint();pause();state.robot[key]=value;state.robot.placements||={};
 const resetSlots=key==='servoLevel'?['servo','sensor']:['rangeMount','roundRangeMount'].includes(key)?['sensor','breadboard']:['lineSensor'];
 for(const slot of resetSlots)delete state.robot.placements[slot];
 normalizeRobot(state.robot);invalidateSimulation(state);refreshViews();renderInspector();markDirty();
}
function compactRobot(robot,{authored=false}={}){const arm=authored&&robot.manipulator&&state.sim.armStartPose?.kind===robot.manipulator.kind?state.sim.armStartPose:robot.manipulator;return {...(robot.sensorLayoutV27===undefined?{}:{sensorLayoutV27:clone(robot.sensorLayoutV27)}),inputs:clone(robot.inputs),driveModel:normalizeDriveModelV17(robot.driveModel),manipulator:arm?clone(arm):null,builderMode:robot.builderMode,customParts:clone(robot.customParts||[]),customBaseId:robot.customBaseId||null,customRevision:robot.customRevision||0,parts:clone(robot.parts),color:robot.color,explode:robot.explode,placements:clone(robot.placements||{}),lineSensorCount:robot.lineSensorCount||2,snapMounts:robot.snapMounts!==false,...readAssemblySettings(robot)};}
// Authored placement is independent of running/paused/stopped runtime flags.
// Saving a paused experiment must not replace its original blocks or arm pose.
function projectData(){return {format:'ASA-Robotics-Studio',version:19,name:state.name,tab:state.tab,robot:compactRobot(state.robot,{authored:true}),robotProgramBank:clone(state.robotProgramBank||{}),field:clone(state.field),lines:clone(state.lines),objects:clone(baselineObjects),circuit:clone(state.circuit),program:clone(state.program),view:clone(state.view),layout:clone(state.layout)};}
function historyData(){return {robot:compactRobot(state.robot),robotProgramBank:clone(state.robotProgramBank||{}),field:clone(state.field),lines:clone(state.lines),objects:clone(state.objects),authoringObjects:clone(baselineObjects),robotPose:Object.fromEntries(['x','y','z','yaw','pitch','roll'].map(key=>[key,Number.isFinite(state.sim[key])?state.sim[key]:0])),armStartPose:state.sim.armStartPose?clone(state.sim.armStartPose):null,circuit:clone(state.circuit),program:clone(state.program),view:clone(state.view)};}
function checkpoint(){fieldObjectEdit=null;history.push(historyData());if(history.length>30)history.shift();future=[];updateHistory();}
function checkpointProgramSourceV25(){checkpoint();history.at(-1).sourceChangeV25=programSourceSelectionV25(projectData());}
function oppositeHistoryV25(snapshot){const opposite=historyData();if(snapshot.sourceChangeV25)opposite.sourceChangeV25=clone(snapshot.sourceChangeV25);return opposite;}
function restoreSourceHistoryV25(snapshot){
 const source=snapshot.sourceChangeV25,activeFamily=robotProgramFamilyV21(state.robot),active=source.family===activeFamily,current=active?state.program:state.robotProgramBank?.[source.family];
 const base=current||normalizeProgramV14({pattern:'empty',textStartMode:'blank',workspace:{version:1,setup:[],loop:[]}}),value=restoreProgramSourceV25(base,snapshot,source),restored={...base};
 if(source.mode==='blocks'){
  restored.workspaces={...base.workspaces,[source.control]:value.workspaces[source.control]};if(base.control===source.control)restored.workspace=value.workspace;
 }else{
  const key=source.family+':'+source.control+':'+source.mode;restored.codeDrafts={...base.codeDrafts};if(key in value.codeDrafts)restored.codeDrafts[key]=value.codeDrafts[key];else delete restored.codeDrafts[key];
 }
 // Validate atomically without replacing unrelated graph identities: a running
 // Blocks program must not restart when Undo touches an independent text draft.
 normalizeProgramV14(restored);
 if(active){
  if(state.program.control===source.control&&state.program.mode===source.mode){pause();resetProgramV14(state);resetSourceProgramV17(state);state.sim.paused=false;delete state.sim.armResumeTargets;}
  state.program=restored;
 }else{state.robotProgramBank||={};state.robotProgramBank[source.family]=restored;}
 refreshViews();renderToolbar();markDirty();
}
function updateHistory(){const a=$('#toolbar .history-actions [data-action="undo"]'),b=$('#toolbar .history-actions [data-action="redo"]');if(a)a.disabled=!history.length;if(b)b.disabled=!future.length;}
function pause(){savedProjectGuardV25?.invalidateComparison();clearManipulatorInputsV20(state);state.sim.imagePlayPending=null;const wasRunning=state.sim.running;if(wasRunning&&state.robot.manipulator){const arm=state.robot.manipulator;state.sim.armResumeTargets={targets:[...arm.targets],targetGripper:arm.targetGripper};arm.targets=[...arm.angles];arm.targetGripper=arm.gripper;}state.sim.running=false;if(wasRunning)state.sim.paused=true;state.sim.left=state.sim.right=0;resetMotorTelemetryV19(state.robot,state.sim);pressed.clear();manual={forward:0,turn:0};if(wasRunning)diagnostics?.record('simulation.pause');renderToolbar();updateMetrics();}
function stop(source='manual'){recordCourseStopV21(state,source);pause();if(state.robot.manipulator){state.robot.manipulator.targets=[...state.robot.manipulator.angles];state.robot.manipulator.targetGripper=state.robot.manipulator.gripper;}delete state.sim.armResumeTargets;state.sim.paused=false;state.sim.status='Остановлено';diagnostics?.record('simulation.stop');renderToolbar();updateMetrics();}
function togglePause(){if(state.sim.paused)play();else if(state.sim.running)pause();}
function editStart({kind=null,id=null}={}){checkpoint();pause();fieldObjectEdit={before:clone(state.objects),ids:new Set(id&&(!kind||kind==='object')?[id]:[])};}
function editEnd({preservePhysics=false,kind=null,id=null}={}){
 if(fieldObjectEdit){if(id&&(!kind||kind==='object'))fieldObjectEdit.ids.add(id);for(const objectId of fieldObjectEdit.ids){const before=fieldObjectEdit.before.find(object=>object.id===objectId),after=state.objects.find(object=>object.id===objectId);if(before&&after)baselineObjects=applyAuthoredFieldPatchV18(state,baselineObjects,objectId,after,before);}}
 fieldObjectEdit=null;if(!preservePhysics)invalidateSimulation(state);markDirty();refreshViews();renderInspector();
}
function restoreSnapshot(s){
 if(s.sourceChangeV25){restoreSourceHistoryV25(s);return;}
 const {robotPose,authoringObjects,armStartPose,...document}=clone(s);fieldObjectEdit=null;stop();Object.assign(state,document);
 resetProgramV14(state);resetSourceProgramV17(state);normalizeRobot(state.robot);baselineObjects=clone(authoringObjects||state.objects);
 if(armStartPose&&state.robot.manipulator?.kind===armStartPose.kind)state.sim.armStartPose=armStartPose;else delete state.sim.armStartPose;
 window.Robotics3D.resetSimulation(state,{preserveObjectPose:true});state.sim.paused=false;
 // History carries the visible robot pose separately from the next authored
 // launch pose. Restore both, then recreate physics from the restored scene.
 if(robotPose)Object.assign(state.sim,robotPose,{altitude:robotPose.y,slope:robotPose.pitch*180/Math.PI});
 invalidateSimulation(state);fieldManager?.initialize({restored:true});fieldAudio?.setEnabled(!!state.view.sound,state.sim);state.selected=null;
 refreshViews();renderToolbar();renderInspector();markDirty();if(state.field.image)warmFieldImage();
}
function navigateHistoryV25(from,to,message){
 if(!from.length||!flushProjectEditorsV25())return false;const snapshot=from.at(-1);
 const apply=()=>{try{if(from.at(-1)!==snapshot)return false;const opposite=oppositeHistoryV25(snapshot);restoreSnapshot(snapshot);from.pop();to.push(opposite);updateHistory();toast(message);return true;}catch(error){toast(error.message||'Не удалось восстановить действие. Текущая работа остаётся в проекте.');return false;}};
 // Source actions have a narrow inverse. Historical scene/assembly entries
 // restore the whole project, so protect any unsaved work before that restore.
 return savedProjectGuardV25&&!snapshot.sourceChangeV25?savedProjectGuardV25.run({all:true},apply):apply();
}
function undo(){return navigateHistoryV25(history,future,'Действие отменено');}
function redo(){return navigateHistoryV25(future,history,'Действие возвращено');}
function updateProjectDirtyV25({programOnly=false}={}){dirty=savedProjectGuardV25?(programOnly?savedProjectGuardV25.changedProgram(state.program):savedProjectGuardV25.changed({all:true})).length>0:true;updateSaveStatus();}
function flushProjectEditorsV25(){if(flushProgramEditorsV25(views,{includeHidden:true}))return true;toast('Переход отменён: программа не принята. Введённый текст и блоки остаются в редакторе.');return false;}
function programTransitionV25(details,apply){
 const source=programSourceSelectionV25(projectData());
 if(source.mode!==details.mode||source.control!==details.control)return false;
 return savedProjectGuardV25.run({sources:[source]},({choice,saved})=>apply({program:choice==='discard'&&details.kind==='representation'?restoreProgramSourceV25(state.program,saved,source):null}));
}
function fieldTransitionV25(context,apply){return context.intent==='lesson'?apply():savedProjectGuardV25.run({field:true},apply);}
function markDirty(){updateProjectDirtyV25();fieldManager?.refreshStatus();}
function updateSaveStatus(){const el=$('#saved-indicator');if(el)el.innerHTML=icon(dirty?'save':'check',14)+'<span>'+(dirty?'Есть изменения':lastSaved?'Сохранено '+lastSaved:'Проект открыт')+'</span>';}
function saveProject(expectedDocument=null,{notify=true}={}){
 if(!flushProgramEditorsV25(views,{includeHidden:true})){toast('Текст программы не принят. Исправьте ошибку в редакторе; введённый текст остаётся на месте.');return false;}
 try{
  const document=projectData();if(expectedDocument&&stableProjectValueV25(document)!==stableProjectValueV25(expectedDocument)){toast('Появились новые изменения. Сохраните текущий проект и повторите переход.');return false;}
  localStorage.setItem(STORE,JSON.stringify(document));savedProjectGuardV25?.markSaved(document);lastSaved=new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});dirty=false;updateSaveStatus();if(notify)toast('Проект сохранён в этом браузере');return true;
 }catch(error){diagnostics?.record('storage.failure',{error,operation:'project_save'});if(notify)toast('Не удалось сохранить проект в браузере. Все изменения остаются открытыми; проверьте доступ и свободное место в хранилище.');return false;}
}
function validateProject(d,{preserveAuthored=false}={}){
 if(!d||d.format!=='ASA-Robotics-Studio'||![1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19].includes(d.version))throw Error('Это не проект ASA Robotics Studio');
 d={...d,robot:migrateStarterLayoutV8(d.robot,d.version)};
 const f={...defaultField(),...(d.field||{})};f.shape=f.shape==='circle'?'circle':'rectangle';f.diameter=clamp(f.diameter||f.width,.5,12);f.color=/^#[0-9a-f]{6}$/i.test(f.color)?f.color:'#f1f0e9';f.border=f.border!==false;f.checkpointOrder=f.checkpointOrder!==false;f.stopAtFinish=false;if(f.shape==='circle')f.width=f.depth=f.diameter;f.width=clamp(f.width,f.shape==='circle'?.5:.6,12);f.depth=clamp(f.depth,f.shape==='circle'?.5:.6,12);f.gridStep=Number.isFinite(+f.gridStep)&&+f.gridStep>=.05&&+f.gridStep<=1?+f.gridStep:.3;if(f.gridAlignment!=='edge')delete f.gridAlignment;f.snapStep=[.005,.01,.05,.1,.3].includes(+f.snapStep)?+f.snapStep:.01;f.snapDistance=[.01,.015,.02].includes(+f.snapDistance)?+f.snapDistance:.015;f.surface=['white','light','dark'].includes(f.surface)?f.surface:'white';f.robotEditLocked=!!f.robotEditLocked;f.tileSize=clamp(Number.isFinite(+f.tileSize)?+f.tileSize:.3,.1,1);f.lineWidth=clamp(f.lineWidth||.02,.005,.08);f.lineColor=/^#[0-9a-f]{6}$/i.test(f.lineColor)?f.lineColor:'#252d3d';const savedStart=f.start||{};f.start={x:clamp(savedStart.x,-f.width/2+.12,f.width/2-.12),z:clamp(savedStart.z,-f.depth/2+.12,f.depth/2-.12),yaw:clamp(savedStart.yaw,-Math.PI*2,Math.PI*2)};for(const key of ['y','pitch','roll'])if(Number.isFinite(savedStart[key]))f.start[key]=clamp(savedStart[key],key==='y'?0:-Math.PI,key==='y'?5:Math.PI);
 if(f.image!==undefined&&f.image!==null)f.image=normalizeFieldImage(f.image);else delete f.image;
 let incomingParts=d.robot?.parts?clone(d.robot.parts):defaultRobotParts();
 if(d.version<9&&incomingParts.chassis==='chassis-round-160'&&incomingParts.battery==='battery-2x18650')incomingParts.battery=kitParts('round').battery;
 if(d.version<4){const defaults=defaultRobotParts();for(const slot of Object.keys(SLOT_LABELS)){const part=getComponent(incomingParts[slot]);if(!part||part.hidden||part.retired||part.legacyOnly||part.visible===false)incomingParts[slot]=defaults[slot]||null;}if(incomingParts.chassis===defaults.chassis){incomingParts.motorMounts=defaults.motorMounts;incomingParts.standoffs=defaults.standoffs;incomingParts.casterRiser=defaults.casterRiser;}incomingParts.controller='controller-uno';incomingParts.driver='driver-l298n';}
 const customParts=validateCustomParts(d.robot?.customParts||[]);
 const robot=normalizeRobot({inputs:d.robot?.inputs,driveModel:normalizeDriveModelV17(d.robot?.driveModel),manipulator:normalizeManipulator(d.robot?.manipulator),builderMode:d.robot?.builderMode==='custom'?'custom':'standard',customParts,customBaseId:customParts.some(p=>p.id===d.robot?.customBaseId)?d.robot.customBaseId:null,customRevision:Number(d.robot?.customRevision)||0,parts:incomingParts,placements:{},lineSensorCount:clamp(Math.round(d.robot?.lineSensorCount||(d.version>=6?2:3)),1,3),snapMounts:d.robot?.snapMounts!==false,...readAssemblySettings(d.robot,d.version),color:/^#[0-9a-f]{6}$/i.test(d.robot?.color)?d.robot.color:'#4263ed',explode:0});
 if(d.version>=4&&d.robot?.placements&&typeof d.robot.placements==='object'){for(const [slot,raw] of Object.entries(d.robot.placements)){if((!SLOT_LABELS[slot]&&!getCustomComponent(robot,slot))||!raw||typeof raw!=='object')continue;robot.placements[slot]={x:clamp(raw.x,-1,1),z:clamp(raw.z,-1,1),rotation:clamp(raw.rotation,-Math.PI*2,Math.PI*2),deck:['base','upper','underUpper','underside','mount','ground'].includes(raw.deck)?raw.deck:'base'};if(Number.isFinite(raw.y))robot.placements[slot].y=getCustomComponent(robot,slot)?clamp(raw.y,-1,1):clamp(raw.y,-.2,.3);}}
 if(d.robot?.sensorLayoutV27!==undefined){
   robot.sensorLayoutV27=clone(d.robot.sensorLayoutV27);
   const layout=getSensorLayoutV27(robot),mount=getRobotSensorMountCheckV27(robot);
   if(!layout.valid||!mount.valid)throw Error([...layout.issues,...mount.issues].map(issue=>issue.message).join(' · '));
 }
 if(d.version===1&&d.robot?.sensor===false)robot.parts.sensor=null;
 if(d.version===1&&d.robot?.topPlate===false)robot.parts.topPlate=null;normalizeRobot(robot);if(!preserveAuthored)adaptRearSupport(robot);
 if(!Array.isArray(d.objects)||d.objects.length>100)throw Error('В проекте недопустимое число предметов');
 const importedIds=new Set(),importId=(value,fallback)=>{let id=typeof value==='string'&&/^[a-zA-Z0-9._:-]{1,100}$/.test(value)&&!importedIds.has(value)?value:fallback;while(importedIds.has(id))id+='-copy';importedIds.add(id);return id;};
 const objects=d.objects.map((o,i)=>normalizeFieldObject(o,importId(o?.id,'import-'+i),f)).filter(Boolean);
 const lines=(Array.isArray(d.lines)?d.lines:(d.version===1?window.Robotics3D.defaultLines?.()||[]:[])).slice(0,120).map((l,i)=>normalizeFieldMark(l,importId(l?.id,'line-import-'+i),f)).filter(Boolean);
 for(const line of lines)if(line.surface?.kind==='object'&&!objects.some(object=>object.id===line.surface.objectId))throw Error('Разметка ссылается на отсутствующий предмет');
 const c={powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true};for(const k of Object.keys(c))c[k]=d.circuit?.[k]!==false;
 const program=normalizeProgramV14(d.program||{});
 const robotProgramBank={};for(const family of ['mobile',...MANIPULATOR_PRESETS.map(p=>p.id)])if(d.robotProgramBank?.[family])robotProgramBank[family]=normalizeProgramV14(d.robotProgramBank[family]);
 const layout=defaultLayout();if(d.layout){layout.sensorDetailsExpanded=d.layout.sensorDetailsExpanded===true;layout.previewCameras=normalizePreviewCamerasV26(d.layout.previewCameras);for(const k of ['observerWidth','inspectorWidth','programObserverWidth'])if(d.layout[k])layout[k]=clamp(d.layout[k],180,1800);layout.programSecondaryAuto=d.layout.programSecondaryAuto!==false;for(const k of Object.keys(labels))if(Array.isArray(d.layout.previewExplicit?.[k]))layout.previewExplicit[k]=d.layout.previewExplicit[k].slice(0,2).map(v=>v===true);layout.ratio=clamp(d.layout.ratio||1.55,.18,5.5);layout.observerHidden=!!d.layout.observerHidden;layout.inspectorHidden=!!d.layout.inspectorHidden;layout.mobileFieldDockCollapsed=d.layout.mobileFieldDockCollapsed===true;layout.mobileProgramPreviewOpen=d.layout.mobileProgramPreviewOpen===true;for(const k of Object.keys(labels))if(Array.isArray(d.layout.previews?.[k]))layout.previews[k]=d.layout.previews[k].slice(0,2).map(x=>previewLabels[x]?x:'field');if(d.layout.previewExplicit&&!d.layout.previewExplicit.field?.[0]&&layout.previews.field[0]==='electronics')layout.previews.field[0]='program';}
 if(layout.previews.program.length<2)layout.previews.program.push(program.control==='arduino'?'electronics':'robot');
 return {name:String(d.name||'Мой робот').slice(0,60),tab:'field',robot,robotProgramBank,field:f,lines,objects,circuit:c,program,layout,view:{grid:d.view?.grid!==false,checkpoints:d.view?.checkpoints!==false,checkpointNumbers:d.view?.checkpointNumbers!==false,rays:d.version>=12&&d.view?.rays===true,lineSensors:d.view?.lineSensors===true,trail:d.view?.trail!==false,sound:d.view?.sound===true,finishEffects:d.view?.finishEffects!==false,centerMass:!!d.view?.centerMass}};
}
diagnostics=createStudioDiagnosticsV17({getState:()=>state,document,environment:window});diagnostics.attach(window);
try{const raw=localStorage.getItem(STORE)||localStorage.getItem('asa-robotics-studio-v16')||localStorage.getItem('asa-robotics-studio-v15')||localStorage.getItem('asa-robotics-studio-v14')||localStorage.getItem('asa-robotics-studio-v13')||localStorage.getItem('asa-robotics-studio-v12')||localStorage.getItem('asa-robotics-studio-v11')||localStorage.getItem('asa-robotics-studio-v10')||localStorage.getItem('asa-robotics-studio-v9')||localStorage.getItem('asa-robotics-studio-v8')||localStorage.getItem('asa-robotics-studio-v7')||localStorage.getItem('asa-robotics-studio-v6')||localStorage.getItem('asa-robotics-studio-v5')||localStorage.getItem('asa-robotics-studio-v4')||localStorage.getItem('asa-robotics-studio-v3')||localStorage.getItem('asa-robotics-studio-v2')||localStorage.getItem('asa-robotics-studio-v1');if(raw){const saved=JSON.parse(raw);Object.assign(state,validateProject(saved));state.tab='field';baselineObjects=clone(state.objects);lastSaved='ранее';}}catch(e){diagnostics?.record('storage.failure',{error:e,operation:'project_restore'});console.info('Saved project skipped:',e.message);}
function mergePatch(patch,{record=true,inspector=true,sourceReplacement=false}={}){
 // Editor layout and text are local drafts, not changes to the simulated circuit.
 // Keep typing and dragging a splitter out of scene rebuilds and global undo.
 if(Object.keys(patch).length===1&&patch.program&&Object.keys(patch.program).length&&Object.keys(patch.program).every(key=>['codeDrafts','editorLayout','mode'].includes(key))){
  try{const accepted=normalizeProgramUiV17({...state.program,...patch.program});patch={...patch,program:{...patch.program,...('codeDrafts' in patch.program?{codeDrafts:accepted.codeDrafts}:{}),...('editorLayout' in patch.program?{editorLayout:accepted.editorLayout}:{})}};}catch(error){toast(error.message);return false;}
  if(sourceReplacement)checkpointProgramSourceV25();
  const executionChanged=(patch.program.mode&&patch.program.mode!==state.program.mode)||('codeDrafts' in patch.program&&state.program.mode!=='blocks');
  if(executionChanged){if(state.sim.running)pause();resetProgramV14(state);resetSourceProgramV17(state);state.sim.paused=false;delete state.sim.armResumeTargets;}
  Object.assign(state.program,patch.program);updateProjectDirtyV25({programOnly:!state.sim.running});return true;
 }
 const previousProgramMode=state.program.control;
 const programExecutionChanged=!!patch.program&&['workspace','control','pattern','speed','threshold','turn','avoid'].some(key=>key in patch.program);
 if(programExecutionChanged){try{patch={...patch,program:normalizeProgramV14({...state.program,...patch.program})};}catch(error){toast(error.message);return false;}}
 if(record){if(sourceReplacement)checkpointProgramSourceV25();else checkpoint();}
 for(const k of ['robot','circuit','program','view','field'])if(patch[k])Object.assign(state[k],patch[k]);
 if(patch.program?.control&&state.program.control!==previousProgramMode&&state.layout.programSecondaryAuto){state.layout.previews.program[1]=state.program.control==='arduino'?'electronics':'robot';if(state.tab==='program')queueMicrotask(renderWorkspace);}
 normalizeRobot(state.robot);if(patch.robot){pause();invalidateSimulation(state);resetProgramV14(state);resetSourceProgramV17(state);}if(programExecutionChanged){pause();resetProgramV14(state);resetSourceProgramV17(state);state.sim.paused=false;delete state.sim.armResumeTargets;}
 refreshViews();if(inspector)renderInspector();renderToolbar();markDirty();return true;
}
function renderShell(){
 studioSettingsV26?.close('render');closeMenu();
 document.body.dataset.activeTab=state.tab;
 $('#app').innerHTML='<div class="app"><header class="header"><div class="brand">'+icon('cube',26)+'<span>ASA</span> LAB</div><div class="project-title"><small>Robotics Studio</small><strong>'+esc(state.name)+'</strong></div><nav class="topnav" aria-label="Разделы лаборатории">'+Object.keys(labels).map(k=>'<button type="button" class="nav-tab '+(state.tab===k?'active':'')+'" data-tab="'+k+'" title="'+labels[k]+'" aria-label="'+labels[k]+'" aria-selected="'+(state.tab===k)+'">'+icon(tabIcons[k],19)+labels[k]+'</button>').join('')+'</nav><div class="header-actions"><span id="saved-indicator" class="saved-indicator"></span>'+ib('help','help','Как пользоваться')+button('save','save','Сохранить','primary')+ib('menu','menu','Файл проекта')+studioUserAvatarMarkupV26()+'</div></header><div class="toolbar" id="toolbar"></div><main id="workspace" class="workspace"></main></div>';
 renderToolbar();renderWorkspace();updateSaveStatus();updateHistory();
}
function formatTime(s){return String(Math.floor(s/60)).padStart(2,'0')+':'+String(Math.floor(s)%60).padStart(2,'0')+'.'+Math.floor(s%1*10);}
function robotPresetSelect(){const current=state.robot.manipulator?robotProgramFamilyV21(state.robot):getRobotPresetId(state.robot);return '<select class="robot-preset-select" data-robot-preset aria-label="Модель робота">'+[['user','Авторская · TT'],['round','Круглая · N20'],...manipulatorSelectionPresetsV23(state.robot).map(p=>[p.id,'Манипулятор · '+p.label.toLowerCase()]),['custom','Своя сборка']].map(([v,t])=>'<option value="'+v+'" '+(current===v?'selected':'')+'>'+t+'</option>').join('')+'</select>';}

function fieldToolButton(tool,ico,name){return ['select','camera'].includes(tool)?'<button type="button" class="tool-labelled '+(state.tool===tool?'active':'')+'" data-action="tool-'+tool+'" aria-label="'+esc(name)+'" aria-pressed="'+(state.tool===tool)+'" title="'+esc(tool==='camera'?'Вращать камеру · правая кнопка мыши':name)+'">'+icon(ico,18)+'<span>'+(tool==='select'?'Предметы':'Камера')+'</span></button>':ib('tool-'+tool,ico,name,state.tool===tool?'active':'');}
function renderToolbar(){
 if(!$('#toolbar'))return;const tab=state.tab;
 let left=tab==='program'&&compactViewport.matches?programPreviewToggleMarkupV24(state.layout.mobileProgramPreviewOpen):ib('toggle-observer','panel','Показать или скрыть связанные виды',!state.layout.observerHidden?'active':'');
 if(tab==='program')left+='<div data-program-toolbar-slot></div>';
 if(tab!=='program')left+='<div class="tool-separator"></div><div class="history-actions">'+ib('undo','undo','Отменить (Ctrl+Z)')+ib('redo','redo','Вернуть (Ctrl+Shift+Z)')+'</div><div class="tool-separator"></div>';
 if(tab==='field')left+='<div class="tool-group field-tools">'+fieldTools.map(([tool,ico,name])=>fieldToolButton(tool,ico,name)).join('')+'<div class="tool-separator"></div>'+ib('duplicate','duplicate','Дублировать выбранное (Ctrl+D)')+ib('paste','clipboard','Вставить из буфера (Ctrl+V)')+ib('delete','trash','Удалить выбранное')+ib('snap-field','magnet','Мягкая привязка · Alt временно отключает',state.field.snapEnabled?'active':'')+'<div class="tool-separator"></div>'+ib('camera-perspective','cube','Перспектива поля',fieldCamera==='perspective'?'active':'')+ib('camera-top','topview','Вид поля сверху',fieldCamera==='top'?'active':'')+ib('camera-follow','robot','Следовать за роботом',fieldCamera==='follow'?'active':'')+ib('camera-first-person','frontview','От первого лица',fieldCamera==='first-person'?'active':'')+ib('fit','fit','Показать поле целиком')+'</div>';
 if(tab==='robot')left+=robotPresetSelect()+'<div class="robot-tool-group">'+ib('robot-select','select','Выбрать деталь',state.tool==='select'?'active':'')+(state.robot.manipulator?'':ib('robot-move','move','Переместить деталь',state.tool==='move-part'?'active':''))+ib('robot-camera','hand','Вращать камеру',state.tool==='camera'?'active':'')+'<div class="tool-separator"></div>'+button('camera-perspective','','3D',robotCamera==='perspective'?'active':'','Перспектива')+ib('camera-top','topview','Вид сверху',robotCamera==='top'?'active':'')+ib('camera-front','frontview','Вид спереди',robotCamera==='front'?'active':'')+ib('fit','fit','Показать сборку целиком')+ib('robot-measure','ruler','Линейка',state.tool==='measure'?'active':'')+'<div class="tool-separator"></div>'+(state.robot.manipulator?'':ib('explode','layers','Разнести сборку',state.robot.explode>0?'active':'')+ib('center-mass','target','Показать центр масс',state.view.centerMass?'active':''))+'</div>';

 if(tab==='electronics')left+='<div class="tool-group"><span class="catalog-toolbar-label">'+icon('chip',16)+'Готовая схема</span>'+ib('fit','fit','Вся схема')+'</div>';

 $('#toolbar').innerHTML='<div class="toolbar-left" role="toolbar" aria-label="Инструменты рабочего пространства">'+left+'</div><div class="sim-controls">'+courseResultsMarkupV21()+button('play',state.sim.running?'stop':'play',state.sim.running?'Стоп':state.sim.paused?'Продолжить':'Запуск','run-control '+(state.sim.running?'stop-control':'green'))+ib('pause','pause',state.sim.paused?'Продолжить после паузы':'Пауза',state.sim.paused?'active paused-control':'pause-control')+button('reset','reset','Сброс','outlined')+'<span class="sim-time" id="sim-time">'+formatTime(state.sim.time)+'</span>'+(tab==='program'?'':ib('toggle-inspector','panel','Показать или скрыть компоненты',!state.layout.inspectorHidden?'active':''))+'</div>';
 if(tab==='program')mainView?.attachToolbar?.($('[data-program-toolbar-slot]'));
 $('[data-action="pause"]').disabled=!state.sim.running&&!state.sim.paused;$('[data-action="pause"]').setAttribute('aria-pressed',String(!!state.sim.paused));const paste=$('[data-action="paste"]');if(paste)paste.disabled=!fieldClipboard;const snap=$('[data-action="snap-field"]');snap?.setAttribute('aria-pressed',String(!!state.field.snapEnabled));updateHistory();updateCourseResultsV21($('[data-course-results]'),state);
}
function setTab(tab){if(!labels[tab]||tab===state.tab)return;if(!flushProgramEditorsV25(views,{includeHidden:true})){toast('Переход отменён: исправьте ошибку в редакторе программы. Текст остаётся в открытом редакторе.');return false;}state.tab=tab;document.body.dataset.activeTab=tab;state.tool='select';searchQuery='';$$('.nav-tab').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-selected',String(b.dataset.tab===tab));});renderToolbar();renderWorkspace();}
function disposeViews(){observationPickerV23?.dispose();observationPickerV23=null;constructorUI?.disposeViews();fieldUI?.disposeViews();for(const v of views){v.inputControls?.dispose();v.inputs?.dispose();v.api?.dispose?.();}views=[];mainView=null;}
function normalizeSelection(sel){if(sel?.kind!=='part')return sel;const aliases={board:'controller','line-sensor':'lineSensor','motor-left':'motorLeft','motor-right':'motorRight','wheel-left':'wheelLeft','wheel-right':'wheelRight'};return {...sel,id:aliases[sel.id]||sel.id};}
function select(sel){state.selected=normalizeSelection(sel);if(state.tab==='field')fieldUI?.select(state.selected);if(state.tab==='robot')constructorUI?.selectSlot(state.selected?.kind==='part'?state.selected.id:null);if(state.selected?.kind==='part'){selectedSlot=state.selected.id;const id=state.robot.parts[selectedSlot]||(getCustomComponent(state.robot,selectedSlot)?selectedSlot:null);if(id){selectedCatalogId=id;partCategory=getComponent(id)?.category||partCategory;}if(state.tab==='robot')robotPane='assembly';}refreshViews();renderInspector();if(state.tab!=='robot')$('#inspector')?.scrollTo({top:0});updateSelectionChip();}
function makeView(container,kind,mini=false,previewIndex=0){
 let api;try{
 const opts={state,mini,onCameraChange:preset=>{if(kind==='field'&&mini){state.layout.previewCameras??={};(state.layout.previewCameras[state.tab]??=[])[previewIndex]=preset;for(const button of container.closest?.('.preview-card')?.querySelectorAll('[data-preview-camera]')||[])button.setAttribute('aria-pressed',String(button.dataset.previewCamera===preset));markDirty();}else if(kind==='field'){fieldCamera=preset;renderToolbar();}},onMeasurementClose:()=>setRobotTool('select'),onSelect:select,onPartMove:handlePartMove,onEditStart:editStart,onEditEnd:editEnd,onImageMove:image=>{if(!state.field.image)return;const next=normalizeFieldImage(image);createFieldDocument({...state,field:{...state.field,image:next}},{objects:baselineObjects});state.field.image=next;markDirty();refreshViews();},onMove:(id,coords)=>{const o=state.objects.find(x=>x.id===id);if(!o||o.editLocked)return;fieldObjectEdit?.ids.add(id);Object.assign(o,applyFieldPropertyPatch(o,coords));if(['width','depth','height','radius','quaternion'].some(k=>k in coords))invalidateSimulation(state);markDirty();},onLineCreate:line=>{if(state.lines.length>=120){toast('Сначала удалите лишние линии: предел 120 штрихов.');return;}if(line.surface?.kind==='object'&&!state.objects.some(object=>object.id===line.surface.objectId)){toast('Предмет под линией больше не существует');return;}state.lines.push({...line,id:line.id||uid('line')});markDirty();},onLineMove:(id,patch)=>{const line=state.lines.find(l=>l.id===id);if(line){Object.assign(line,patch);markDirty();}},onLineDelete:id=>{state.lines=state.lines.filter(x=>x.id!==id);state.selected=null;markDirty();},onStartChange:(start,{preserveSim=false}={})=>{if(isRobotPoseLockedV19(state))return;state.field.start={...state.field.start,...start};if(!preserveSim){state.sim.x=start.x;state.sim.z=start.z;state.sim.yaw=start.yaw??state.sim.yaw;for(const key of ['y','pitch','roll'])if(Number.isFinite(start[key]))state.sim[key]=start[key];if(!Number.isFinite(start.y))placeRobotOnSurface(state,start.x,start.z,start.yaw??state.sim.yaw);}markDirty();},onAddObject:(type,coords)=>addObject(type,coords),onChange:(patch,options={})=>mergePatch(patch,{...options,inspector:state.tab!=='program'})};
 if(kind==='field'||kind==='robot')api=window.Robotics3D.createView(container,{...opts,kind});
 if(kind==='electronics')api=window.RoboticsEditors.createCircuit(container,opts);
 if(kind==='program'&&mini)api=createProgramObserverV29(container,state);
 if(kind==='program'&&!mini)api=window.RoboticsEditors.createProgram(container,{...opts,onProgramTransition:programTransitionV25,onLoadExample:(id,{mode,control,intent})=>intent==='lesson'?loadProgramTaskV25(id,{mode,control}):false});
 if(kind==='program'&&!mini)api?.attachToolbar?.($('[data-program-toolbar-slot]'));
 if(kind==='drawing')api=createDrawingViewV21(container,opts);
 if(api){const view={api,kind,container,mini,previewIndex};views.push(view);api.setTool?.(mini?'select':state.tool);if(kind==='field')api.setCamera?.(mini?previewCameraV26(state,previewIndex):fieldCamera);else if(!mini&&kind==='robot')api.setCamera?.(robotCamera);if(kind==='field'&&typeof api.screenToField==='function'&&container?.addEventListener){const isActive=()=>view.active!==false&&['field','program'].includes(state.tab)&&!$('#modal-root').children.length;view.inputs=installManipulatorInputsV20({target:container,getState:()=>state,toField:(x,y)=>api.screenToField(x,y),isActive});view.inputControls=createStudioInputControlsV21({container,input:view.inputs,getState:()=>state,isActive,primary:!mini});}}
 }catch(e){console.error(e);container.innerHTML='<div class="empty-error"><strong>Не удалось открыть представление</strong><p>'+esc(e.message)+'</p></div>';}
 return api;
}
function previewCard(kind,index,program=false){
 return '<section class="preview-card" data-preview-kind="'+kind+'" data-preview-index="'+index+'">'+observationHeaderMarkupV23(kind,index,{camera:previewCameraV26(state,index),sensorDetailsExpanded:state.layout.sensorDetailsExpanded})+'<div class="preview-host" id="preview-'+index+'"></div>'+(kind==='robot'&&!state.robot.manipulator&&state.robot.parts.servo?servoControlHTML('preview'):'')+'</section>';
}
let observerKindsV21='';
function renderWorkspace(){
 if(!flushProgramEditorsV25(views,{includeHidden:true}))return false;
 observerKindsV21=studioObserverKindsV24(state,compactViewport.matches,drawingPreviewKindsV21(state)).join(':');disposeViews();const w=$('#workspace'),program=state.tab==='program';
 w.className='workspace'+(program?' program-layout':'')+(state.layout.observerHidden?' hide-observer':'')+(state.layout.inspectorHidden?' hide-inspector':'');
 w.style.removeProperty('grid-template-columns');for(const [css,k] of [['observer-width','observerWidth'],['inspector-width','inspectorWidth'],['preview-ratio','ratio']])w.style.setProperty('--'+css,k==='ratio'?state.layout[k]:state.layout[k]+'px');
 if(state.layout.programObserverWidth)w.style.setProperty('--program-observer-width',state.layout.programObserverWidth+'px');else w.style.removeProperty('--program-observer-width');
 const kinds=studioObserverKindsV24(state,compactViewport.matches,drawingPreviewKindsV21(state));
 w.innerHTML='<aside class="observation" aria-label="Связанные виды"><div class="observer-body">'+kinds.map((k,i)=>(i?'<div class="horizontal-resizer" id="preview-resizer" role="separator" aria-label="Высота окон" tabindex="0"></div>':'')+previewCard(k,i,false)).join('')+'</div>'+'</aside><div class="resizer observer-resizer" id="observer-resizer" role="separator" aria-label="Ширина наблюдения" tabindex="0"></div><section class="main-panel" aria-label="'+labels[state.tab]+'"><div class="main-host" id="main-host"></div></section><div class="resizer inspector-resizer" id="inspector-resizer" role="separator" aria-label="Ширина компонентов" tabindex="0"></div><aside class="inspector" id="inspector" aria-label="Компоненты и свойства"></aside>';
 syncStudioLayoutV24(w,state,compactViewport.matches);
 if(studioObserverVisibleV24(state,compactViewport.matches))kinds.forEach((k,i)=>makeView($('#preview-'+i),k,true,i));mainView=makeView($('#main-host'),state.tab,false);
 if(['field','robot'].includes(state.tab))addViewportChrome();if(state.tab==='electronics')addCircuitChrome();renderInspector();bindResizers();if(w.ownerDocument?.createElement&&!(compactViewport.matches&&program))observationPickerV23=createObservationPickerV23(w,{onSelect:(index,kind)=>{if(!previewLabels[kind])return;state.layout.previews[state.tab][index]=kind;(state.layout.previewExplicit[state.tab]??=[])[index]=true;if(state.tab==='program'&&index===1)state.layout.programSecondaryAuto=false;renderWorkspace();markDirty();}});syncViewVisibility();updateMetrics();updateSelectionChip();
}
function setPreviewCameraV26(index,preset){
 if(!Number.isInteger(index)||index<0||index>1||!['top','perspective','robot','follow','first-person'].includes(preset))return false;
 const view=views.find(view=>view.mini&&view.kind==='field'&&view.previewIndex===index);
 if(!view||view.active===false)return false;
 state.layout.previewCameras??={};(state.layout.previewCameras[state.tab]??=[])[index]=preset;
 view.api.setCamera?.(preset);
 for(const button of view.container.closest?.('.preview-card')?.querySelectorAll('[data-preview-camera]')||[])button.setAttribute('aria-pressed',String(button.dataset.previewCamera===preset));
 markDirty();return true;
}
function returnRobotFromPreviewV26(index){
 if(!views.some(view=>view.mini&&view.kind==='field'&&view.previewIndex===index&&view.active!==false))return false;
 stop();return returnRobotToStartV18();
}
function addViewportChrome(){
 if(state.tab!=='field')return;
 $('.main-panel').insertAdjacentHTML('beforeend','<div class="fu-scale" aria-label="Масштаб поля"><span data-field-scale-label>30 см</span><i data-field-scale-bar></i></div>'+ (!state.robot.manipulator&&state.robot.parts.servo?'<details class="fu-servo-mobile"><summary title="Проверить толкатель">'+icon('servo',16)+'</summary>'+servoControlHTML('compact')+'</details>':''));
}
function addCircuitChrome(){$('.main-panel').insertAdjacentHTML('beforeend','<div class="view-bottom"><span></span><div class="zoom-controls">'+ib('zoom-out','minus','Отдалить схему')+ib('zoom-in','plus','Приблизить схему')+'</div></div>');}
function selectionName(){const s=state.selected;if(!s)return '';if(s.kind==='part')return SLOT_LABELS[s.id]||'Деталь';if(s.kind==='image')return state.field.image?.name||'Изображение';if(s.kind==='line')return state.lines.find(l=>l.id===s.id)?.text!==undefined?'Надпись':'Линия';if(s.kind==='robot')return 'Робот';return fieldObjectName(state.objects.find(x=>x.id===s.id));}
function updateSelectionChip(){const el=$('#selection-chip');if(el){el.classList.toggle('visible',!!state.selected);el.innerHTML=icon(state.selected?.kind==='line'?'line':'cube',14)+esc(selectionName())+ib('clear-selection','close','Снять выделение');}}
function refreshViews(){if(observerKindsV21!==studioObserverKindsV24(state,compactViewport.matches,drawingPreviewKindsV21(state)).join(':')){renderWorkspace();return;}for(const v of views){if(v.active!==false)v.api?.setState(state);v.inputControls?.refresh();}updateMetrics();updateSelectionChip();}
function servoControlHTML(kind){return '<div class="preview-servo '+kind+'"><span>'+icon('servo',14)+'Толкатель</span><input type="range" min="0" max="180" step="1" data-field-servo-angle aria-label="Угол толкателя" value="'+Math.round(state.robot.servoAngle||0)+'"><output data-field-servo-output>'+Math.round(state.robot.servoAngle||0)+'°</output>'+(state.field.preset==='pusher'?'<button type="button" data-action="servo-push" title="Толкнуть · '+(state.field.servoTargetAngle||110)+'°" aria-label="Толкнуть мяч">'+icon('play',12)+'</button>':'')+'</div>';}
function ensureObserverViews(){
 if(!studioObserverVisibleV24(state,compactViewport.matches))return;
 const kinds=studioObserverKindsV24(state,compactViewport.matches,drawingPreviewKindsV21(state));
 for(let i=0;i<kinds.length;i++){const host=$('#preview-'+i);if(host&&!views.some(v=>v.container===host))makeView(host,kinds[i],true,i);}
}
function syncViewVisibility(){
 syncStudioLayoutV24($('#workspace'),state,compactViewport.matches);
 for(const v of views){
  const active=!document.hidden&&(!v.mini||(studioObserverVisibleV24(state,compactViewport.matches)&&!v.container.closest('.preview-card')?.classList.contains('collapsed')));
  const changed=v.active!==active;v.active=active;v.api?.setActive?.(active);v.inputControls?.refresh();
  if(active&&changed){v.api?.resize?.();v.api?.setState?.(state);}
 }
 fieldUI?.setActive?.(!document.hidden&&(compactViewport.matches&&state.tab==='field'?!studioFieldDockCollapsedV24(state,true):!state.layout.inspectorHidden));
 fieldUI?.refreshLayout?.();
}
function copySelected(){
 const sel=state.selected;if(!sel||!['object','line'].includes(sel.kind)){toast('Выберите предмет, линию или надпись');return;}
 const value=(sel.kind==='object'?state.objects:state.lines).find(o=>o.id===sel.id);if(!value)return;
 fieldClipboard={kind:sel.kind,value:clone(value),copies:0};renderToolbar();fieldUI?.refreshPanel();toast('Скопировано. Ctrl+V вставит копию на поле.');
}
function pasteSelection(){
 if(!fieldClipboard)return;const {kind,value}=fieldClipboard,items=kind==='object'?state.objects:state.lines;
 if(items.length>=(kind==='object'?100:120)){toast('Достигнут предел предметов или разметки на поле');return;}
 if(kind==='line'&&value.surface?.kind==='object'&&!state.objects.some(object=>object.id===value.surface.objectId)){toast('Не удалось вставить: предмет под скопированной линией удалён');return;}
 checkpoint();pause();const shift=.15*(++fieldClipboard.copies);
 let item;
 if(kind==='line')item={...translatedFieldMark(clone(value),shift,shift,state.field,state.objects),id:uid('line')};
 else{const ext=getFieldObjectExtents(value);item={...clone(value),id:uid('obj'),editLocked:false,x:clamp(value.x+shift,-state.field.width/2+ext.x,state.field.width/2-ext.x),z:clamp(value.z+shift,-state.field.depth/2+ext.z,state.field.depth/2-ext.z)};window.Robotics3D.placeFieldObject(state,item,item.x,item.z);}
 items.push(item);if(kind==='object')baselineObjects=addAuthoredFieldObjectV18(baselineObjects,item);state.selected={kind,id:item.id};editEnd();fieldUI?.select(state.selected);
}
function addTextMark(){
 if(state.lines.length>=120){toast('Сначала удалите лишнюю разметку: предел 120 элементов');return;}
 checkpoint();pause();const mark={id:uid('text'),text:'Подпись',x:0,z:0,fontSize:.08,color:state.field.lineColor,rotation:0};
 state.lines.push(mark);state.selected={kind:'line',id:mark.id};editEnd();fieldUI?.select(state.selected);
 const input=$('[aria-label="Надпись на поле"]');input?.focus();input?.select();
}
function editLineMark(id,key,value,{record=true,refreshPanel=true}={}){
 const line=state.lines.find(l=>l.id===id);if(!line)return;let patch={};
 if(key==='lineWidth')patch.width=clamp(value,5,80)/1000;
 else if(key==='lineColor'&&/^#[0-9a-f]{6}$/i.test(value))patch.color=value;
 else if(key==='text')patch.text=String(value).trim().slice(0,80)||'Подпись';
 else if(key==='fontSize')patch.fontSize=clamp(value,2,30)/100;
 else if(key==='textRotation')patch.rotation=clamp(value,-1440,1440)*Math.PI/180;
 else return;
 if(record)checkpoint();pause();Object.assign(line,patch);refreshViews();if(refreshPanel)fieldUI?.refreshPanel();markDirty();
}
function toggle(key,label,value,disabled=false){return '<div class="property-row"><label for="set-'+key+'">'+label+'</label><input id="set-'+key+'" data-setting="'+key+'" type="checkbox" '+(value?'checked':'')+' '+(disabled?'disabled':'')+'></div>';}
function num(key,label,value,step=1,min=-10000,max=10000){return '<div class="property-row"><label for="set-'+key+'">'+label+'</label><input id="set-'+key+'" data-setting="'+key+'" type="number" step="'+step+'" min="'+min+'" max="'+max+'" value="'+value+'"></div>';}
function range(key,label,value,min,max,unit=''){return '<div class="range-row"><label>'+label+'<output id="out-'+key+'">'+value+unit+'</output></label><input type="range" aria-label="'+label+'" data-setting="'+key+'" data-unit="'+unit+'" min="'+min+'" max="'+max+'" step="1" value="'+value+'"></div>';}
function assemblyIssuesHTML(){const issues=getAssemblyIssues(state.robot);if(!issues.length)return '<div class="assembly-ready">'+icon('check',16)+'Сборка готова к опыту</div>';return '<div class="assembly-issues">'+issues.map(x=>'<div class="assembly-issue '+x.severity+'">'+icon(x.severity==='error'?'close':'tune',13)+esc(x.text)+'</div>').join('')+'</div>';}
function renderElectronicsInspector(){
 const {robot,circuit}=state;
 const connection=(label,value)=>'<dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd>';
 const module=(label,value)=>'<li><span>'+esc(label)+'</span><b>'+esc(value)+'</b></li>';
 const moduleName=id=>getComponent(id)?.label||'Не установлен';
 let pins='',modules='';
 if(robot.manipulator){
  MANIPULATOR_PIN_MAP_V15.joints.forEach((pin,index)=>{pins+=connection('Сустав J'+(index+1),'D'+pin);});
  pins+=connection('Захват','D'+MANIPULATOR_PIN_MAP_V15.gripper);
  modules=module('Контроллер','Arduino Uno')+module('Манипулятор',robot.manipulator.kind==='parallel'?'Параллельный':'Шарнирный');
 }else{
  pins=connection('Скорость колёс · PWM','D5 · D6')+connection('Направление слева','D4 · D7')+connection('Направление справа','D8 · D12');
  modules=['controller','driver','battery'].map(slot=>module(SLOT_LABELS[slot],moduleName(robot.parts[slot]))).join('');
  const layout=getSensorLayoutV27(robot);
  for(const channel of [...layout.ranges,...layout.lines]){
   const range=channel.id.startsWith('range-'),label=(range?'Дальномер':'Датчик линии')+' · '+channel.label;
   const signals=range?Object.entries(channel.pins).map(([role,pin])=>(role==='signal'?'SIG':role.toUpperCase())+' '+(pin==null?'—':/^\d+$/.test(pin)?'D'+pin:pin)).join(' · '):channel.pin;
   const connected=channel.connected!==false&&circuit?.[range?'sensorConnected':'lineSensorConnected']!==false;
   pins+=connection(label,signals+(channel.usable===false?' · конфликт выводов':connected?'':' · отключён'));
   modules+=module(label,moduleName(channel.part));
  }
  if(robot.parts.servo)pins+=connection('Сервопривод','D3');
 }
 const note=state.program.control==='arduino'?'Команды программы обращаются к выводам Arduino. Соединения схемы фиксированы.':'Готовая схема связывает команды программы с установленными модулями.';
 return '<header class="inspector-heading"><h2>Схема робота</h2>'+ib('tab-robot','robot','Открыть конструктор')+'</header><section class="section"><div class="electronics-mode-note">'+note+'</div></section><section class="section"><h3>Подключения Arduino</h3><dl class="electronics-pin-list">'+pins+'</dl></section><section class="section"><h3>Установленные модули</h3><ul class="part-list">'+modules+'</ul>'+button('tab-program','code','Открыть программу','soft full')+'</section>'+assemblyIssuesHTML();
}
function virtualInputsHTMLV21(){return '<section class="section virtual-inputs-v21"><h3>Виртуальные датчики</h3><label><input type="checkbox" data-virtual-input="keyboard" '+(state.robot.inputs.keyboard?'checked':'')+'> Клавиатура и экранные клавиши</label><label><input type="checkbox" data-virtual-input="pointer" '+(state.robot.inputs.pointer?'checked':'')+'> Указатель на поле</label><p>Программа получает только включённые входы. Экранные клавиши доступны на поле, в том числе на телефоне.</p></section>';}
function renderInspector(){const el=$('#inspector');if(!el)return;if(state.tab==='robot'&&constructorUI){constructorUI.render(el,$('.main-panel'));return;}if(state.tab==='field'&&fieldUI){fieldUI.render(el,$('.main-panel'));return;}el.innerHTML=state.tab==='electronics'?renderElectronicsInspector():'';}
function addObject(value,coords=null){
 const spec=typeof value==='object'?value:getFieldVariant(coords?.variantId||value);if(!spec)return null;
 if(state.objects.length>=100){toast('На поле уже 100 предметов.');return null;}checkpoint();pause();
 const x=coords?.x??spec.x??0,z=coords?.z??spec.z??.35;
 const o=normalizeFieldObject({...spec,variantId:spec.variantId||spec.id,x,z},uid('obj'),state.field);if(!o)return null;
 if(o.type==='zone'&&o.zoneType==='checkpoint'&&!['preview','draft'].includes(spec.id))o.sequence=1+Math.max(0,...state.objects.filter(p=>p.type==='zone'&&p.zoneType==='checkpoint').map(p=>Number(p.sequence)||0));
 state.objects.push(o);window.Robotics3D.placeFieldObject(state,o,x,z,{preserveElevation:!coords});baselineObjects=addAuthoredFieldObjectV18(baselineObjects,o);invalidateSimulation(state);state.selected={kind:'object',id:o.id};refreshViews();renderInspector();fieldUI?.select(state.selected);markDirty();return o;
}
function editFieldObject(id,patch,{record=true,refreshPanel=true}={}){
 const index=state.objects.findIndex(o=>o.id===id);if(index<0)return;
 const previous=state.objects[index];
 const transform=['x','y','z','rotation','quaternion','physicsPosition','width','depth','height','radius','variantId','type'];
 if(previous.editLocked&&transform.some(k=>Object.prototype.hasOwnProperty.call(patch,k))&&!Object.prototype.hasOwnProperty.call(patch,'editLocked')){toast('Откройте замок, чтобы изменить положение или размеры');return;}
 if(record)checkpoint();
 if(Object.keys(patch).every(k=>k==='editLocked')){previous.editLocked=!!patch.editLocked;const base=baselineObjects.find(o=>o.id===id);if(base)base.editLocked=previous.editLocked;refreshViews();fieldUI?.refreshPanel();markDirty();return;}
 pause();
 const merged=applyFieldPropertyPatch(previous,patch,{snap:false,step:state.field.snapStep||.01,replaceVariant:!!patch.variantId&&patch.variantId!==previous.variantId});
 const next=normalizeFieldObject(merged,id,state.field);if(!next)return;
 if(transform.some(k=>Object.prototype.hasOwnProperty.call(patch,k))){const inPlace=!('x' in patch&&Math.abs(next.x-previous.x)>1e-6)&&!('z' in patch&&Math.abs(next.z-previous.z)>1e-6);window.Robotics3D.placeFieldObject(state,next,next.x,next.z,{preserveBottom:inPlace,preserveElevation:'y' in patch});}
 state.objects[index]=next;if(record||!fieldObjectEdit)baselineObjects=applyAuthoredFieldPatchV18(state,baselineObjects,id,patch,previous);invalidateSimulation(state);refreshViews();if(refreshPanel)fieldUI?.refreshPanel();markDirty();
}

function quarterTurnFieldObject(id,axis='y'){
 const o=state.objects.find(o=>o.id===id);if(!o)return;if(o.editLocked){toast('Сначала откройте замок предмета');return;}
 const next=rotateFieldObjectQuarter(o,axis,1);editFieldObject(id,Object.fromEntries(['x','y','z','rotation','quaternion','physicsPosition'].filter(k=>k in next).map(k=>[k,next[k]])));
}
function protectedFieldResize(key,value){
 if(!['size','diameter','width','depth','shape'].includes(key))return false;
 const f={...state.field};
 if(key==='shape'){f.shape=value==='circle'?'circle':'rectangle';if(f.shape==='circle')f.width=f.depth=f.diameter||Math.min(f.width,f.depth);}
 else{const v=clamp(value,key==='diameter'?.5:.6,12);if(key==='size'){f.shape='rectangle';f.width=f.depth=v;}else if(key==='diameter')f.width=f.depth=v;else f[key]=v;}
 const outside=(x,z,ex,ez)=>f.shape==='circle'?Math.hypot(Math.abs(x)+ex,Math.abs(z)+ez)>f.width/2+1e-6:Math.abs(x)+ex>f.width/2+1e-6||Math.abs(z)+ez>f.depth/2+1e-6;
 return [...state.objects,...baselineObjects].some(o=>{if(!o.editLocked)return false;const e=getFieldObjectExtents(o);return outside(o.x,o.z,e.x,e.z);})||(isRobotPoseLockedV19(state)&&outside(state.field.start.x,state.field.start.z,.12,.12));
}
function changeFieldSetting(key,value){
 if(key==='gridStepCm'){key='gridStep';value=Number(value)/100;}
 if(protectedFieldResize(key,value)){toast('Сначала откройте замки: защищённый предмет или старт окажется за новым краем поля');renderInspector();return;}
 if(['startX','startZ','startYaw'].includes(key)&&isRobotPoseLockedV19(state)){toast('Откройте замок робота, чтобы переместить его');renderInspector();return;}
 checkpoint();if(!['grid','checkpoints','checkpointNumbers','rays','lineSensors','trail','sound','finishEffects','stopAtFinish','snapEnabled','snapStep','snapDistance','gridStep','robotEditLocked'].includes(key))pause();const f=state.field;
 if(key==='driveMode'||key==='driveMismatch'){state.robot.driveModel=normalizeDriveModelV17({...state.robot.driveModel,...(key==='driveMode'?{mode:value}:{mismatchPercent:Number(value)})});invalidateSimulation(state);refreshViews();renderInspector();markDirty();return;}
 if(['grid','checkpoints','checkpointNumbers','rays','lineSensors','trail','sound','finishEffects'].includes(key)){state.view[key]=!!value;if(key==='sound')fieldAudio?.setEnabled(!!value,state.sim);}
 else if(key==='shape'){f.shape=value==='circle'?'circle':'rectangle';if(f.shape==='circle'){f.diameter=f.diameter||Math.min(f.width,f.depth);f.width=f.depth=f.diameter;f.border=false;}}
 else if(['size','diameter','width','depth'].includes(key)){const v=clamp(value,key==='diameter'?.5:.6,12);if(key==='size'){f.shape='rectangle';f.width=f.depth=v;}else if(key==='diameter'){f.diameter=v;f.width=f.depth=v;}else f[key]=v;}
 else if(key==='lineWidth')f.lineWidth=clamp(value,5,80)/1000;
 else if(key==='courseLineWidth'){state.lines=applyCourseWidth(state.lines,value);f.lineWidth=clamp(value,5,80)/1000;}
 else if(['color','lineColor'].includes(key)){if(/^#[0-9a-f]{6}$/i.test(value))f[key]=value;}
 else if(['border','snapEnabled','checkpointOrder','stopAtFinish','robotEditLocked'].includes(key))f[key]=!!value;
 else if(key==='surface'){f.surface=['white','light','dark'].includes(value)?value:'white';f.color={white:'#f4f5f5',light:'#dfe5eb',dark:'#414954'}[f.surface];}
 else if(key==='gridStep')f.gridStep=Number.isFinite(Number(value))?clamp(Number(value),.05,1):f.gridStep;
 else if(key==='snapDistance')f.snapDistance=[.01,.015,.02].includes(Number(value))?Number(value):.015;
 else if(key==='snapStep')f.snapStep=[.005,.01,.05,.1,.3].includes(Number(value))?Number(value):.01;
 else if(['startX','startZ','startYaw'].includes(key)){if(isRobotPoseLockedV19(state)){toast('Остановите программу или откройте замок робота');return;}const axis={startX:'x',startZ:'z',startYaw:'yaw'}[key];f.start[axis]=Number(value)/(axis==='yaw'?180/Math.PI:100);window.Robotics3D.resetSimulation(state,{preserveObjectPose:true});}
 if(['size','diameter','width','depth','shape'].includes(key)){for(const o of state.objects){if(o.editLocked)continue;const e=getFieldObjectExtents(o),x=clamp(o.x,-f.width/2+e.x,f.width/2-e.x),z=clamp(o.z,-f.depth/2+e.z,f.depth/2-e.z);Object.assign(o,applyFieldPropertyPatch(o,{x,z}));}f.start.x=clamp(f.start.x,-f.width/2+.12,f.width/2-.12);f.start.z=clamp(f.start.z,-f.depth/2+.12,f.depth/2-.12);baselineObjects=baselineObjects.map(o=>{if(o.editLocked)return o;const e=getFieldObjectExtents(o);return cleanAuthoredFieldObjectV18(applyFieldPropertyPatch(o,{x:clamp(o.x,-f.width/2+e.x,f.width/2-e.x),z:clamp(o.z,-f.depth/2+e.z,f.depth/2-e.z)}));});window.Robotics3D.resetSimulation(state,{preserveObjectPose:true});}
 if(!['grid','checkpoints','checkpointNumbers','rays','lineSensors','trail','sound','finishEffects','stopAtFinish','snapEnabled','snapStep','snapDistance','gridStep','robotEditLocked'].includes(key))invalidateSimulation(state);refreshViews();renderInspector();if(key==='snapEnabled')renderToolbar();markDirty();if(['size','diameter','width','depth','shape'].includes(key))mainView?.fit?.();
}
function warmFieldImage(){
 const image=state.field.image;if(!image)return Promise.resolve();
 return ensureFieldImage(image).then(()=>{if(state.field.image===image){refreshViews();fieldUI?.refreshSidebar();}}).catch(error=>{if(state.field.image===image){fieldUI?.refreshSidebar();toast(error.message||'Не удалось прочитать изображение поля');}});
}
function commitFieldImage(image){
 const field={...state.field};if(image)field.image=normalizeFieldImage(image);else delete field.image;
 // Enforce the portable document's complete byte limit before changing the arena.
 createFieldDocument({...state,field},{objects:baselineObjects});
 checkpoint();pause();state.field=field;invalidateSimulation(state);refreshViews();renderInspector();markDirty();
}
function changeFieldImage(key,value){
 if(!state.field.image)return;
 try{commitFieldImage(patchFieldImage(state.field.image,key,value,state.field));}
 catch(error){toast(error.message||'Не удалось изменить подложку');fieldUI?.refreshSidebar();}
}
function fieldImageAction(action){
 if(action==='upload'){$('#field-image-file').click();return;}
 if(action==='select'){if(state.field.image)select({kind:'image',id:'field-image'});return;}
 if(action==='remove'){if(state.field.image){state.selected=null;commitFieldImage(null);fieldUI?.close();toast('Изображение удалено. Действие можно отменить.');}return;}
 if(action==='fit'||action==='rotate')changeFieldImage(action);
}
function returnRobotToStartV18(){
 if(isRobotPoseLockedV19(state)){toast('Остановите программу или откройте замок робота');return false;}
 const {zoneId,...start}=resolveRobotStartV18(state);checkpoint();stop();resetProgramV14(state);resetSourceProgramV17(state);
 if(state.robot.manipulator&&state.sim.armStartPose?.kind===state.robot.manipulator.kind)state.robot.manipulator=normalizeManipulator(state.sim.armStartPose);
 const placed=placeRobotOnSurface(state,start.x,start.z,start.yaw,{referenceY:Number.isFinite(start.y)?start.y+.012:Infinity});
 const penStrokes=state.sim.penStrokes,penStrokeSerial=state.sim.penStrokeSerial;state.field.start={...placed};window.Robotics3D.resetSimulation(state,{preserveObjectPose:true});if(penStrokes){state.sim.penStrokes=penStrokes;state.sim.penStrokeSerial=penStrokeSerial;state.sim.penStrokeVersion=(state.sim.penStrokeVersion||0)+1;}state.sim.paused=false;
 state.selected={kind:'robot',id:'robot'};refreshViews();renderToolbar();fieldUI?.refreshPanel();markDirty();
 toast(zoneId?'Робот установлен в стартовую зону':'Робот возвращён в исходную позицию');return true;
}
function editRobotFieldPose(patch,{record=true,refreshPanel=true}={}){
 if(isRobotPoseLockedV19(state)){toast('Остановите программу или откройте замок робота');return;}
 if(record)checkpoint();pause();const start={x:state.sim.x,z:state.sim.z,yaw:state.sim.yaw,...patch};
 start.x=clamp(start.x,-state.field.width/2+.12,state.field.width/2-.12);start.z=clamp(start.z,-state.field.depth/2+.12,state.field.depth/2-.12);
 state.field.start=start;window.Robotics3D.resetSimulation(state,{preserveObjectPose:true});state.sim.paused=false;refreshViews();renderToolbar();if(refreshPanel)fieldUI?.refreshPanel();markDirty();
}
function deleteSelected(){const s=state.selected;if(!s)return;if(s.kind==='part'){removeSlot(s.id);return;}if(s.kind==='image'){fieldImageAction('remove');return;}if(!['object','line'].includes(s.kind))return;if(s.kind==='object'&&state.objects.find(o=>o.id===s.id)?.editLocked){toast('Сначала откройте замок предмета');return;}checkpoint();pause();if(s.kind==='line')state.lines=state.lines.filter(x=>x.id!==s.id);else{state.objects=state.objects.filter(x=>x.id!==s.id);baselineObjects=baselineObjects.filter(x=>x.id!==s.id);state.lines=state.lines.filter(line=>line.surface?.kind!=='object'||line.surface.objectId!==s.id);}state.selected=null;editEnd();}
function duplicateSelected(){const s=state.selected;if((s?.kind==='object'&&state.objects.length>=100)||(s?.kind==='line'&&state.lines.length>=120)){toast('Достигнут предел предметов или разметки на поле');return;}if(s?.kind==='object'){const o=state.objects.find(x=>x.id===s.id);if(!o)return;checkpoint();pause();const n={...clone(o),id:uid('obj'),x:clamp(o.x+.3,-state.field.width/2+.15,state.field.width/2-.15),z:clamp(o.z+.3,-state.field.depth/2+.15,state.field.depth/2-.15)};n.editLocked=false;window.Robotics3D.placeFieldObject(state,n,n.x,n.z,{preserveElevation:true});state.objects.push(n);baselineObjects=addAuthoredFieldObjectV18(baselineObjects,n);state.selected={kind:'object',id:n.id};editEnd();}else if(s?.kind==='line'){const l=state.lines.find(x=>x.id===s.id);if(!l)return;if(l.surface?.kind==='object'&&!state.objects.some(object=>object.id===l.surface.objectId)){toast('Предмет под линией больше не существует');return;}checkpoint();const n={...translatedFieldMark(clone(l),.15,.15,state.field,state.objects),id:uid('line')};state.lines.push(n);state.selected={kind:'line',id:n.id};editEnd();}else toast('Сначала выберите предмет или линию.');}
function installComponent(id,target){
 const part=getComponent(id);if(!part)return;const fit=getInstallationCompatibility(state.robot,part,target);if(!fit.allowed){toast(fit.reason);return;}if(part.slots.includes('chassis')&&state.robot.builderMode!=='custom'){toast(state.robot.parts.chassis===id?'Это основание уже установлено':'Выберите готового робота в карточках над каталогом: у другого основания свой комплект моторов и креплений');return;}
 const paired=part.slots.every(slot=>/^(motor|wheel)(Left|Right)$/.test(slot));
 const slots=part.slots.length===1?part.slots:target&&target!=='pair'&&part.slots.includes(target)?[target]:paired?part.slots:[part.slots[0]];
 if(state.robot.sensorLayoutV27){
  if(slots.includes('sensor')){toast('Тип и размещение дальномеров выбираются в разделе «Размещение датчиков».');return;}
  if(!spatialAssemblyChangeAllowedV29(r=>{for(const slot of slots){r.parts[slot]=id;delete r.placements?.[slot];}}))return;
 }
 checkpoint();pause();
 for(const slot of slots){state.robot.parts[slot]=id;if(state.robot.placements)delete state.robot.placements[slot];}
 // A new plate selects its own drill pattern; old manual offsets belong to the old plate.
 if(slots.includes('chassis')){state.robot.placements={};if(['topPlate-user-copy','topPlate-user-wide-copy','topPlate-oval-copy'].includes(state.robot.parts.topPlate))state.robot.parts.topPlate=({'chassis-user-platform':'topPlate-user-copy','chassis-user-platform-wide':'topPlate-user-wide-copy','chassis-user-oval':'topPlate-oval-copy'})[id]||'topPlate-asa';}
 normalizeRobot(state.robot);const adaptation=adaptRearSupport(state.robot);
 invalidateSimulation(state);state.selected={kind:'part',id:slots[0]};selectedSlot=slots[0];refreshViews();renderInspector();markDirty();
 toast('Установлено: '+part.label+(slots.length===2?' · парой':'')+(adaptation?'. '+adaptation:''));mainView?.fit?.();
}
function removeSlot(slot){if(getCustomComponent(state.robot,slot)){removeCustomPart(slot);return;}if(!(slot in SLOT_LABELS)||!state.robot.parts[slot])return;if(state.robot.sensorLayoutV27){if(slot==='sensor'){toast('Установите нужное количество дальномеров в разделе «Размещение датчиков».');return;}if(!spatialAssemblyChangeAllowedV29(r=>{r.parts[slot]=null;}))return;}checkpoint();pause();state.robot.parts[slot]=null;normalizeRobot(state.robot);invalidateSimulation(state);selectedSlot=slot;state.selected={kind:'part',id:slot};refreshViews();renderInspector();markDirty();toast(SLOT_LABELS[slot]+': деталь снята');}
function showSlotCatalog(slot){if(constructorUI&&state.tab==='robot'){constructorUI.showCatalogForSlot(slot);return;}selectedSlot=slot;const type=Object.values(PART_CATALOG).find(p=>p.slots.includes(slot));partCategory=type?.category||'chassis';selectedCatalogId=state.robot.parts[slot]||type?.id;robotPane='catalog';renderInspector();$('#inspector')?.scrollTo({top:0});}
function loadKit(name,{confirmed=false,discardProgram=null}={}){
 if(!confirmed&&savedProjectGuardV25){
  const currentFamily=robotProgramFamilyV21(state.robot),nextFamily=MANIPULATOR_PRESETS.find(p=>p.id===name)?.id||'mobile',source=programSourceSelectionV25(projectData()),changesFamily=currentFamily!==nextFamily;
  const result=savedProjectGuardV25.run({robot:true,title:'Сохранить работу перед сменой робота?',description:'Будет открыта выбранная сборка. '+(changesFamily?'Программа текущего семейства останется в его банке.':'Программа колёсного робота останется открытой.'),sources:changesFamily?[source]:[]},({choice,saved})=>loadKit(name,{confirmed:true,discardProgram:choice==='discard'&&changesFamily?restoreProgramSourceV25(state.program,saved,source):null}));renderToolbar();return result;
 }
 const acceptedDiscard=discardProgram?normalizeProgramV14(discardProgram):null;
 constructorUI?.close();checkpoint();pause();delete state.robot.sensorLayoutV27;if(acceptedDiscard)state.program=acceptedDiscard;
 const armPreset=MANIPULATOR_PRESETS.find(p=>p.id===name),oldFamily=robotProgramFamilyV21(state.robot),nextFamily=armPreset?armPreset.id:'mobile';
 let restoredProgram=false;if(oldFamily!==nextFamily){state.robotProgramBank||={};state.robotProgramBank[oldFamily]=clone(state.program);const saved=state.robotProgramBank[nextFamily];restoredProgram=!!saved;state.program=normalizeProgramV14(saved||{...state.program,workspace:{version:1,setup:[],loop:[]},workspaces:{},cppCustom:null,pythonCustom:null,codeDrafts:{},textStartMode:'blank',speed:35,pattern:'empty',avoid:false});}
 if(armPreset){state.robot.manipulator=createManipulatorConfig(armPreset.config);state.robot.builderMode='standard';state.robot.explode=0;if(!restoredProgram&&oldFamily!==nextFamily){state.program.workspace=templateProgramV19('empty',state.program.control,state.program);state.program.pattern='empty';state.program.speed=0;}resetProgramV14(state);resetSourceProgramV17(state);}
 else if(name==='custom'){delete state.robot.manipulator;state.robot.builderMode='custom';state.robot.customParts||=[];}
 else if(name==='empty'){delete state.robot.manipulator;state.robot.builderMode='standard';state.robot.customParts=[];state.robot.customBaseId=null;state.robot.customRevision=(state.robot.customRevision||0)+1;state.robot.parts=Object.fromEntries(Object.keys(SLOT_LABELS).map(key=>[key,null]));state.robot.placements={};}
 else{delete state.robot.manipulator;state.robot.parts=kitParts(name==='round'?'round':'user');state.robot.builderMode='standard';state.robot.customParts=[];state.robot.customBaseId=null;state.robot.customRevision=(state.robot.customRevision||0)+1;state.robot.placements={};state.robot.lineSensorCount=2;Object.assign(state.robot,readAssemblySettings({},19),{lineSensorLayout:'terrain',roundLineLayout:'terrain'});}
 resetProgramV14(state);resetSourceProgramV17(state);state.sim.paused=false;state.sim.time=0;delete state.sim.armResumeTargets;delete state.sim.armStartPose;if(state.robot.manipulator)state.sim.armStartPose=clone(state.robot.manipulator);if(state.layout.programSecondaryAuto)state.layout.previews.program[1]=state.program.control==='arduino'?'electronics':'robot';state.sim.servoAngle=0;normalizeRobot(state.robot);adaptRearSupport(state.robot);state.robot.explode=0;invalidateSimulation(state);selectedSlot=null;state.selected=null;robotPane='assembly';if(name==='empty'){robotPane='catalog';partCategory='chassis';selectedCatalogId='chassis-user-platform-wide';}if(state.tab==='program')renderWorkspace();else{refreshViews();renderInspector();}renderToolbar();markDirty();mainView?.fit?.();toast(name==='custom'?'Своя сборка: импортируйте STL/OBJ или добавьте форму.':name==='empty'?'Пустая сборка. Выберите основание в каталоге.':'Стандартная сборка загружена');}

function loopLine(){const points=[];for(let i=0;i<=120;i++){const a=i/120*Math.PI*2;points.push([.68*Math.sin(a),.68*Math.cos(a)]);}return {id:uid('line'),points,width:.025,color:'#252d3d'};}
function prepareTaskProgramV25(robot,workspace,{mode='blocks',control='simple',settings={}}={}){
 if(!['blocks','python','cpp'].includes(mode))throw Error('Неизвестный программный источник');
 if(!['simple','arduino'].includes(control))throw Error('Неизвестный режим управления');
 const previousProgram=clone(state.program),previousFamily=robotProgramFamilyV21(state.robot),nextFamily=robotProgramFamilyV21(robot),robotProgramBank=clone(state.robotProgramBank||{});
 const saved=previousFamily===nextFamily?previousProgram:robotProgramBank[nextFamily]||{};
 const base=normalizeProgramV14({...saved,textStartMode:'blank',editorLayout:previousProgram.editorLayout});
 const replaced=replaceProgramSourceV25(base,robot,workspace,{mode,control,settings});
 const program=normalizeProgramV14({...replaced,exampleId:settings.exampleId});
 if(previousFamily!==nextFamily)robotProgramBank[previousFamily]=previousProgram;
 // Validate all retained sources before pausing or adding an undo entry. Keep
 // inactive banks byte-equivalent rather than replacing them with normalization.
 for(const savedProgram of Object.values(robotProgramBank))normalizeProgramV14(savedProgram);
 return {program,robotProgramBank};
}
function prepareMobileTaskRobotV25(robot){
 delete robot.manipulator;robot.parts||={};
 if(['chassis','controller','driver','motorLeft','motorRight','wheelLeft','wheelRight','battery','caster'].some(slot=>!getComponent(robot.parts[slot]))){
  robot.parts=kitParts(robot.parts.chassis==='chassis-round-160'?'round':'user');robot.builderMode='standard';robot.customParts=[];robot.customBaseId=null;robot.customRevision=(robot.customRevision||0)+1;robot.placements={};
  Object.assign(robot,readAssemblySettings({},19),{lineSensorCount:2,lineSensorLayout:'terrain',roundLineLayout:'terrain'});
 }
 return normalizeRobot(robot);
}
function applyPreparedTaskV25(prepared,{confirmed=false}={}){
 const assemblyErrors=prepared.robot.manipulator?[]:getAssemblyIssues(prepared.robot).filter(issue=>issue.severity==='error');
 if(assemblyErrors.length)throw Error('Не удалось подготовить сборку для задания: '+assemblyErrors.map(issue=>issue.text).join(' ')+' Откройте «Робот → Сборка».');
 if(!confirmed&&savedProjectGuardV25){const source=programSourceSelectionV25({...projectData(),robot:prepared.robot,program:prepared.program});return savedProjectGuardV25.run({field:true,robot:true,circuit:true,sources:[source]},()=>applyPreparedTaskV25(prepared,{confirmed:true}));}
 const {robot,field,objects,lines,program,robotProgramBank,preset,notice}=prepared;
 checkpoint();pause();fieldUI?.close();state.selected=null;state.tool='select';
 Object.assign(state,{robot,field,objects,lines,program,robotProgramBank});
 state.sim=defaultSim();if(robot.manipulator)state.sim.armStartPose=clone(robot.manipulator);
 Object.assign(state.circuit,{powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true});robot.powerSwitchOn=true;robot.accessoryPowerOn=true;
 resetProgramV14(state);resetSourceProgramV17(state);baselineObjects=clone(objects);window.Robotics3D.resetSimulation(state,{preserveObjectPose:true});state.sim.running=false;state.sim.paused=false;invalidateSimulation(state);
 fieldManager?.didLoadPreset(preset);renderWorkspace();renderToolbar();markDirty();mainView?.setCamera?.(fieldCamera,fieldCamera!=='follow');toast(notice);return true;
}
function loadProgramTaskV25(id,{mode=state.program.mode,control=state.program.control}={}){
 const definition=PROGRAM_EXAMPLES_V21.find(item=>item.id===id);if(!definition){toast('Учебная программа не найдена.');return false;}
 if(!['blocks','python','cpp'].includes(mode))throw Error('Неизвестный программный источник');
 if(!['simple','arduino'].includes(control))throw Error('Неизвестный режим управления');
 const selectedControl=definition.controls.includes(control)?control:definition.controls[0];
 if(definition.paired)return loadFieldPreset(id,{mode,control:selectedControl,intent:'lesson'});
 const family=robotProgramFamilyV21(state.robot),field=definition.family==='arm'?definition.compatibleFields.find(item=>item.id===family)||definition.compatibleFields[0]:definition.compatibleFields[0];
 return loadFieldPreset(field.id,{mode,control:selectedControl,intent:'lesson',exampleId:id});
}
function loadCampusLessonV24(name,mode='blocks'){
 if(!flushProjectEditorsV25())return false;
 const id=campusDefaultLessonV24(name)||name,definition=campusLessonDefinitionV24(id);if(!definition)return false;
 const robot=clone(state.robot);
 const kind=name==='campus-arm-parallel-v24'?'parallel':name==='campus-arm-articulated-v24'?'articulated':undefined;
 if(kind&&robot.manipulator?.kind!==kind)delete robot.manipulator;
 if(definition.family==='mobile')prepareMobileTaskRobotV25(robot);
 prepareCampusRobotV24(robot,id,{kind});normalizeRobot(robot);
 const scene=createCampusLessonSceneV24(id,makeFieldObject,{robot,preset:name}),field={...defaultField(),...scene.field};
 const objects=scene.objects.map(o=>normalizeFieldObject(o,o.id,field)).filter(Boolean);
 const selected=prepareTaskProgramV25(robot,programLessonWorkspaceV24(id,{robot}),{mode,control:'simple',settings:scene.program});
 return applyPreparedTaskV25({robot,field,objects,lines:scene.lines,...selected,preset:scene.field.preset,notice:definition.description});
}
function loadFieldPreset(name,{seed=1,confirmed=false,mode='blocks',control,exampleId,intent='field'}={}){
 if(!flushProjectEditorsV25())return false;
 if(fieldManager&&!confirmed)return fieldManager.requestPreset(name,{seed,mode,control,exampleId,intent});
 if(intent!=='lesson'){
  const robot=clone(state.robot),scene=createFieldPresetV9(name,{seed,robot});if(!scene){toast('Поле не найдено.');return false;}
  const arm=manipulatorFieldDescriptorV21(name),campus=campusLessonDefinitionV24(campusDefaultLessonV24(name)||name),legacy=lessonDefinitionV22(name);
  const armKind=arm?.kind||(name==='campus-arm-parallel-v24'?'parallel':name==='campus-arm-articulated-v24'?'articulated':null),requirements=campus?.requirements||legacy?.requirements||[];
  const hints=[];
  if(armKind&&(robot.manipulator?.kind!==armKind||(arm?.profile&&robot.manipulator?.profile!==arm.profile)))hints.push('Для задания выберите совместимый манипулятор вручную.');
  else if(!armKind&&robot.manipulator&&name!=='empty')hints.push('Для задания на этом поле может понадобиться колёсный робот.');
  if((requirements.includes('distance')&&(!robot.parts?.sensor||!state.circuit.sensorConnected))||(requirements.includes('line')||scene.program?.pattern==='line')&&(!robot.parts?.lineSensor||!state.circuit.lineSensorConnected))hints.push('Проверьте необходимые датчики и их подключение вручную.');
  if(name==='pusher'){try{const experiment=createPusherExperiment(robot,{support:'cup'});scene.field={...scene.field,...experiment.field,servoTargetAngle:experiment.targetAngle||110};scene.objects=experiment.objects;}catch{hints.push('Для опыта установите совместимый толкатель на верхний ярус вручную.');}}
  const field={...defaultField(),...scene.field},objects=scene.objects.map(o=>normalizeFieldObject(o,o.id||uid('obj'),field)).filter(Boolean);
  applyFieldDocument({field,objects,lines:scene.lines,view:{}},{preset:name});
  toast(['Поле загружено. Сборка, схема и программы сохранены.',...hints].join(' '));return true;
 }
 if(!exampleId&&(campusDefaultLessonV24(name)||campusLessonDefinitionV24(name)))return loadCampusLessonV24(name,mode);
 if(!['blocks','python','cpp'].includes(mode))throw Error('Неизвестный программный источник');
 if(control!==undefined&&!['simple','arduino'].includes(control))throw Error('Неизвестный режим управления');
 const impliedId=lessonDefinitionV22(name)?name:name==='lab'?'line-stop':name==='line'?'line':null;
 const definition=PROGRAM_EXAMPLES_V21.find(item=>item.id===(exampleId||impliedId));
 if(exampleId&&!definition){toast('Учебная программа не найдена.');return false;}
 if(definition&&!definition.compatibleFields.some(field=>field.id===name))throw Error('Для этой программы выберите совместимое поле: '+definition.compatibleFields.map(field=>field.label).join(', '));
 const robot=clone(state.robot),armMatch=manipulatorFieldDescriptorV21(name);
 if(name==='pusher'&&!getRobotPusherPose(robot)?.active){toast('Для опыта установите SG90 в сборку с держателем толкателя.');return false;}
 let armLayout=null;
 if(armMatch){
  const configuration={kind:armMatch.kind,profile:armMatch.profile};armLayout=manipulatorTaskLayoutV19(configuration,armMatch.task);
  robot.manipulator=createManipulatorConfig(configuration);robot.manipulator.speed=armLayout.speed;robot.manipulator.angles=[...armLayout.startAngles];robot.manipulator.targets=[...armLayout.startAngles];setManipulatorTool(robot,armLayout.tool);
 }else if(definition?.family==='mobile'||name!=='empty'||!robot.manipulator)prepareMobileTaskRobotV25(robot);
 const preferredControl=control??state.program.control,selectedControl=definition?(definition.controls.includes(preferredControl)?preferredControl:definition.controls[0]):armMatch?'simple':preferredControl;
 const extra=createFieldPresetV9(name,{seed,robot});if(!extra){toast('Поле не найдено.');return false;}
 let field={...defaultField(),...extra.field},objects=extra.objects;
 const family=robotProgramFamilyV21(robot),savedProgram=family===robotProgramFamilyV21(state.robot)?state.program:state.robotProgramBank?.[family]||{};
 const settings={...extra.program,exampleId:definition?.id||extra.program?.exampleId};
 if(lessonDefinitionV22(name))prepareLessonRobotV22(robot,name);
 if(!robot.manipulator&&extra.program?.pattern==='line'&&!robot.parts.lineSensor)robot.parts.lineSensor=SMART_TCRT_AO_V19.id;
 if(name==='lab'){
  robot.parts.lineSensor=SMART_TCRT_AO_V19.id;robot.lineSensorCount=2;
  if(robot.builderMode!=='custom'&&['chassis-user-platform','chassis-user-platform-wide','chassis-round-160'].includes(robot.parts.chassis)){robot.lineSensorLayout='terrain';robot.roundLineLayout='terrain';delete robot.placements?.lineSensor;}
  Object.assign(settings,labProgramSettingsV21(robot));
 }
 if(definition){
  const requirements=programExampleDetailsV25(definition,{robot,control:selectedControl}).requiredSensors;
  if(robot.manipulator){
   for(const sensor of requirements)if(['distance','color','keyboard','pointer'].includes(sensor))robot.manipulator.sensors[sensor]=true;
   if(['arm','arm-grip'].includes(definition.id))setManipulatorTool(robot,'gripper');
  }else{
   const capabilities=programSensorCapabilitiesV20(robot);
   if(requirements.includes('distance')){if(!capabilities.distance)robot.parts.sensor='sensor-hcsr04';if(robot.placements?.sensor)robot.placements.sensor={...robot.placements.sensor,rotation:0};}
   if(requirements.includes('line')||requirements.includes('reflection')){
    if(!capabilities.line||requirements.includes('reflection')&&!capabilities.reflection)robot.parts.lineSensor=SMART_TCRT_AO_V19.id;
    robot.lineSensorCount=Math.max(definition.minimumLines||1,Number(robot.lineSensorCount)||2);
   }
   for(const input of ['keyboard','pointer'])if(requirements.includes(input))robot.inputs={...robot.inputs,[input]:true};
  }
 }
 if(name==='pusher'){
  robot.servoLevel='upper';delete robot.placements?.servo;delete robot.placements?.sensor;normalizeRobot(robot);
  const experiment=createPusherExperiment(robot,{support:'cup'});field={...field,...experiment.field,servoTargetAngle:experiment.targetAngle||110};objects=experiment.objects;robot.servoAngle=0;
  Object.assign(settings,{pattern:'straight',avoid:false,speed:0});
 }
 if(exampleId==='square'&&name==='empty')field={...field,width:5,depth:5,start:{x:0,z:0,yaw:0}};
 normalizeRobot(robot);
 if(definition){const compatibility=programExampleDetailsV25(definition,{robot,control:selectedControl});if(!compatibility.compatible)throw Error(compatibility.issues.map(issue=>issue.message).join(' '));}
 const workspace=definition?programExampleWorkspaceV21(definition.id,{robot,control:selectedControl,settings:{...savedProgram,...settings}}):armMatch?manipulatorTaskProgramV19({kind:armMatch.kind,profile:armMatch.profile},armMatch.task):extra.program?.workspace?clone(extra.program.workspace):templateProgramV19(robot.manipulator?'empty':settings.pattern,selectedControl,{...savedProgram,...settings});
 if(armMatch&&!definition)Object.assign(settings,{pattern:'empty',control:'simple'});
 const selected=prepareTaskProgramV25(robot,workspace,{mode,control:selectedControl,settings});
 objects=objects.map((object,index)=>normalizeFieldObject(object,object.id||'task-object-'+index,field)).filter(Boolean);
 const notice=name==='lab'?'Полигон готов: два аналоговых датчика и крепление для подъёмов. Программа остановит робота по полосе.':name==='pusher'?'Мяч на чашке. Толкатель поднят на верхний ярус: поверните до 110° ползунком у вида робота или кнопкой рядом.':definition?'Задание «'+definition.title+'» загружено. Запуск — отдельным действием.':armLayout?armLayout.instruction:'Задание загружено. Изменения можно отменить; запуск — отдельным действием.';
 return applyPreparedTaskV25({robot,field,objects,lines:extra.lines,...selected,preset:name,notice});
}
function applyFieldDocument(doc,{preset=null}={}){
 const arm=state.robot.manipulator?clone(state.robot.manipulator):null,armStart=arm?clone(state.sim.armStartPose||arm):null;
 checkpoint();pause();if(arm)state.robot.manipulator=arm;fieldUI?.close();state.selected=null;
 state.field={...defaultField(),...clone(doc.field)};state.objects=clone(doc.objects);state.lines=clone(doc.lines);
 Object.assign(state.view,doc.view);fieldAudio?.setEnabled(!!state.view.sound,state.sim);baselineObjects=clone(state.objects);
 state.sim=defaultSim();if(armStart)state.sim.armStartPose=armStart;resetProgramV14(state);resetSourceProgramV17(state);window.Robotics3D.resetSimulation(state,{preserveObjectPose:true});invalidateSimulation(state);
 if(preset)fieldManager?.didLoadPreset(preset);renderWorkspace();renderToolbar();markDirty();if(preset)mainView?.setCamera?.(fieldCamera,fieldCamera!=='follow');else mainView?.fit?.();if(state.field.image)warmFieldImage();
}
function play(){if(state.sim.running){stop();return;}if(!flushProgramEditorsV25(views)){toast('Запуск отменён: исправьте ошибку в редакторе программы.');return false;}if(state.program.mode!=='blocks'){const prepared=prepareSourceProgramV17(state);if(!prepared.ok){diagnostics?.record('program.compile_error',{error:prepared.error});state.sim.status='Программа: '+prepared.error;state.sim.programRuntime={status:state.sim.status,error:prepared.error,diagnostics:prepared.diagnostics||[],sourceFingerprint:programSourceFingerprintV17(prepared.source||''),serial:[],activeId:null};toast(prepared.error);refreshViews();return;}}if(state.field.image?.sensors&&fieldImageStatus(state.field.image).status!=='ready'){const image=state.field.image,request={image};state.sim.imagePlayPending=request;toast('Подготавливаю изображение перед запуском…');ensureFieldImage(image).then(()=>{if(state.sim.imagePlayPending===request&&state.field.image===image){state.sim.imagePlayPending=null;play();}}).catch(error=>{if(state.sim.imagePlayPending===request){state.sim.imagePlayPending=null;toast(error.message||'Не удалось прочитать изображение поля');}});return;}normalizeRobot(state.robot);const errors=state.robot.manipulator?[]:getAssemblyIssues(state.robot).filter(x=>x.severity==='error');if(errors.length){toast(errors[0].text+'. Откройте «Робот → Сборка».');return;}if(state.program.mode==='blocks'&&!state.robot.manipulator&&!state.program.workspace&&state.program.pattern==='line'&&!state.robot.parts.lineSensor){toast('Для этой программы установите и подключите датчик линии.');return;}if(state.program.mode==='blocks'&&!state.program.workspace)state.program.workspace=templateProgramV19(state.robot.manipulator?'empty':state.program.pattern||'empty',state.program.control,state.program);if(!state.sim.motorTelemetry?.left||!state.sim.motorTelemetry?.right)resetMotorTelemetryV19(state.robot,state.sim);if(state.robot.manipulator){if(state.sim.paused&&state.sim.armResumeTargets)Object.assign(state.robot.manipulator,state.sim.armResumeTargets);if(!state.sim.time||state.sim.armStartPose?.kind!==state.robot.manipulator.kind)state.sim.armStartPose=clone(state.robot.manipulator);}delete state.sim.armResumeTargets;if(!state.sim.paused){resetProgramV14(state);resetSourceProgramV17(state);}state.robot.explode=0;const resumed=state.sim.paused===true;state.sim.paused=false;state.sim.running=true;diagnostics?.record('simulation.start',{resumed});fieldAudio?.setEnabled(!!state.view.sound,state.sim);fieldAudio?.unlock();refreshViews();renderToolbar();if(state.tab==='electronics')renderInspector();markDirty();}
function reset(){const armStart=state.sim.armStartPose;stop();if(state.robot.manipulator)state.robot.manipulator=normalizeManipulator(armStart?.kind===state.robot.manipulator.kind?armStart:state.robot.manipulator);resetProgramV14(state);resetSourceProgramV17(state);state.objects=clone(baselineObjects);window.Robotics3D.resetSimulation(state,{preserveObjectPose:true});state.sim.running=false;invalidateSimulation(state);refreshViews();renderToolbar();diagnostics?.record('simulation.reset');toast('Робот и предметы возвращены к началу опыта');}
function programDriveStep(dt){const powered=state.circuit?.powered!==false&&state.robot.powerSwitchOn!==false;const drive=state.program.mode==='cpp'||state.program.mode==='python'?stepSourceProgramV17(state,dt):stepProgramV14(state,dt);if(powered&&state.sim.running&&drive&&!drive.error&&state.robot.manipulator){if(Array.isArray(drive.armTargets)){const arm=state.robot.manipulator;arm.targets=arm.angles.map((angle,i)=>Number.isFinite(drive.armTargets[i])?clamp(drive.armTargets[i],...MANIPULATOR_LIMITS[i]):arm.targets[i]??angle);}if(drive.armTool&&drive.armTool!==state.robot.manipulator.tool)setManipulatorTool(state.robot,drive.armTool);if(typeof drive.armToolActive==='boolean')setManipulatorToolActive(state.robot,drive.armToolActive);if(Number.isFinite(drive.armGripper))state.robot.manipulator.targetGripper=clamp(drive.armGripper,0,1);}if(powered&&state.robot.accessoryPowerOn!==false&&state.sim.running&&drive&&!drive.error&&Number.isFinite(drive.servoAngle))state.robot.servoAngle=clamp(drive.servoAngle,0,180);if(drive?.error&&state.sim.running){diagnostics?.record('program.runtime_error',{error:drive.error});stop('error');state.sim.status=drive.status;toast(drive.error);}else if(drive?.done&&state.sim.running){stop('program');state.sim.status='Программа завершена';}return drive;}
function commands(){return {programStep:state.program.workspace||state.program.mode==='cpp'||state.program.mode==='python'?programDriveStep:null,speed:state.program.speed/100,avoid:state.program.avoid&&state.program.pattern!=='straight'&&state.robot.sensor&&state.circuit.sensorConnected,threshold:state.program.threshold/100,turnAngle:state.program.turn,pattern:state.program.pattern,powered:state.circuit.powered&&state.robot.powerSwitchOn!==false,motorLeft:state.circuit.motorLeft,motorRight:state.circuit.motorRight,sensorConnected:state.circuit.sensorConnected&&state.robot.sensor,lineSensorConnected:state.circuit.lineSensorConnected&&!!state.robot.parts.lineSensor,manual:manual.forward||manual.turn?manual:null};}
function updateMetrics(){
 if(!document.hidden&&studioObserverVisibleV24(state,compactViewport.matches))updateObservationPanelsV23(document,state);
 updateCourseResultsV21($('[data-course-results]'),state);
 updateManipulatorControls(document,state);
 fieldUI?.updateRuntime();$$('[data-field-servo-output]').forEach(e=>{e.textContent=Math.round(state.sim.servoAngle??state.robot.servoAngle??0)+'°'+(state.sim.servoBlocked?' · Упор':'');e.title=state.sim.servoBlocked?'Толкатель упёрся в препятствие. Задано '+Math.round(state.robot.servoAngle||0)+'°, достигнуто '+Math.round(state.sim.servoAngle||0)+'°.':'Фактический угол толкателя';e.classList.toggle('servo-blocked',!!state.sim.servoBlocked);});$$('[data-field-servo-angle]').forEach(e=>{if(e!==document.activeElement)e.value=Math.round(state.robot.servoAngle||0);});const scale=mainView?.getScaleBar?.(96);if(scale&&$('[data-field-scale-bar]')){$('[data-field-scale-bar]').style.width=scale.pixels+'px';$('[data-field-scale-label]').textContent=(scale.meters>=1?Number(scale.meters.toFixed(2))+' м':Number((scale.meters*100).toFixed(1))+' см');}
 const brand=$('[data-robot-brand]');if(brand)brand.textContent=getComponent(state.robot.parts.chassis)?.manufacturer||'Начните с основания';
 const count=$('[data-assembly-count]');if(count)count.textContent=Object.values(state.robot.parts).filter(Boolean).length+' установленных деталей';
 const distance=!state.robot.manipulator&&state.circuit.sensorConnected&&state.robot.sensor&&Number.isFinite(state.sim.distance)?Math.round(state.sim.distance*100)+' см':'—',l=Math.round((state.sim.left||0)*100),r=Math.round((state.sim.right||0)*100);
 $$('[data-distance]').forEach(e=>e.textContent=distance);$$('[data-left]').forEach(e=>e.textContent=l+'%');$$('[data-right]').forEach(e=>e.textContent=r+'%');$$('[data-motors]').forEach(e=>e.textContent=l+' / '+r+'%');$$('[data-height]').forEach(e=>e.textContent=Math.round((state.sim.y||0)*100)+' см');$$('[data-pitch]').forEach(e=>e.textContent=Math.round((state.sim.pitch||0)*180/Math.PI)+'°');$$('[data-speed]').forEach(e=>e.textContent=(Math.abs(state.sim.speed||0)*100).toFixed(0)+' см/с');
 if($('#sim-time'))$('#sim-time').textContent=formatTime(state.sim.time);if($('#sim-status'))$('#sim-status').textContent=state.sim.running?(state.sim.status||'Программа выполняется'):!state.robot.driveReady?'Сборка не готова':state.sim.paused?'Пауза':state.sim.course?.finished?'Финиш':state.sim.time>0?'Остановлено':'Готов к запуску';$('#status-dot')?.classList.toggle('live',state.sim.running);
 const a=$('#assembly-view-status');if(a){a.classList.toggle('not-ready',!state.robot.driveReady);a.textContent=state.robot.driveReady?'Сборка готова к опыту':getAssemblyIssues(state.robot).find(x=>x.severity==='error')?.text||'Добавьте детали';}
}
function toggleProgramPreview(){state.layout.mobileProgramPreviewOpen=!state.layout.mobileProgramPreviewOpen;syncStudioLayoutV24($('#workspace'),state,compactViewport.matches);ensureObserverViews();syncViewVisibility();renderToolbar();for(const view of views)if(view.active!==false)view.api?.resize?.();markDirty();$('[data-action="toggle-program-preview"]')?.focus();}
function toggleFieldDock(){state.layout.mobileFieldDockCollapsed=!state.layout.mobileFieldDockCollapsed;syncViewVisibility();mainView?.resize?.();markDirty();$('[data-action="toggle-field-dock"]')?.focus();}
function togglePanels(which){if(compactViewport.matches&&state.tab==='program'&&which==='observer'){toggleProgramPreview();return;}if(compactViewport.matches&&state.tab==='field'&&which==='inspector'){toggleFieldDock();return;}const k=which==='observer'?'observerHidden':'inspectorHidden';state.layout[k]=!state.layout[k];$('#workspace').classList.toggle('hide-'+which,state.layout[k]);ensureObserverViews();syncViewVisibility();renderToolbar();mainView?.resize?.();markDirty();}
function bindResizers(){
 for(const kind of ['observer','inspector']){const el=$('#'+kind+'-resizer');if(!el)continue;const apply=value=>{const rect=$('#workspace').getBoundingClientRect(),other=kind==='observer'?state.layout.inspectorWidth:state.layout.observerWidth,maximum=state.tab==='program'?rect.width-380:rect.width-(state.layout[kind==='observer'?'inspectorHidden':'observerHidden']?0:other)-360;const val=clamp(value,180,Math.max(180,maximum));if(kind==='observer'&&state.tab==='program'){state.layout.programObserverWidth=val;$('#workspace').style.setProperty('--program-observer-width',val+'px');}else{state.layout[kind+'Width']=val;$('#workspace').style.setProperty('--'+kind+'-width',val+'px');}};el.addEventListener('pointerdown',e=>{e.preventDefault();const start=e.clientX,initial=$(kind==='observer'?'.observation':'.inspector').getBoundingClientRect().width;el.setPointerCapture(e.pointerId);const move=ev=>apply(initial+(ev.clientX-start)*(kind==='observer'?1:-1));const up=()=>{el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',up);markDirty();};el.addEventListener('pointermove',move);el.addEventListener('pointerup',up);});el.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();apply($(kind==='observer'?'.observation':'.inspector').getBoundingClientRect().width+(e.key==='ArrowRight'?20:-20)*(kind==='observer'?1:-1));markDirty();});}
 const el=$('#preview-resizer');if(el)el.addEventListener('pointerdown',e=>{e.preventDefault();const rect=$('.observer-body').getBoundingClientRect();el.setPointerCapture(e.pointerId);const move=ev=>{const f=clamp((ev.clientY-rect.top)/rect.height,.15,.85);state.layout.ratio=f/(1-f);$('#workspace').style.setProperty('--preview-ratio',state.layout.ratio);};const up=()=>{el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',up);markDirty();};el.addEventListener('pointermove',move);el.addEventListener('pointerup',up);});
}
function setTool(tool){if(state.tab!=='field')setTab('field');state.tool=tool;mainView?.setTool?.(tool);if(['draw','line','erase','start'].includes(tool)){state.selected=null;fieldUI?.close();pause();fieldCamera='top';mainView?.setCamera?.('top');$$('.camera-controls .button').forEach(b=>b.classList.toggle('active',b.dataset.action==='camera-top'));if(['draw','line','erase'].includes(tool))fieldCategory='tracks';}renderToolbar();renderInspector();updateSelectionChip();$('#inspector')?.scrollTo({top:0});}
function setRobotTool(tool){if(state.tab!=='robot')setTab('robot');state.tool=tool;mainView?.setTool?.(tool);renderToolbar();}
function constrainedPlacement(slot,patch,allowSnap=false,altKey=false,robot=state.robot){
 const options=getRobotPlacementOptions(robot,slot);if(!options)return null;
 const current={...options.default,...robot.placements?.[slot]},next={...current,...patch};
 next.rotation=clamp(next.rotation,-Math.PI*2,Math.PI*2);
 if(options.decks?.length&&!options.decks.some(d=>d.id===next.deck))next.deck=options.default.deck;
 const nextOptions=getRobotPlacementOptions({...robot,placements:{...robot.placements,[slot]:next}},slot)||options,bounds=nextOptions.bounds||{};
 next.x=clamp(next.x,bounds.minX??-.3,bounds.maxX??.3);next.z=clamp(next.z,bounds.minZ??-.3,bounds.maxZ??.3);next.y=clamp(next.y,bounds.minY??-.2,bounds.maxY??.3);
 if(allowSnap&&robot.snapMounts!==false&&!altKey){
  const candidates=(nextOptions.mountPoints||[]).filter(p=>!p.deck||p.deck===next.deck);let best=null,dist=.008;
  for(const point of candidates){const d=Math.hypot(point.x-next.x,point.z-next.z);if(d<dist){dist=d;best=point;}}
  if(best){next.x=best.x;next.z=best.z;}else{const step=nextOptions.gridStep||.005;next.x=Math.round(next.x/step)*step;next.z=Math.round(next.z/step)*step;}
  next.x=clamp(next.x,bounds.minX??-.3,bounds.maxX??.3);next.z=clamp(next.z,bounds.minZ??-.3,bounds.maxZ??.3);
 }
 return next;
}
function setPartPlacement(slot,patch,presetId=null){
 if(!getRobotPlacementOptions(state.robot,slot))return;
 const upperLayout=state.robot.builderMode==='custom'&&slot==='battery'&&presetId==='upper';
 function applyPlacement(robot){
  robot.placements||={};
  if(upperLayout){
   const stand=getComponent(robot.parts.standoffs);
   if(robot.parts.topPlate&&(!stand||Number(stand.height)<.05))robot.parts.standoffs='standoffs-hex-50';
   for(const boardSlot of ['controller','driver'])if(robot.parts[boardSlot]){
    delete robot.placements[boardSlot];
    const defaults=getRobotPlacementOptions(robot,boardSlot)?.default;
    if(defaults)robot.placements[boardSlot]={...defaults,deck:'base',y:0};
   }
  }
  robot.placements[slot]=constrainedPlacement(slot,patch,false,false,robot);
 }
 if(state.robot.sensorLayoutV27&&!spatialAssemblyChangeAllowedV29(applyPlacement))return;
 checkpoint();pause();applyPlacement(state.robot);
 normalizeRobot(state.robot);invalidateSimulation(state);refreshViews();renderInspector();markDirty();
 if(upperLayout){mainView?.fit?.();toast('Батарея сверху, платы снизу. Межъярусный зазор увеличен.');}
}
function handlePartMove(change){
 const {phase,slot}=change;if(!state.robot.parts[slot]&&!getCustomComponent(state.robot,slot))return;
 if(phase==='start'){checkpoint();pause();partDragActive=true;state.selected={kind:'part',id:slot};state.robot.explode=0;return;}
 const pos=constrainedPlacement(slot,{x:change.x,z:change.z,...(change.rotation===undefined?{}:{rotation:change.rotation}),...(change.deck===undefined?{}:{deck:change.deck})},true,!!change.altKey);if(!pos)return;
 state.robot.placements||={};if(state.robot.sensorLayoutV27&&!spatialAssemblyChangeAllowedV29(r=>{r.placements[slot]=pos;})){if(phase==='end')partDragActive=false;return;}state.robot.placements[slot]=pos;normalizeRobot(state.robot);refreshViews();constructorUI?.updatePlacement();markDirty();
 if(phase==='end'){partDragActive=false;invalidateSimulation(state);renderInspector();}
}
function settingChange(el){
 const key=el.dataset.setting,val=el.type==='checkbox'?el.checked:el.value;if(!key)return;
 if(key==='robot-explode'){state.robot.explode=clamp(val,0,100)/100;const out=$('#out-robot-explode');if(out)out.textContent=val+'%';refreshViews();markDirty();return;}
 checkpoint();pause();
 if(key.startsWith('object-')){const o=state.objects.find(x=>x.id===state.selected?.id);if(!o)return;const before=clone(o),k=key.slice(7);if(k==='color')o.color=val;else if(k==='rotation')o.rotation=clamp(val,-360,360)*Math.PI/180;else o[k]=['x','z'].includes(k)?clamp(val,k==='x'?-state.field.width*50:-state.field.depth*50,k==='x'?state.field.width*50:state.field.depth*50)/100:clamp(val,0,300)/100;delete o.quaternion;delete o.vx;delete o.vy;delete o.vz;baselineObjects=applyAuthoredFieldPatchV18(state,baselineObjects,o.id,{[k]:o[k]},before);}
 else if(key.startsWith('selected-line-')){const line=state.lines.find(x=>x.id===state.selected?.id);if(line){if(key.endsWith('color'))line.color=val;else line.width=clamp(val,5,80)/1000;}}
 else if(key.startsWith('field-')){const k=key.slice(6);if(['width','depth'].includes(k)){state.field[k]=clamp(val,.6,12);state.field.preset='custom';for(const o of state.objects){o.x=clamp(o.x,-state.field.width/2+.12,state.field.width/2-.12);o.z=clamp(o.z,-state.field.depth/2+.12,state.field.depth/2-.12);}state.field.start.x=clamp(state.field.start.x,-state.field.width/2+.12,state.field.width/2-.12);state.field.start.z=clamp(state.field.start.z,-state.field.depth/2+.12,state.field.depth/2-.12);baselineObjects=baselineObjects.map(o=>cleanAuthoredFieldObjectV18(applyFieldPropertyPatch(o,{x:clamp(o.x,-state.field.width/2+.12,state.field.width/2-.12),z:clamp(o.z,-state.field.depth/2+.12,state.field.depth/2-.12)})));}else if(k==='lineWidth')state.field.lineWidth=clamp(val,5,80)/1000;else if(k==='gridStep')state.field.gridStep=Number.isFinite(Number(val))?clamp(Number(val),.05,1):state.field.gridStep;else state.field[k]=val;}
 else if(key.startsWith('start-')){const k=key.slice(6);state.field.start[k]=k==='yaw'?clamp(val,-360,360)*Math.PI/180:Number(val)/100;window.Robotics3D.resetSimulation(state,{preserveObjectPose:true});}
 else if(key==='robot-powerSwitchOn')state.robot.powerSwitchOn=!!val;
 else if(key==='robot-accessoryPowerOn')state.robot.accessoryPowerOn=!!val;
 else if(key.startsWith('circuit-'))state.circuit[key.slice(8)]=val;
 else if(key.startsWith('view-'))state.view[key.slice(5)]=val;
 invalidateSimulation(state);refreshViews();renderInspector();renderToolbar();markDirty();if(['field-width','field-depth'].includes(key))mainView?.fit?.();
}
function closeMenu(){$('.menu-popover')?.remove();menuOpen=false;}
function openMenu(){if(menuOpen){closeMenu();return;}menuOpen=true;document.body.insertAdjacentHTML('beforeend','<div class="menu-popover" role="menu" aria-label="Файл проекта">'+button('export','save','Сохранить проект в файл')+button('import','upload','Открыть проект из файла')+'<hr>'+button('download-html','download','Скачать один HTML-файл')+'</div>');}
function downloadDiagnostics(){if(diagnostics)downloadBlob(new Blob([diagnostics.serialize()],{type:'application/json;charset=utf-8'}),'ASA-Robotics-Studio-diagnostics-v'+diagnostics.snapshot().build.version+'.json');}
function downloadBlob(blob,name){
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.hidden=true;document.body.appendChild(a);
 try{a.click();return true;}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),2500);}
}
function downloadProjectFileV26(){
 if(!flushProjectEditorsV25())return false;
 try{
  const snapshot=projectData(),text=serializeProjectFileV26(snapshot,{validateProject});
  if(downloadBlob(new Blob([text],{type:'application/json;charset=utf-8'}),projectFilenameV26(snapshot.name))!==true)throw Error('Браузер не принял файл проекта');
  // A requested download is not proof of a completed disk write. Only the
  // successful durable browser copy changes the existing saved-work baseline.
  const stored=saveProject(snapshot,{notify:false});
  toast(stored?'Файл проекта передан браузеру для сохранения. Копия сохранена в этом браузере.':'Файл проекта передан браузеру для сохранения. Копию в браузере сохранить не удалось; изменения остаются открытыми.');return true;
 }catch(error){toast(error.message||'Не удалось подготовить файл. Все изменения остаются открытыми.');return false;}
}
function downloadStandaloneV26(){
 if(typeof window.__ASA_CLEAN_HTML!=='string'||!window.__ASA_CLEAN_HTML.startsWith('<!doctype html>')){toast('Автономный HTML недоступен. Откройте полную сборку Studio и повторите скачивание.');return false;}
 return downloadBlob(new Blob([window.__ASA_CLEAN_HTML],{type:'text/html;charset=utf-8'}),'main.html');
}
function showModal(mode){
 closeMenu();let body,title;
 if(mode==='models'){title='Реальные детали и источники';body='<p>В приложении используются импортированные CAD, размерные реконструкции покупных деталей и собственные печатные крепления. Происхождение и файлы доступны по кнопке информации в панели компонента. Полная модель Arduino Uno сохраняет объёмные детали; авторская платформа имеет отдельные варианты 138 и 148 мм на основе загруженных STL и OBJ.</p><div class="cad-source-list">'+Object.entries(importedCadModels).map(([id,m])=>'<article><h3>'+esc(m.name||m.label||id)+'</h3><p>'+esc(m.license||'Сведения о лицензии в исходниках')+'</p><a href="'+esc(m.sourceUrl||m.source||'https://github.com/adafruit/Adafruit_CAD_Parts')+'" target="_blank" rel="noopener">Открыть источник</a></article>').join('')+'</div><p>Модели Adafruit получены из STEP. Новые дальномеры восстановлены по размерам и источникам, указанным в их карточках. Для авторской сборки отверстия согласованы с файлами изготовления; произвольная ручная компоновка и детали других поставщиков требуют отдельной проверки. Физическая печать и электрическая сборка этого варианта ещё не испытаны.</p>';}
 else{title='Как пользоваться';body=studioHelpMarkupV23();}
 $('#modal-root').innerHTML='<div class="modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-label="'+title+'"><header><h2>'+title+'</h2>'+ib('close-modal','close','Закрыть')+'</header>'+body+'<div style="text-align:right">'+button('close-modal','','Продолжить работу','primary')+'</div></section></div>';$('#modal-root button').focus();
}
function handleAction(action){
 if(action==='sensor-layout-apply'){
   const proposal=readSensorLayoutProposalV29($('#inspector'),state.robot);
   if(!proposal.valid){toast(proposal.issues.map(issue=>issue.message).join(' · '));return;}
   checkpoint();pause();state.robot.sensorLayoutV27=clone(proposal.layout);
   state.robot.parts.sensor=proposal.layout.ranges[0]?.part||null;
   normalizeRobot(state.robot);invalidateSimulation(state);refreshViews();renderInspector();markDirty();return;
 }
 if(action==='menu'){openMenu();return;}closeMenu();if(action==='settings'){
  $('#modal-root').innerHTML='';studioSettingsV26??=createStudioSettingsV26({document,onAction:handleAction});studioSettingsV26.open({returnFocus:$('.header [data-action="settings"]')});return;
 }if(action==='download-diagnostics'){downloadDiagnostics();return;}
 if(action.startsWith('tab-')){setTab(action.slice(4));return;}if(action.startsWith('tool-')){setTool(action.slice(5));return;}if(action.startsWith('preset-')){if(state.tab!=='field')setTab('field');loadFieldPreset(action.slice(7));return;}if(action.startsWith('kit-')){loadKit(action.slice(4));return;}
 if(['servo-park','servo-forward','servo-push'].includes(action)){checkpoint();setServoAngle(action==='servo-park'?0:action==='servo-push'?(state.field.servoTargetAngle||110):90);if(state.tab==='robot')renderInspector();return;}
 if(action.startsWith('camera-')){const preset=action.slice(7);mainView?.setCamera?.(preset==='follow'&&state.tab==='robot'?'front':preset);if(state.tab==='robot'){robotCamera=preset;renderToolbar();}else{fieldCamera=preset;renderToolbar();}return;}
 const actions={'arm-home':()=>{const arm=state.robot.manipulator;if(!arm)return;checkpoint();pause();arm.targets=createManipulatorConfig(arm).angles;arm.targetGripper=.65;state.sim.armStartPose=clone({...arm,angles:arm.targets,gripper:arm.targetGripper});delete state.sim.armResumeTargets;markDirty();},'arm-hold':()=>{const arm=state.robot.manipulator;if(!arm)return;checkpoint();pause();arm.targets=[...arm.angles];arm.targetGripper=arm.gripper;state.sim.armStartPose=clone(arm);delete state.sim.armResumeTargets;markDirty();},'power-switch':togglePowerSwitch,'robot-select':()=>setRobotTool('select'),'robot-move':()=>setRobotTool('move-part'),'robot-camera':()=>setRobotTool('camera'),'robot-measure':()=>{constructorUI?.close();setRobotTool(state.tool==='measure'?'select':'measure');},'center-mass':()=>{state.view.centerMass=!state.view.centerMass;refreshViews();renderToolbar();markDirty();},play,pause:togglePause,stop,reset,save:downloadProjectFileV26,undo,redo,copy:copySelected,paste:pasteSelection,delete:deleteSelected,duplicate:duplicateSelected,fit:()=>{mainView?.fit?.();if(state.tab==='field')fieldCamera='perspective';if(state.tab==='robot')robotCamera='perspective';renderToolbar();},'zoom-in':()=>mainView?.zoom?.(1),'zoom-out':()=>mainView?.zoom?.(-1),'clear-selection':()=>select(null),'toggle-program-preview':()=>toggleProgramPreview(),'toggle-field-dock':()=>toggleFieldDock(),'toggle-observer':()=>togglePanels('observer'),'toggle-inspector':()=>togglePanels('inspector'),explode:()=>{mergePatch({robot:{explode:state.robot.explode?0:1}});mainView?.fit?.();},'circuit-power':()=>mergePatch({circuit:{powered:!state.circuit.powered}}),'snap-field':()=>changeFieldSetting('snapEnabled',!state.field.snapEnabled),'field-settings':()=>{fieldUI?.setMode('settings');},'empty-assembly':()=>loadKit('empty'),help:()=>showModal('help'),models:()=>showModal('models'),'close-modal':()=>$('#modal-root').innerHTML='','download-html':downloadStandaloneV26,export:downloadProjectFileV26,import:()=>$('#import-file').click(),'layout-reset':()=>{state.layout=defaultLayout();renderWorkspace();renderToolbar();markDirty();}};actions[action]?.();
}
document.addEventListener('click',e=>{
 const details=e.target.closest('[data-sensor-details]');if(details){state.layout.sensorDetailsExpanded=!state.layout.sensorDetailsExpanded;markDirty();updateObservationPanelsV23(document,state);return;}
 const camera=e.target.closest('[data-preview-camera]');if(camera){setPreviewCameraV26(Number(camera.dataset.previewIndex),camera.dataset.previewCamera);return;}
 const home=e.target.closest('[data-preview-home]');if(home){returnRobotFromPreviewV26(Number(home.dataset.previewHome));return;}
 const t=e.target.closest('[data-tab]');if(t){setTab(t.dataset.tab);return;}const a=e.target.closest('[data-action]');if(a){handleAction(a.dataset.action);return;}
 for(const [attr,fn] of [['data-object',v=>addObject(v)],['data-component',v=>constructorUI?.chooseComponent(v)],['data-field-category',v=>{fieldCategory=v;renderInspector();}],['data-robot-pane',v=>{robotPane=v;renderInspector();}],['data-part-category',v=>{partCategory=v;selectedCatalogId=Object.values(PART_CATALOG).find(p=>p.category===v)?.id;selectedSlot=null;renderInspector();}],['data-remove-slot',removeSlot],['data-add-slot',showSlotCatalog],['data-slot',v=>select({kind:'part',id:v})],['data-color',v=>mergePatch({robot:{color:v}})],['data-expand-view',setTab]]){const el=e.target.closest('['+attr+']');if(el){fn(el.getAttribute(attr));return;}}
 const install=e.target.closest('[data-install]');if(install){installComponent(install.dataset.install,$('#install-target')?.value);return;}
 const collapse=e.target.closest('[data-collapse-preview]');if(collapse){const collapsed=collapse.closest('.preview-card').classList.toggle('collapsed');collapse.setAttribute('aria-expanded',String(!collapsed));collapse.setAttribute('aria-label',collapsed?'Развернуть окно':'Свернуть окно');collapse.title=collapsed?'Развернуть окно':'Свернуть окно';syncViewVisibility();return;}
 if(e.target.classList.contains('modal-backdrop'))$('#modal-root').innerHTML='';if(menuOpen&&!e.target.closest('.menu-popover'))closeMenu();
});
document.addEventListener('dragstart',e=>{const el=e.target.closest('[data-object]');if(el){e.dataTransfer.setData('application/x-asa-object',el.dataset.object);e.dataTransfer.setData('text/plain',el.dataset.object);e.dataTransfer.effectAllowed='copy';}});
document.addEventListener('input',e=>{if(e.target.matches('[data-field-servo-angle]')){setServoAngle(e.target.value);return;}if(e.target.matches('input[type=range][data-setting]'))settingChange(e.target);});
document.addEventListener('pointerdown',e=>{if(e.target.matches('[data-field-servo-angle]'))checkpoint();if(e.target.matches('input[type=range][data-setting]')){checkpoint();pause();}});
document.addEventListener('change',e=>{if(e.target.matches('[data-sensor-layout] select')){refreshSensorLayoutProposalV29(e.target.closest('[data-sensor-layout]'),state.robot);return;}const key=e.target.dataset.virtualInput;if(!['keyboard','pointer'].includes(key)||state.robot.manipulator)return;checkpoint();pause();state.robot.inputs[key]=e.target.checked;clearManipulatorInputsV20(state);refreshViews();renderInspector();markDirty();});
document.addEventListener('change',e=>{if(e.target.matches('[data-robot-preset]')){loadKit(e.target.value);return;}if(e.target.dataset.previewSelect!==undefined){const i=Number(e.target.dataset.previewSelect);state.layout.previews[state.tab][i]=e.target.value;(state.layout.previewExplicit[state.tab]??=[])[i]=true;if(state.tab==='program'&&i===1)state.layout.programSecondaryAuto=false;renderWorkspace();markDirty();return;}if(e.target.matches('[data-field-preset]')){loadFieldPreset(e.target.value);return;}if(e.target.matches('[data-setting]')&&e.target.type!=='range')settingChange(e.target);});
let importProjectSequenceV26=0;
async function importProjectFileV26(file){
 if(!file)return false;const sequence=++importProjectSequenceV26;
 try{
  if(file.size>PROJECT_FILE_LIMIT_V26)throw Error('Файл проекта больше 20 МБ');
  const text=await file.text();if(sequence!==importProjectSequenceV26)return false;
  const {project:d}=parseProjectFileV26(text,{validateProject});
  if(d.field.image)await ensureFieldImage(d.field.image);
  if(sequence!==importProjectSequenceV26)return false;
  return await savedProjectGuardV25.run({all:true},()=>{
   if(sequence!==importProjectSequenceV26)return false;
   pause();Object.assign(state,d);baselineObjects=clone(state.objects);state.sim=defaultSim();window.Robotics3D.resetSimulation(state,{preserveObjectPose:true});state.selected=null;history=[];future=[];invalidateSimulation(state);fieldManager?.initialize({restored:true});fieldAudio?.setEnabled(!!state.view.sound,state.sim);renderShell();markDirty();toast('Проект открыт из файла');return true;
  });
 }catch(error){if(sequence===importProjectSequenceV26)toast(error.message||'Не удалось открыть проект. Текущая работа остаётся на месте.');return false;}
}
$('#import-file').addEventListener('change',e=>{const file=e.target.files?.[0];e.target.value='';void importProjectFileV26(file);});
async function importFieldImageFile(file){
 if(!file)return false;const originalField=state.field;
 try{
  toast('Подготавливаю изображение поля…');
  const image=await prepareFieldImageFile(file,originalField);
  if(state.field!==originalField){toast('Поле уже изменилось. Выберите изображение ещё раз для нового поля.');return false;}
  commitFieldImage(image);select({kind:'image',id:'field-image'});fieldUI?.showImageSettings?.();toast('Изображение добавлено. Перенесите его или измените размер за углы.');return true;
 }catch(error){toast(error.message||'Не удалось открыть изображение поля');return false;}
}
$('#field-image-file').addEventListener('change',async e=>{try{await importFieldImageFile(e.target.files?.[0]);}finally{e.target.value='';}});
let customImportUnits='mm';
function chooseCustomFile(units){customImportUnits=['mm','cm','m'].includes(units)?units:'mm';$('#custom-import-file').click();}
function refreshCustom(id,openPanel=false){state.robot.customRevision=(state.robot.customRevision||0)+1;normalizeRobot(state.robot);invalidateSimulation(state);state.selected=id?{kind:'part',id}:null;refreshViews();renderInspector();markDirty();if(id&&openPanel)constructorUI?.chooseComponent(id);}
function addCustomPrimitive(kind){try{const part=makeCustomPrimitive(kind,uid('custom'));validateCustomParts([...(state.robot.customParts||[]),part]);checkpoint();pause();state.robot.builderMode='custom';state.robot.customParts.push(part);refreshCustom(part.id,true);renderToolbar();}catch(e){toast(e.message);}}
function changeCustomPart(id,key,value){const part=state.robot.customParts.find(p=>p.id===id);if(!part)return;try{const next=clone(part);if(key.startsWith('position-')||key.startsWith('rotation-')){const pose=customPartPose(state.robot,part);next.position=[...pose.position];next.rotation=[...pose.rotation];}if(key==='name')next.name=String(value).slice(0,80);else if(key==='color')next.color=value;else if(key==='mass')next.mass=Number(value)/1000;else if(key!=='base'){const [field,axis]=key.split('-'),i=Number(axis);if(!['position','rotation','size'].includes(field)||i<0||i>2)return;next[field][i]=Number(value)/(field==='rotation'?180/Math.PI:1000);if(field==='size'&&part.kind==='cylinder'&&(i===0||i===2))next.size[0]=next.size[2]=next.size[i];}const checked=validateCustomParts(state.robot.customParts.map(p=>p.id===id?next:p));checkpoint();pause();state.robot.customParts=checked;if(key==='base')state.robot.customBaseId=value?id:null;else if(key.startsWith('position-')||key.startsWith('rotation-'))delete state.robot.placements?.[id];refreshCustom(id);}catch(e){toast(e.message);}}
function removeCustomPart(id){checkpoint();pause();state.robot.customParts=state.robot.customParts.filter(p=>p.id!==id);delete state.robot.placements?.[id];if(state.robot.customBaseId===id)state.robot.customBaseId=null;constructorUI?.close();refreshCustom(null);}
function duplicateCustomPart(id){try{const part=state.robot.customParts.find(p=>p.id===id);if(!part)return;const next=clone(part),pose=customPartPose(state.robot,part);next.id=uid('custom');next.name=part.name+' · копия';next.position=[pose.position[0]+.010,pose.position[1],pose.position[2]];next.rotation=[...pose.rotation];validateCustomParts([...state.robot.customParts,next]);checkpoint();pause();state.robot.customParts.push(next);refreshCustom(next.id,true);}catch(e){toast(e.message);}}
$('#custom-import-file').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{const part=await importCustomPart(file,customImportUnits,uid('custom'));validateCustomParts([...state.robot.customParts,part]);checkpoint();pause();state.robot.builderMode='custom';state.robot.customParts.push(part);refreshCustom(part.id,true);renderToolbar();mainView?.fit?.();toast('Модель импортирована. Проверьте размер, массу и места крепления.');}catch(error){toast(error.message||'Не удалось открыть 3D-модель');}e.target.value='';});


document.addEventListener('click',e=>{const tool=e.target.closest('[data-arm-tool]'),active=e.target.closest('[data-arm-tool-active]');if(!state.robot.manipulator||(!tool&&!active))return;checkpoint();pause();if(tool)setManipulatorTool(state.robot,tool.dataset.armTool);else setManipulatorToolActive(state.robot,!state.robot.manipulator.toolActive);const authored=state.sim.armStartPose;if(authored?.kind===state.robot.manipulator.kind){if(tool)setManipulatorTool({manipulator:authored},tool.dataset.armTool);else setManipulatorToolActive({manipulator:authored},state.robot.manipulator.toolActive);}delete state.sim.armResumeTargets;refreshViews();renderInspector();markDirty();});

document.addEventListener('pointerdown',e=>{if(e.target.matches('[data-arm-joint],[data-arm-gripper],[data-arm-speed]')){checkpoint();pause();}});
function editManipulatorSensorV20(key,enabled){
 const arm=state.robot.manipulator;if(!arm||!['distance','color','keyboard','pointer'].includes(key)||arm.sensors?.[key]===enabled)return false;
 checkpoint();pause();setManipulatorSensorV20(state.robot,key,enabled);
 if(state.sim.armStartPose?.kind===arm.kind)setManipulatorSensorV20({manipulator:state.sim.armStartPose},key,enabled);
 delete state.sim.armResumeTargets;delete state.sim.manipulatorSensors;resetProgramV14(state);resetSourceProgramV17(state);invalidateSimulation(state);
 if(state.tab==='program')renderWorkspace();else{refreshViews();renderInspector();}markDirty();return true;
}
document.addEventListener('change',e=>{if(e.target.matches('[data-arm-sensor]'))editManipulatorSensorV20(e.target.dataset.armSensor,e.target.checked);});
function editManipulatorControlV18(kind,index,value){
 const arm=state.robot.manipulator;if(!arm)return false;
 const authored=state.sim.armStartPose?.kind===arm.kind?state.sim.armStartPose:null;
 if(kind==='joint'&&Number.isInteger(index)&&index>=0&&index<arm.angles.length&&MANIPULATOR_LIMITS[index]){arm.targets[index]=clamp(value,...MANIPULATOR_LIMITS[index]);if(authored)authored.angles[index]=authored.targets[index]=arm.targets[index];}
 else if(kind==='gripper'){arm.targetGripper=clamp(value,0,100)/100;if(authored)authored.gripper=authored.targetGripper=arm.targetGripper;}
 else if(kind==='speed'){arm.speed=clamp(value,5,120);if(authored)authored.speed=arm.speed;}
 else return false;
 delete state.sim.armResumeTargets;markDirty();return true;
}
document.addEventListener('input',e=>{if(e.target.matches('[data-arm-joint]'))editManipulatorControlV18('joint',Number(e.target.dataset.armJoint),e.target.value);else if(e.target.matches('[data-arm-gripper]'))editManipulatorControlV18('gripper',null,e.target.value);else if(e.target.matches('[data-arm-speed]'))editManipulatorControlV18('speed',null,e.target.value);});

function updateManual(){manual.forward=0;manual.turn=0;}
installProjectSaveShortcutV17(document,()=>{if(!document.querySelector('.project-transition-v25,.studio-settings-backdrop-v26'))downloadProjectFileV26();});
document.addEventListener('keydown',e=>{if(studioSettingsV26?.isOpen)return;if(e.target.closest('.program-editor-v15,.blocklyWidgetDiv,.blocklyDropDownDiv,.blocklyContextMenu'))return;if(state.sim.running&&['field','program'].includes(state.tab)&&views.some(view=>view.inputs&&view.active!==false)&&programSensorCapabilitiesV20(state.robot).keyboard&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target.closest('input,textarea,select,button,summary,a[href],[role=button],[role=tab],[contenteditable],[role=separator]')&&!$('#modal-root').children.length){if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();return;}if(e.key==='Escape'){fieldUI?.cancelDrag();closeMenu();$('#modal-root').innerHTML='';if(state.tab==='robot'&&state.tool==='measure')setRobotTool('select');select(null);return;}if(e.target.closest('input,textarea,select,button,summary,a[href],[role=button],[role=tab],[contenteditable],[role=separator]')||$('#modal-root').children.length)return;if(e.code==='Space'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();if(!e.repeat)play();return;}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();return;}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='c'){e.preventDefault();copySelected();return;}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='v'){e.preventDefault();pasteSelection();return;}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'){e.preventDefault();duplicateSelected();return;}if(e.ctrlKey||e.metaKey||e.altKey)return;if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();deleteSelected();return;}if(e.key.toLowerCase()==='r'&&state.selected?.kind==='object'){const o=state.objects.find(x=>x.id===state.selected.id);if(o)quarterTurnFieldObject(o.id,e.shiftKey?'x':'y');return;}});
document.addEventListener('keyup',e=>{pressed.delete(e.key.length===1?e.key.toLowerCase():e.key);updateManual();});window.addEventListener('blur',()=>{pressed.clear();updateManual();});window.addEventListener('resize',()=>{syncViewVisibility();for(const v of views)if(v.active!==false)v.api?.resize?.();});compactViewport.addEventListener('change',()=>{renderWorkspace();renderToolbar();});document.addEventListener('visibilitychange',()=>{if(document.hidden&&state.sim.running)pause();syncViewVisibility();});
constructorUI=createConstructorUI({getState:()=>state,virtualInputsHTML:()=>virtualInputsHTMLV21()+sensorLayoutMarkupV29(state.robot),onInstall:installComponent,onCustomImport:chooseCustomFile,onCustomPrimitive:addCustomPrimitive,onCustomChange:changeCustomPart,onCustomRemove:removeCustomPart,onCustomDuplicate:duplicateCustomPart,onRemoveSlot:removeSlot,onSelectSlot:slot=>select({kind:'part',id:slot}),onHighlight:slot=>{state.selected=slot?{kind:'part',id:slot}:null;refreshViews();},onKit:loadKit,onEmpty:()=>handleAction('empty-assembly'),onBeginEdit:editStart,onBeginServoEdit:checkpoint,onServoAngle:setServoAngle,onAssemblySetting:setAssemblySetting,onPowerSwitch:togglePowerSwitch,onExplode:value=>{state.robot.explode=clamp(value,0,1);refreshViews();markDirty();},onPlacement:setPartPlacement,onResetPlacement:slot=>{if(state.robot.sensorLayoutV27&&!spatialAssemblyChangeAllowedV29(r=>{delete r.placements?.[slot];}))return;checkpoint();pause();delete state.robot.placements?.[slot];normalizeRobot(state.robot);refreshViews();renderInspector();markDirty();},onMovePart:slot=>{state.selected={kind:'part',id:slot};setRobotTool('move-part');},onSnapMounts:value=>{state.robot.snapMounts=value;markDirty();},onCenterMass:()=>handleAction('center-mass'),onLineSensorCount:value=>{if(state.robot.sensorLayoutV27&&!spatialAssemblyChangeAllowedV29(r=>{r.lineSensorCount=clamp(value,1,3);delete r.placements?.lineSensor;}))return;checkpoint();pause();state.robot.lineSensorCount=clamp(value,1,3);delete state.robot.placements?.lineSensor;normalizeRobot(state.robot);invalidateSimulation(state);refreshViews();renderInspector();markDirty();},toast});
fieldManager=createFieldWorkspaceManager({getState:()=>state,getAuthoringObjects:()=>baselineObjects,onBeforeReplace:fieldTransitionV25,onApplyPreset:loadFieldPreset,onApplyDocument:applyFieldDocument,onPrepareDocument:doc=>doc.field.image?ensureFieldImage(doc.field.image):undefined,onChanged:()=>{savedProjectGuardV25?.invalidateComparison();fieldUI?.refreshHeader();},onMetadataChanged:markDirty,notify:toast,download:downloadBlob});
fieldManager.initialize({restored:!!lastSaved});
fieldAudio=createFieldAudio({onUnavailable:toast});
fieldUI=createFieldUI({getState:()=>state,isSidebarVisible:()=>compactViewport.matches?!state.layout.mobileFieldDockCollapsed:!state.layout.inspectorHidden,getFieldImageStatus:()=>state.field.image?fieldImageStatus(state.field.image).status:'ready',onFieldImageAction:fieldImageAction,onFieldImageChange:changeFieldImage,getFieldSummary:()=>fieldManager.getSummary(),onReloadField:()=>fieldManager.reloadCurrent(),onOpenFields:()=>fieldManager.openGallery(),onSaveField:opts=>fieldManager.saveCurrent(opts),onExportField:()=>fieldManager.exportCurrent(),onImportField:()=>fieldManager.importField(),onAddObject:addObject,onBeginObjectEdit:id=>editStart({kind:'object',id}),onEndObjectEdit:id=>editEnd({kind:'object',id}),onBeginLineEdit:id=>editStart({kind:'line',id}),onEndLineEdit:id=>editEnd({kind:'line',id}),onEditObject:editFieldObject,onReplaceObject:editFieldObject,onFieldSetting:changeFieldSetting,onPreset:loadFieldPreset,onAddText:addTextMark,onCopy:sel=>{state.selected=sel;copySelected();},onPaste:pasteSelection,hasClipboard:()=>!!fieldClipboard,onTool:tool=>{setTool(tool);renderInspector();},getDropPoint:(x,y,spec)=>mainView?.getFieldPoint?.(x,y,spec),onCatalogPreview:(spec,x,y)=>mainView?.setCatalogPreview?.(spec,x,y),onRobotInspect:()=>setTab('robot'),onRobotStart:returnRobotToStartV18,onRobotPose:editRobotFieldPose,onBeginRobotPose:editStart,onServo:setServoAngle,onBeginServoEdit:checkpoint,onDelete:sel=>{state.selected=sel;deleteSelected();},onDuplicate:sel=>{state.selected=sel;duplicateSelected();fieldUI.select(state.selected);},onLineEdit:editLineMark});
window.Robotics3D.resetSimulation(state,{preserveObjectPose:true});renderShell();if(state.field.image)warmFieldImage();
savedProjectGuardV25=createSavedProjectGuardV25({snapshot:projectData,flush:flushProjectEditorsV25,save:saveProject,choose:({changes,scope})=>confirmProjectTransitionV25({document,changes,title:scope.title,description:scope.description}),context:()=>[robotProgramFamilyV21(state.robot),state.program.control,state.program.mode].join('|'),onError:error=>toast(error.message||'Переход отменён. Изменения остаются в проекте.')});
let last=performance.now(),lastUi=0;function frame(now){const dt=Math.min((now-last)/1000,.25);last=now;const wasRunning=state.sim.running;try{if(!document.hidden)window.Robotics3D.stepSimulation(state,dt,commands());}catch(e){diagnostics?.record('simulation.error',{error:e});console.error(e);state.sim.running=false;}fieldAudio?.update(state);if(wasRunning!==state.sim.running)renderToolbar();if(now-lastUi>80){refreshViews();lastUi=now;}frameCount++;requestAnimationFrame(frame);}requestAnimationFrame(frame);
diagnostics.record('app.ready');window.addEventListener('pagehide',event=>{clearManipulatorInputsV20(state);if(!event.persisted){studioSettingsV26?.dispose();for(const view of views){view.inputControls?.dispose();view.inputs?.dispose();}diagnostics?.dispose();}});
window.ASAStudio={getState:()=>clone(state),setTab,loadKit,reset,play,pause:togglePause,stop,addObject,save:saveProject,loadFieldPreset,stats:()=>({views:views.length,frames:frameCount})};

document.addEventListener('visibilitychange',()=>{if(document.hidden)fieldAudio?.suspend();});
