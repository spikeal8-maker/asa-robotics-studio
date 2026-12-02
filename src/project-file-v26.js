/** Portable backup of the author's complete project. No execution/runtime state. */
export const PROJECT_FILE_LIMIT_V26=20_000_000;
export const PROJECT_FILE_FORMAT_V26='ASA-Robotics-Studio-Project';
const tabs=new Set(['field','robot','electronics','program']);
const forbidden=new Set(['__proto__','prototype','constructor']);
const bytes=text=>new TextEncoder().encode(text).byteLength;
const plainObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);

function inspectJson(value){
  const pending=[{value,depth:0}],ancestors=new WeakSet();let count=0;
  while(pending.length){
    const item=pending.pop(),v=item.value;
    if(item.exit){ancestors.delete(v);continue;}
    if(++count>500_000||item.depth>1200)throw Error('Файл проекта слишком сложный');
    if(v===null||typeof v==='string'||typeof v==='boolean')continue;
    if(typeof v==='number'){if(!Number.isFinite(v))throw Error('В проекте есть некорректное число');continue;}
    if(typeof v!=='object')throw Error('Проект содержит неподдерживаемые данные');
    if(ancestors.has(v))throw Error('В проекте есть циклическая ссылка');ancestors.add(v);pending.push({value:v,exit:true});
    for(const [key,child] of Object.entries(v)){
      if(forbidden.has(key))throw Error('В проекте есть недопустимое имя свойства');
      if(child===undefined)continue; // JSON documents have no undefined values.
      pending.push({value:child,depth:item.depth+1});
    }
  }
}

/** Fail before application if an older normalizer would silently drop work. */
function assertPreserved(before,after,path){
  if(before===null||typeof before!=='object'){
    if(before!==after)throw Error('Этот файл нельзя открыть без изменения данных: '+path);
    return;
  }
  if(Array.isArray(before)){
    // Re-normalizing an already unit quaternion can change one last bit. Keep
    // the exact authored values after accepting only machine-scale equivalence.
    if(/^objects\[\d+\]\.quaternion$/.test(path)&&before.length===4&&Array.isArray(after)&&after.length===4&&Math.abs(Math.hypot(...before)-1)<1e-12&&before.every((value,index)=>typeof value==='number'&&Number.isFinite(after[index])&&Math.abs(value-after[index])<=Number.EPSILON*8))return;
    if(!Array.isArray(after)||before.length!==after.length)throw Error('Этот файл нельзя открыть без потери данных: '+path);
    before.forEach((value,index)=>assertPreserved(value,after[index],path+'['+index+']'));return;
  }
  if(!plainObject(after))throw Error('Некорректная структура проекта: '+path);
  for(const [key,value] of Object.entries(before))assertPreserved(value,after[key],path+'.'+key);
}

