import {SENSOR_SIDE_LABELS_V27,SENSOR_SIDES_V27,getSensorLayoutV27} from './sensor-layout-v27.js';
/* Native Scratch Blocks 2.1.19, the exact engine used by ASA Lab. Theme,
 * definitions, shadows and Arduino connection semantics are copied unchanged
 * from the owner-authored source identified in assets/asa-lab-v15/provenance. */
import * as ScratchBlocks from 'scratch-blocks';
import {injectScratchWorkspaceV29,disposeScratchWorkspaceV29} from './scratch-lifecycle-v29.js';
import {registerArduinoBlockDefinitions} from './asa-scratch-definitions-v15.js';
import {ARDUINO_SCRATCH_THEME,ARDUINO_WORKSPACE_PLUGINS,configureArduinoConnections,configureArduinoPaletteScroll,registerArduinoConnectionChecker} from '../assets/asa-lab-v15/source/arduino-block-ui.ts';
import {TOOLBOX_INPUT_DEFAULTS,TOOLBOX_FIELD_DEFAULTS} from '../assets/asa-lab-v15/source/arduino-block-schema.ts';
import {SCRATCH_MEDIA as SCRATCH_MEDIA_V15} from './scratch-media-v15.js';
import {programToScratchStateV15,scratchStateToProgramV15} from './program-scratch-adapter-v15.js';
import {SIMPLE_NATIVE_DEFINITIONS_V16,ROBOT_LIFECYCLE_TYPES_V16} from './program-simple-v16.js';
import {installStudentClipboardPolicyV17} from './program-student-policy-v17.js';
import {programLayoutV17} from './program-ui-state-v17.js';
import {SCRATCH_CONNECT_SOUND_V17} from './program-connect-sound-v17.js';
import {commitScratchFieldEditorsV17} from './project-shortcuts-v17.js';
import {programSensorBlockAvailableV20,programSensorCapabilitiesV20,programHardwareDistanceAvailableV20} from './manipulator-inputs-v20.js';
import {executableScratchIdsV19} from './program-learning-v19.js';
import {installScratchPaletteInsertionV24} from './scratch-tap-insert-v24.js';
import {installScratchDuplicationV26} from './scratch-duplicate-v26.js';
const num=value=>({type:'asa_number',fields:{VALUE:String(value)}});
const pin=value=>({type:'asa_pin',fields:{VALUE:String(value)}});
const customDefaults={robot_motor:{SPEED:num(45)},robot_motors:{SPEED:num(45)},robot_turn:{SPEED:num(35)},robot_wheels:{LEFT:num(45),RIGHT:num(45)},robot_servo:{ANGLE:num(90)},robot_pin_mode:{PIN:pin(5)},asa_robot_joint_set:{ANGLE:num(35)},asa_robot_gripper:{GRIPPER:num(100)}};
export const SCRATCH_CATEGORY_TYPES_V15={
  events:['asa_setup','asa_loop'],
  motion:['robot_motors','robot_motor','robot_turn','robot_wheels','robot_motor_stop','robot_servo'],
  output:['robot_pin_mode','asa_builtin_led','asa_digital_write','asa_analog_write','asa_servo_write','asa_tone','asa_play_note','asa_no_tone','asa_serial_print','asa_rgb_write','asa_lcd_setup','asa_lcd_print','asa_lcd_cursor','asa_lcd_clear','asa_lcd_i2c_setup','asa_7seg_setup','asa_7seg_print','asa_7seg_clear','asa_neopixel_setup','asa_neopixel_set'],
  input:['asa_digital_read','asa_analog_read','asa_ultrasonic','asa_pulse_in','asa_millis','asa_temperature','asa_servo_read','asa_serial_available','asa_serial_read','asa_ir_read'],
  sensors:['robot_color','robot_key_pressed','robot_pointer_available','robot_pointer_x','robot_pointer_y','robot_distance','robot_reflectance','robot_line','robot_motor_angle','robot_motor_turns','robot_motor_power','asa_millis','asa_serial_print'],
  control:['asa_wait','asa_repeat','asa_forever','asa_if','asa_if_else','asa_while','asa_for'],
  data:['asa_number','asa_text','asa_math_add','asa_math_minus','asa_math_multiply','asa_math_divide','asa_math_modulo','asa_compare_lt','asa_compare_eq','asa_compare_gt','asa_logic_and','asa_logic_or','asa_logic_not','asa_random','asa_map','asa_constrain','asa_abs','asa_level'],
  variables:['asa_var_get','asa_var_set','asa_var_change'],
  comment:['asa_comment'],
  arm:['asa_robot_joint_set','asa_robot_gripper','asa_robot_tool','asa_robot_tool_active']
};
let extrasRegistered=false;
export function registerRobotScratchBlocksV15(){
  registerArduinoConnectionChecker();registerArduinoBlockDefinitions();if(extrasRegistered)return;extrasRegistered=true;
  function fieldRobot(field){
    const w=field.getSourceBlock()?.workspace;return w?.asaRobotV20||w?.targetWorkspace?.asaRobotV20;
  }
  function rangeChoices(){
    const robot=fieldRobot(this),active=new Set(getSensorLayoutV27(robot||{}).ranges.map(c=>c.id));
    return [['Основной','primary'],...SENSOR_SIDES_V27.flatMap(side=>[1,2].map(n=>{
      const id='range-'+side+'-'+n;
      return [SENSOR_SIDE_LABELS_V27[side]+' '+n+(active.has(id)?'':' · не установлен'),id];
    }))];
  }
  function lineChoices(){
    const robot=fieldRobot(this),active=new Set(getSensorLayoutV27(robot||{}).lines.map(c=>c.index));
    return ['спереди слева','спереди справа','спереди третий','сзади слева','сзади справа'].map((name,i)=>[name+(active.has(i)?'':' · не установлен'),String(i)]);
  }
  const slot=name=>({type:'input_value',name,check:'Number'});
  const statement=(type,message0,args0=[],style='motion',tooltip='')=>({type,message0,args0,previousStatement:null,nextStatement:null,inputsInline:true,style,tooltip});
  ScratchBlocks.common.defineBlocksWithJsonArray([
    ...SIMPLE_NATIVE_DEFINITIONS_V16.map(d=>({...d,...(d.output==='Boolean'?{outputShape:ScratchBlocks.OUTPUT_SHAPE_HEXAGONAL}:{})})),
    statement('robot_wheels','колёса: левое %1 % · правое %2 %',[slot('LEFT'),slot('RIGHT')],'motion','Скорость каждого колеса от −100 до 100%. Минус — назад.'),
    statement('robot_stop','остановить колёса'),
    statement('robot_servo','сервопривод толкателя: %1 °',[slot('ANGLE')],'motion','Задать угол сервопривода толкателя от 0 до 180°. Это поворот рычага, а не направление движения робота.'),
    statement('robot_pin_mode','режим вывода %1 %2',[slot('PIN'),{type:'field_dropdown',name:'MODE',options:[['выход','OUTPUT'],['вход','INPUT'],['вход с подтяжкой','INPUT_PULLUP']]}],'motion','Перед digitalWrite / analogWrite настройте выход. Режимы сохраняются до остановки.'),
    {type:'robot_distance',message0:'расстояние %1, см',args0:[{type:'field_dropdown',name:'CHANNEL',options:rangeChoices}],output:'Number',style:'sensing',tooltip:'Расстояние текущего дальномера с учётом его высоты и направления.'},
    {type:'robot_line',message0:'линия %1',args0:[{type:'field_dropdown',name:'INDEX',options:lineChoices}],output:'Boolean',style:'sensing',tooltip:'Истина над тёмной линией. Для аналогового датчика это сравнение его АЦП с порогом 512; для цифрового — сигнал DO.'},
    {type:'robot_reflectance',message0:'отражённый свет %1',args0:[{type:'field_dropdown',name:'INDEX',options:lineChoices}],output:'Number',style:'sensing',tooltip:'Показание установленного аналогового датчика AO: от 0 (тёмная поверхность) до 1023 (светлая). Цифровой KY-033 не поддерживает эту команду.'},
    statement('asa_robot_joint_set','сустав %1: угол %2 °',[{type:'field_dropdown',name:'JOINT',options:function(){const workspace=this.getSourceBlock()?.workspace,kind=workspace?.asaControlV19==='arduino'?null:workspace?.asaRobotKindV19||workspace?.targetWorkspace?.asaRobotKindV19;return [['1 · основание','1'],['2 · плечо','2'],['3 · локоть','3'],[kind==='articulated'?'4 · наклон кисти':'4 · кисть','4'],...(kind==='articulated'?[['5 · вращение кисти','5']]:[])];}},slot('ANGLE')],'motion','Целевая позиция сустава стационарного манипулятора. Движение плавное; предел зависит от сустава.'),
    statement('asa_robot_gripper','раскрыть захват на %1 %',[slot('GRIPPER')],'motion','0% — закрыт; 100% — открыт. После команды можно добавить ожидание.')
  ]);
  // Scratch's shape_hat extension creates a next connection during init.
  // Studio's lifecycle blocks contain their own DO stack; the outside of the
  // container is a closed cap. Apply this after the native extensions, keeping
  // the genuine renderer, hat shape and inner statement connection intact.
  for(const type of ROBOT_LIFECYCLE_TYPES_V16){
    const definition=ScratchBlocks.Blocks[type],initialize=definition.init;
    definition.init=function(){initialize.call(this);this.setNextStatement(false);};
  }
}
function toolboxBlock(type,fields){const defaults={...TOOLBOX_INPUT_DEFAULTS[type],...customDefaults[type]};return {kind:'block',type,fields:{...TOOLBOX_FIELD_DEFAULTS[type],...fields},...(Object.keys(defaults).length?{inputs:Object.fromEntries(Object.entries(defaults).map(([name,shadow])=>[name,{shadow}]))}:{})};}
export function scratchCategoryTypesV16(category,control='simple',robot){
  if(control==='simple'&&['output','input'].includes(category))category='motion';
  if(control==='simple'&&category==='control')return ['robot_start','robot_forever',...SCRATCH_CATEGORY_TYPES_V15.control];
  let types=SCRATCH_CATEGORY_TYPES_V15[category]||SCRATCH_CATEGORY_TYPES_V15.events;
  if(control==='arduino'&&category==='control')types=[...SCRATCH_CATEGORY_TYPES_V15.events,...types];
  if(control==='arduino'&&category==='output'&&robot?.manipulator)types=[...SCRATCH_CATEGORY_TYPES_V15.arm,...types];
  if(control==='simple'&&category==='sensors')types=[...types,'asa_serial_available','asa_serial_read'];
  const available=robot?types.filter(type=>programSensorBlockAvailableV20(type,robot)&&(!['asa_ultrasonic','asa_pulse_in'].includes(type)||programHardwareDistanceAvailableV20(robot))&&!['asa_temperature','asa_ir_read'].includes(type)):types;
  if(control!=='simple')return available;
  return available.map(type=>type==='asa_setup'?'robot_start':type==='asa_loop'?'robot_forever':type==='asa_level'?'robot_boolean':type);
}
function toolbox(category,workspace,control){
  if(category==='variables')return {kind:'flyoutToolbox',contents:[{kind:'button',text:'Создать переменную',callbackkey:'ROBOT_CREATE_VARIABLE'},...workspace.getAllVariables().flatMap(variable=>SCRATCH_CATEGORY_TYPES_V15.variables.map(type=>toolboxBlock(type,{NAME:{id:variable.getId(),name:variable.name,type:''}})))]};
  return {kind:'flyoutToolbox',contents:scratchCategoryTypesV16(category,control,workspace.asaRobotV20).map(type=>toolboxBlock(type))};
}
export function createScratchWorkspaceV15(host,options={}){
  registerRobotScratchBlocksV15();
  let loading=false,disposed=false,changeFrame=0,resizeFrame=0,fitFrame=0,insertFrame=0,category=options.category||(options.control==='arduino'?'events':'motion'),control=options.control==='arduino'?'arduino':'simple',lastHighlight=null,paletteVisible=false,layout=options.layout||{},paletteWidth=260,paletteScale=.675,audio=null,lastGesture=-Infinity,lastSound=-Infinity,paletteInsertion=null,fragmentDuplication=null;
  host.classList.toggle('ps-simple-workspace',control==='simple');
  const workspace=injectScratchWorkspaceV29(ScratchBlocks,host,{media:'data:,',toolbox:{kind:'flyoutToolbox',contents:[]},scratchTheme:ScratchBlocks.ScratchBlocksTheme.CLASSIC,theme:ARDUINO_SCRATCH_THEME,trashcan:true,sounds:false,plugins:ARDUINO_WORKSPACE_PLUGINS,scrollbars:true,zoom:{controls:true,wheel:true,startScale:host.clientWidth<=600?.68:.78,maxScale:1.5,minScale:.35,scaleSpeed:1.1},move:{scrollbars:true,drag:true,wheel:true}});
  configureArduinoConnections(workspace);configureArduinoPaletteScroll(workspace);
  const releaseClipboardPolicy=installStudentClipboardPolicyV17(ScratchBlocks,workspace);
  const flyout=workspace.getFlyout();
  function setRobot(robot){const changed=JSON.stringify(workspace.asaCapabilitiesV20)!==JSON.stringify(programSensorCapabilitiesV20(robot));workspace.asaRobotV20=robot;workspace.asaCapabilitiesV20=programSensorCapabilitiesV20(robot);const kind=robot?.manipulator?.kind||'';workspace.asaRobotKindV19=kind;workspace.asaControlV19=control;if(flyout){flyout.getWorkspace().asaRobotV20=robot;flyout.getWorkspace().asaRobotKindV19=kind;flyout.getWorkspace().asaControlV19=control;}if(changed&&workspace.asaToolboxReadyV20)setCategory(category);}
  setRobot(options.robot);
  if(flyout){
    // The same per-workspace hooks used by ASA Lab ArduinoCodePanel. Native
    // drag/connection metrics remain authoritative; the workspace is not scaled
    // with CSS and the palette is not a bitmap copy of Scratch blocks.
    Object.defineProperty(flyout,'getWidth',{configurable:true,value:()=>paletteWidth});
    Object.defineProperty(flyout,'getFlyoutScale',{configurable:true,value:()=>paletteScale});
  }
  function updatePaletteSize(){
    const dimensions=programLayoutV17({...layout,categoryWidth:38},host.clientWidth+44);
    paletteWidth=dimensions.paletteWidth;paletteScale=dimensions.paletteScale;
    if(flyout&&Math.abs(flyout.getWorkspace().scale-paletteScale)>.001){flyout.getWorkspace().setScale(paletteScale);flyout.reflow();}
    options.onPaletteState?.({visible:paletteVisible,width:paletteWidth,scale:paletteScale});
  }
  function gesture(){lastGesture=performance.now();if(!layout.sound)return;if(!audio&&globalThis.Audio){audio=new Audio(SCRATCH_CONNECT_SOUND_V17);audio.preload='auto';audio.volume=.23;audio.load();}}
  function connectionSound(event){if(!layout.sound||loading||disposed||document.hidden||!event.newParentId||event.newParentId===event.oldParentId||performance.now()-lastGesture>2000||performance.now()-lastSound<90)return;if(!event.reason?.some(reason=>reason==='connect'||reason==='drag'))return;if(audio){audio.currentTime=0;audio.play()?.catch?.(()=>{});lastSound=performance.now();}}
  // All four original media assets are embedded. No CDN is consulted offline.
  function applyMedia(root=host){const images=[...(root.matches?.('image')?[root]:[]),...root.querySelectorAll('image')];for(const img of images){const href=img.getAttribute('href')||img.getAttributeNS('http://www.w3.org/1999/xlink','href')||'';for(const [name,url]of Object.entries(SCRATCH_MEDIA_V15))if(href.endsWith(name)){img.setAttribute('href',url);img.setAttributeNS('http://www.w3.org/1999/xlink','xlink:href',url);break;}}}
  applyMedia();const mediaObserver=new MutationObserver(records=>{for(const record of records)for(const child of record.addedNodes)if(child.nodeType===1)applyMedia(child);});mediaObserver.observe(host,{childList:true,subtree:true});
  const css=document.createElement('style');css.textContent=`.program-editor-v15 .blocklyTreeIcon{background-image:url("${SCRATCH_MEDIA_V15['sprites.png']}")}`;host.append(css);
  ScratchBlocks.ScratchVariables.setPromptHandler((message,defaultValue,callback)=>{const response=window.prompt(message,defaultValue);callback(response);});
  workspace.registerButtonCallback('ROBOT_CREATE_VARIABLE',()=>ScratchBlocks.ScratchVariables.createVariable(workspace));
  function setCategory(next){workspace.asaToolboxReadyV20=true;category=next;workspace.updateToolbox(toolbox(category,workspace,control));workspace.getFlyout()?.setVisible(paletteVisible);configureArduinoConnections(workspace);configureArduinoPaletteScroll(workspace);applyMedia();paletteInsertion?.refresh();}
  function markActivity(snapshot){const active=executableScratchIdsV19(snapshot);for(const block of workspace.getAllBlocks(false)){const svg=block.getSvgRoot?.();if(!svg)continue;const enabled=active.has(block.id),parent=block.getParent?.();svg.classList.toggle('ps-stack-inactive',!enabled&&(!parent||active.has(parent.id)));svg.setAttribute('data-program-active',String(enabled));}}
  function flush(){changeFrame=0;if(disposed||loading||fragmentDuplication?.isPending())return;try{const snapshot=ScratchBlocks.serialization.workspaces.save(workspace);markActivity(snapshot);options.onChange?.(scratchStateToProgramV15(snapshot));}catch(error){options.onError?.(error);}}
  function onChange(event){if(loading||disposed||event.isUiEvent)return;if(event.type===ScratchBlocks.Events.BLOCK_MOVE)connectionSound(event);if(event.type===ScratchBlocks.Events.VAR_CREATE||event.type===ScratchBlocks.Events.VAR_DELETE||event.type===ScratchBlocks.Events.VAR_RENAME){if(category==='variables')setCategory(category);}cancelAnimationFrame(changeFrame);changeFrame=requestAnimationFrame(flush);}
  workspace.addChangeListener(onChange);
  function load(program){fragmentDuplication?.cancel('Неразмещённая копия отменена при смене программы.');loading=true;ScratchBlocks.Events.disable();try{ScratchBlocks.serialization.workspaces.load(programToScratchStateV15(program,control),workspace);workspace.setTheme(ARDUINO_SCRATCH_THEME);setCategory(category);if(!program.scratch)arrangeInitialHats();markActivity(ScratchBlocks.serialization.workspaces.save(workspace));}finally{ScratchBlocks.Events.enable();loading=false;}resize();cancelAnimationFrame(fitFrame);fitFrame=requestAnimationFrame(()=>{fitFrame=0;if(!disposed)fit(program.scratch?'center':'start');});}
  function resize(){cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;if(disposed||!host.isConnected||host.clientWidth<2||host.clientHeight<2)return;updatePaletteSize();ScratchBlocks.svgResize(workspace);configureArduinoPaletteScroll(workspace);});}
  function arrangeInitialHats(){
    const flyout=workspace.getFlyout(),available=host.clientWidth-(paletteVisible&&flyout?.isVisible()?flyout.getWidth():0);
    const horizontal=available>=570;
    const hats=workspace.getTopBlocks(false).filter(block=>ROBOT_LIFECYCLE_TYPES_V16.includes(block.type)).sort((a,b)=>(a.type==='asa_setup'||a.type==='robot_start'?-1:1)-(b.type==='asa_setup'||b.type==='robot_start'?-1:1));
    let x=24,y=24;for(const block of hats){const p=block.getRelativeToSurfaceXY(),size=block.getHeightWidth();block.moveBy(x-p.x,y-p.y);if(horizontal)x+=size.width+44;else y+=size.height+36;}
  }
  function fit(align='center'){
    if(disposed||host.clientWidth<2||host.clientHeight<2)return;
    // Scratch's continuous metrics treat a flat ASA palette as an overlay.
    // New programs start at the upper-left of the usable viewport. Explicit
    // Fit still frames an existing program; block positions remain freely editable.
    if(host.clientWidth<440){paletteVisible=false;workspace.getFlyout()?.setVisible(false);}
    const bounds=workspace.getBlocksBoundingBox(),flyout=workspace.getFlyout(),paletteWidth=paletteVisible&&flyout?.isVisible()?flyout.getWidth():0;
    const width=host.clientWidth,height=host.clientHeight;
    const blockWidth=Math.max(1,bounds.right-bounds.left),blockHeight=Math.max(1,bounds.bottom-bounds.top);
    const scale=Math.max(.68,Math.min(.82,(width-paletteWidth-36)/blockWidth,(height-62)/blockHeight));
    workspace.setScale(scale);ScratchBlocks.svgResize(workspace);
    const actualPalette=paletteVisible&&flyout?.isVisible()?flyout.getWidth():0;
    const freeWidth=width-actualPalette;
    const left=align==='start'?actualPalette+24-bounds.left*workspace.scale:blockWidth*workspace.scale>freeWidth-36?actualPalette+18-bounds.left*workspace.scale:actualPalette+freeWidth/2-(bounds.left+bounds.right)*workspace.scale/2;
    const top=align==='start'?24-bounds.top*workspace.scale:blockHeight*workspace.scale>height-62?24-bounds.top*workspace.scale:height/2-(bounds.top+bounds.bottom)*workspace.scale/2;
    workspace.scroll(left,top);
  }
  function togglePalette(){paletteVisible=!paletteVisible;workspace.getFlyout()?.setVisible(paletteVisible);options.onPaletteState?.({visible:paletteVisible,width:paletteWidth,scale:paletteScale});resize();return paletteVisible;}
  function openCategory(next){const changed=category!==next;paletteVisible=true;if(changed)setCategory(next);else workspace.getFlyout()?.setVisible(true);options.onPaletteState?.({visible:true,width:paletteWidth,scale:paletteScale});resize();}
  function resetZoom(event){if(event.target instanceof Element&&event.target.closest('.blocklyZoomReset')){event.preventDefault();event.stopPropagation();fit();}}
  host.addEventListener('pointerdown',resetZoom,true);
  host.addEventListener('pointerdown',gesture,true);host.addEventListener('keydown',gesture,true);
  paletteInsertion=installScratchPaletteInsertionV24(ScratchBlocks,workspace,{host,onError:options.onError,afterInsert:block=>{
    if(host.clientWidth<600){paletteVisible=false;workspace.getFlyout()?.setVisible(false);updatePaletteSize();}
    resize();cancelAnimationFrame(insertFrame);insertFrame=requestAnimationFrame(()=>{insertFrame=0;if(!disposed&&workspace.getBlockById(block.id))workspace.centerOnBlock(block.id,true);});
  }});
  fragmentDuplication=installScratchDuplicationV26(ScratchBlocks,workspace,{host,onError:options.onError,beforeStart(){commitScratchFieldEditorsV17(ScratchBlocks,workspace);cancelAnimationFrame(changeFrame);flush();},afterPlace(){cancelAnimationFrame(changeFrame);changeFrame=requestAnimationFrame(flush);}});
  const observer=new ResizeObserver(resize);observer.observe(host);setCategory(category);if(options.program)load(options.program);resize();
  return {
    workspace,load,setRobot,setCategory:openCategory,setControl(next){const mode=next==='arduino'?'arduino':'simple';if(control!==mode){fragmentDuplication.cancel('Неразмещённая копия отменена при смене управления.');control=mode;workspace.asaControlV19=control;if(flyout)flyout.getWorkspace().asaControlV19=control;host.classList.toggle('ps-simple-workspace',control==='simple');setCategory(category);}},resize,togglePalette,
    setLayout(next){layout=next;updatePaletteSize();resize();},
    save(){fragmentDuplication.cancel('Неразмещённая копия отменена перед сохранением.');commitScratchFieldEditorsV17(ScratchBlocks,workspace);cancelAnimationFrame(changeFrame);changeFrame=0;return scratchStateToProgramV15(ScratchBlocks.serialization.workspaces.save(workspace));},
    zoom(direction){workspace.zoomCenter(direction);resize();},
    fit,
    highlight(id){if(lastHighlight===id)return;workspace.highlightBlock(id&&workspace.getBlockById(id)?id:null);lastHighlight=id;},
    undo(redo=false){if(!fragmentDuplication.cancel())workspace.undo(redo);},
    dispose(){disposed=true;fragmentDuplication?.dispose();cancelAnimationFrame(changeFrame);cancelAnimationFrame(resizeFrame);cancelAnimationFrame(fitFrame);cancelAnimationFrame(insertFrame);paletteInsertion?.dispose();host.removeEventListener('pointerdown',resetZoom,true);host.removeEventListener('pointerdown',gesture,true);host.removeEventListener('keydown',gesture,true);audio?.pause();audio=null;releaseClipboardPolicy();observer.disconnect();mediaObserver.disconnect();workspace.removeChangeListener(onChange);disposeScratchWorkspaceV29(ScratchBlocks,workspace);}
  };
}
