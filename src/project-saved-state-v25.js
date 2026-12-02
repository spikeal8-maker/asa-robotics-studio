import {robotProgramFamilyV21} from './manipulator-fields-v21.js';
import {normalizeProgramV14,templateProgramV19} from './program-runtime-v14.js';

const clone=value=>structuredClone(value);
const emptyWorkspace=()=>({version:1,setup:[],loop:[]});
export function stableProjectValueV25(value){
 if(value===undefined)return 'undefined';
 if(value===null||typeof value!=='object')return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(stableProjectValueV25).join(',')+']';
 return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+stableProjectValueV25(value[key])).join(',')+'}';
}
export function programSourceSelectionV25(project,selection={}){
 const family=selection.family||robotProgramFamilyV21(project.robot),program=family===robotProgramFamilyV21(project.robot)?project.program:project.robotProgramBank?.[family];
 return {family,control:selection.control||program?.control||'simple',mode:selection.mode||program?.mode||'blocks'};
}
function programForFamily(project,family){return family===robotProgramFamilyV21(project.robot)?project.program:project.robotProgramBank?.[family];}
export function projectSourceValueV25(project,source){
 const program=programForFamily(project,source.family)||{},control=source.control==='arduino'?'arduino':'simple';
 if(source.mode==='blocks'){
  const active=(program.control||'simple')===control,workspace=active?program.workspace:program.workspaces?.[control];
  if(workspace)return clone(workspace);
  if(!program.pattern)return emptyWorkspace();
  // Historical projects may store a template and settings instead of a graph.
  // The editor executes this fallback; stable IDs make comparison repeatable.
  const fallback=templateProgramV19(source.family==='mobile'?program.pattern:'empty',control,program);let sequence=0;
  const identify=value=>{if(value&&typeof value==='object'){if('id' in value)value.id='saved-legacy-'+control+'-'+(++sequence);for(const item of Object.values(value))identify(item);}};identify(fallback);return fallback;
 }
 return clone(program.codeDrafts?.[source.family+':'+control+':'+source.mode]??null);
}
export function restoreProgramSourceV25(program,saved,source){
 const next=clone(program),value=projectSourceValueV25(saved,source);
 if(source.mode==='blocks'){
  next.workspaces={...next.workspaces,[source.control]:value};
  if(next.control===source.control)next.workspace=clone(value);
 }else{
  next.codeDrafts={...next.codeDrafts};const key=source.family+':'+source.control+':'+source.mode;
  if(value===null)delete next.codeDrafts[key];else next.codeDrafts[key]=value;
 }
 return next;
}
export function changedProjectSlicesV25(current,saved,scope={all:true}){
 const changes=[],different=(a,b)=>stableProjectValueV25(a)!==stableProjectValueV25(b);
 if(scope.all){const {tab:currentTab,...currentDocument}=current,{tab:savedTab,...savedDocument}=saved;return different(currentDocument,savedDocument)?['Весь проект']:[];}
 if(scope.field&&different([current.field,current.lines,current.objects],[saved.field,saved.lines,saved.objects]))changes.push('Поле, предметы, разметка и старт');
 if(scope.robot&&different(current.robot,saved.robot))changes.push('Сборка робота и положения выключателей');
 if(scope.circuit&&different(current.circuit,saved.circuit))changes.push('Соединения схемы');
 const names={blocks:'Блоки',python:'Python',cpp:'C++'};
 for(const source of scope.sources||[]){
  let working=projectSourceValueV25(current,source),baseline=projectSourceValueV25(saved,source);
  const savedProgram=programForFamily(saved,source.family)||{},savedWorkspace=(savedProgram.control||'simple')===source.control?savedProgram.workspace:savedProgram.workspaces?.[source.control];
  if(source.mode==='blocks'&&!savedWorkspace){
   // An implicit historical template has no stored node identities. Switching
   // control materializes fresh IDs without editing its commands or layout.
   const comparable=workspace=>{const graph=normalizeProgramV14({control:source.control,workspace}).workspace;const strip=value=>{if(value&&typeof value==='object'){delete value.id;for(const item of Object.values(value))strip(item);}};strip(graph);return graph;};
   working=comparable(working);baseline=comparable(baseline);
  }
  if(different(working,baseline))changes.push((names[source.mode]||source.mode)+' · '+(source.control==='arduino'?'Arduino':'простое управление')+' · '+source.family);
 }
 return [...new Set(changes)];
}
/** The baseline advances only after the host confirms durable storage. A flush
 * accepts an editor buffer into memory; it never advances this baseline. */
export function createSavedProjectGuardV25({snapshot,flush=()=>true,save,choose,onError=()=>{},context=()=>''}){
 let saved=clone(snapshot()),busy=false,otherDirty=false;
 const otherValues=project=>{const {tab,program,...values}=project;return values;};
 const programValue=(value,present=true)=>stableProjectValueV25({present,value});
 let savedProgram=programValue(saved.program,Object.hasOwn(saved,'program')),savedOthers=stableProjectValueV25(otherValues(saved));
 function cacheSaved(){savedProgram=programValue(saved.program,Object.hasOwn(saved,'program'));savedOthers=stableProjectValueV25(otherValues(saved));otherDirty=null;}
 function compareAll(current){
  otherDirty=stableProjectValueV25(otherValues(current))!==savedOthers;
  return otherDirty||programValue(current.program,Object.hasOwn(current,'program'))!==savedProgram?['Весь проект']:[];
 }
 return {
  saved:()=>clone(saved),
  markSaved(project=snapshot()){saved=clone(project);cacheSaved();},
  changed(scope={all:true}){const current=snapshot();return scope.all?compareAll(current):changedProjectSlicesV25(current,saved,scope);},
  // Only the host's accepted program-only patch can use this observation.
  // Other authored edits must use changed({all:true}); async boundaries and
  // field metadata/runtime changes explicitly invalidate the cached remainder.
  changedProgram(program){return otherDirty===null?compareAll(snapshot()):otherDirty||programValue(program)!==savedProgram?['Весь проект']:[];},
  invalidateComparison(){otherDirty=null;},
  async run(scope,apply){
   if(busy)return false;
   busy=true;
   try{
    if(flush()===false)return false;
    const before=clone(snapshot()),key=context(),changes=changedProjectSlicesV25(before,saved,scope);
    let choice='unchanged';
    if(changes.length){
     choice=await choose({changes,scope});
     if(!['save','discard'].includes(choice))return false;
     // A modal normally makes the application inert. Also reject an obsolete
     // decision if the host changed the source or replaced the project meanwhile.
     if(context()!==key||stableProjectValueV25(snapshot())!==stableProjectValueV25(before)){onError(Error('Проект изменился во время выбора. Повторите действие для текущего проекта.'));return false;}
     if(choice==='save'){
      const persisted=clone(before);if(await save(clone(persisted))!==true)return false;saved=persisted;cacheSaved();
      if(context()!==key||stableProjectValueV25(snapshot())!==stableProjectValueV25(before)){onError(Error('Во время сохранения появились новые изменения. Они остаются открытыми; переход отменён.'));return false;}
     }
    }
    if(context()!==key)return false;
    return (await apply({choice,saved:clone(saved)}))!==false;
   }catch(error){onError(error);return false;}finally{busy=false;otherDirty=null;}
  },
 };
}