function requireFields(value,keys,path){
  if(!plainObject(value)||keys.some(key=>!Object.hasOwn(value,key)))throw Error('Неполный раздел проекта: '+path);
}
function validateProgramShape(program,path){
  requireFields(program,['mode','control','workspace','workspaces','codeDrafts','editorLayout','textStartMode','speed','threshold','turn','avoid','pattern','cppCustom'],path);
  for(const key of ['workspaces','codeDrafts','editorLayout'])if(!plainObject(program[key]))throw Error('Неверный раздел программы: '+path+'.'+key);
  // null is a supported legacy pattern-backed source, not a missing graph.
  const workspaces=[program.workspace,...Object.values(program.workspaces)].filter(workspace=>workspace!==null);
  for(const workspace of workspaces){
    if(!plainObject(workspace)||(workspace.version!==1&&workspace.version!==2))throw Error('Неверный граф блоков: '+path);
    if(workspace.version===1&&(!Array.isArray(workspace.setup)||!Array.isArray(workspace.loop)))throw Error('Неполный граф блоков: '+path);
    if(workspace.version===2&&!plainObject(workspace.scratch))throw Error('Неполный граф Scratch: '+path);
  }
}
function validateComplete(project,validateProject){
  if(!plainObject(project)||project.format!=='ASA-Robotics-Studio'||project.version!==19)throw Error('Версия полного проекта не поддерживается');
  for(const key of ['robot','field','circuit','program','robotProgramBank','view','layout'])if(!plainObject(project[key]))throw Error('В проекте отсутствует раздел: '+key);
  if(typeof project.name!=='string'||!tabs.has(project.tab)||!Array.isArray(project.objects)||!Array.isArray(project.lines))throw Error('Неверная структура полного проекта');
  if(project.objects.length>100||project.lines.length>120)throw Error('В проекте превышен предел предметов или разметки');
  requireFields(project.field,['width','depth','shape','start'],'field');requireFields(project.field.start,['x','z','yaw'],'field.start');
  requireFields(project.robot,['parts','placements','customParts','builderMode','inputs','driveModel','manipulator'],'robot');
  requireFields(project.circuit,['powered','motorLeft','motorRight','sensorConnected','lineSensorConnected'],'circuit');
  requireFields(project.view,['grid','checkpoints','checkpointNumbers','rays','lineSensors','trail','sound','finishEffects'],'view');
  requireFields(project.layout,['previews','previewExplicit','previewCameras','observerWidth','inspectorWidth','programObserverWidth','ratio','observerHidden','inspectorHidden'],'layout');
  requireFields(project.layout.previews,[...tabs],'layout.previews');
  for(const key of ['previewExplicit','previewCameras'])if(!plainObject(project.layout[key]))throw Error('Неверный раздел проекта: layout.'+key);
  for(const [tab,explicit] of Object.entries(project.layout.previewExplicit))if(!tabs.has(tab)||!Array.isArray(explicit)||explicit.length>2||explicit.some(value=>typeof value!=='boolean'))throw Error('Неверные настройки выбранных окон');
  validateProgramShape(project.program,'program');
  for(const [family,program] of Object.entries(project.robotProgramBank))validateProgramShape(program,'robotProgramBank.'+family);
  for(const [tab,kinds] of Object.entries(project.layout.previews)){
    if(!tabs.has(tab)||!Array.isArray(kinds)||kinds.length!==2||kinds.some(kind=>!tabs.has(kind)&&kind!=='drawing'))throw Error('Неверное расположение окон проекта');
  }
  const result=validateProject(structuredClone(project),{preserveAuthored:true});
  // These are presentation preferences, intentionally reset by legacy import.
  result.tab=project.tab;
  if(Number.isFinite(project.robot.explode)&&project.robot.explode>=0&&project.robot.explode<=1)result.robot.explode=project.robot.explode;
  // Full backups must not apply the one-time default-layout migration.
  result.layout.previews=structuredClone(project.layout.previews);
  for(const key of ['name','tab','robot','field','objects','lines','circuit','program','robotProgramBank','view','layout'])assertPreserved(project[key],result[key],key);
  // Keep the author's exact optional fields and native graphs. The validator
  // above proves it would preserve them; added legacy defaults are unnecessary.
  for(const key of ['field','objects','lines','circuit','program','robotProgramBank','view','layout'])result[key]=structuredClone(project[key]);
  return result;
}

export function serializeProjectFileV26(project,{validateProject}={}){
  inspectJson(project);
  const document=JSON.parse(JSON.stringify(project));
  if(typeof validateProject!=='function')throw Error('Проверка проекта недоступна');
  validateComplete(document,validateProject);
  const text=JSON.stringify({format:PROJECT_FILE_FORMAT_V26,version:1,project:document},null,2);
  if(bytes(text)>PROJECT_FILE_LIMIT_V26)throw Error('Полный файл проекта больше 20 МБ. Данные остаются открытыми');
  return text;
}

export function parseProjectFileV26(text,{validateProject}={}){
  if(typeof text!=='string'||bytes(text)>PROJECT_FILE_LIMIT_V26)throw Error('Файл проекта больше 20 МБ');
  let document;try{document=JSON.parse(text);}catch{throw Error('Не удалось прочитать JSON проекта');}
  inspectJson(document);
  if(typeof validateProject!=='function')throw Error('Проверка проекта недоступна');
  if(document?.format===PROJECT_FILE_FORMAT_V26){
    if(document.version!==1)throw Error('Эта версия файла проекта пока не поддерживается');
    return {project:validateComplete(document.project,validateProject),complete:true};
  }
  if(document?.format!=='ASA-Robotics-Studio')throw Error('Выберите файл проекта ASA Robotics Studio');
  if(Array.isArray(document.lines)&&document.lines.length>120)throw Error('В файле слишком много элементов разметки; они не будут обрезаны');
  return {project:validateProject(document),complete:false};
}

export function projectFilenameV26(name){
  const title=String(name||'ASA-Robot-Project').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-').trim().slice(0,70)||'ASA-Robot-Project';
  return title+'.asa-project.json';
}
