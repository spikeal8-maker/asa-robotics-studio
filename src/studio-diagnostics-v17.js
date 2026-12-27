/** Local diagnostic events. This module never reads project content, storage,
 * full URLs or error stacks, and never sends data or writes on a frame timer. */
const EVENTS=new Set(['app.ready','simulation.start','simulation.pause','simulation.stop','simulation.reset','simulation.error','program.compile_error','program.runtime_error','storage.failure','window.error','window.rejection']);
const ERROR_PHASES={'simulation.error':'runtime','program.compile_error':'compile','program.runtime_error':'runtime','storage.failure':'storage','window.error':'uncaught','window.rejection':'rejection'};
const ERROR_NAMES=new Set(['Error','SyntaxError','TypeError','RangeError','ReferenceError','URIError','EvalError','SecurityError','QuotaExceededError','AbortError','NotAllowedError','NetworkError']);
const pick=(value,allowed,fallback)=>allowed.includes(value)?value:fallback;
const safeGet=(object,key)=>{try{return object?.[key];}catch{return undefined;}};
const text=(value,max=2048)=>typeof value==='string'?value.slice(0,max):'';
const finite=(value,min,max,fallback=null)=>typeof value==='number'&&Number.isFinite(value)?Math.max(min,Math.min(max,value)):fallback;

/** Error text is inspected transiently for a closed category; it is never
 * returned, retained, interpolated into a code, or attached as a stack. */
export function classifyDiagnosticErrorV17(error,phase='runtime'){
  const category=pick(phase,['compile','runtime','storage','uncaught','rejection'],'runtime');
  const candidate=text(safeGet(error,'name'),40),name=ERROR_NAMES.has(candidate)?candidate:'UnknownError';
  const message=typeof error==='string'?text(error):text(safeGet(error,'message'));
  let code=category==='compile'?'invalid_program':category==='storage'?'storage_unavailable':category==='uncaught'?'uncaught_error':category==='rejection'?'unhandled_rejection':'runtime_failure';
  if(category==='storage'){
    if(name==='QuotaExceededError'||/quota|квот|мест[ао].*(?:хран|памят)/i.test(message))code='storage_quota';
    else if(name==='SecurityError'||name==='NotAllowedError')code='storage_denied';
  }else if(/(?:делени[^\n]{0,30}(?:нул|нол)|division[^\n]{0,30}zero)/i.test(message))code='division_by_zero';
  else if(/(?:budget|limit|too many|превыш|лимит|бесконеч)/i.test(message))code='execution_limit';
  else if(/(?:не\s*поддерж|unsupported|unknown function|неизвестн[^\n]{0,20}(?:команд|функц|операц))/i.test(message))code='unsupported_operation';
  else if(category==='runtime'&&/(?:датчик|манипулятор|вывод|pin\b|sensor|servo|схем)/i.test(message))code='hardware_capability';
  else if(name==='SyntaxError')code='invalid_syntax';
  else if(name==='TypeError')code='type_error';
  else if(name==='ReferenceError')code='reference_error';
  else if(name==='RangeError')code='range_error';
  return {category,code,name};
}

export function diagnosticEnvironmentV17(environment={}){
  const ua=text(safeGet(safeGet(environment,'navigator'),'userAgent'),512);
  const browserFamily=/Firefox\//i.test(ua)?'firefox':/(?:Chrome|Chromium|CriOS|Edg)\//i.test(ua)?'chromium':/Safari\//i.test(ua)?'webkit':'other';
  const width=finite(safeGet(environment,'innerWidth'),0,100000),ratio=finite(safeGet(environment,'devicePixelRatio'),.1,100);
  return {browserFamily,viewport:width===null?'unknown':width<540?'narrow':width<1000?'medium':'wide',pixelRatio:ratio===null?'unknown':ratio<1.5?'1x':ratio<2.5?'2x':'3x+',secureContext:safeGet(environment,'isSecureContext')===true,webAssembly:typeof safeGet(environment,'WebAssembly')==='object'};
}

export function createStudioDiagnosticsV17({getState=()=>null,document=null,environment={},now=()=>globalThis.performance?.now?.()??0,capacity=128,version}={}){
  const readClock=fallback=>{try{return finite(now(),0,Number.MAX_SAFE_INTEGER,fallback);}catch{return fallback;}};
  const limit=Math.round(finite(capacity,1,256,128)),events=new Array(limit),started=readClock(0);
  let payloadSha256=null;
  try{const candidate=document?.getElementById?.('asa-payload-v15')?.getAttribute?.('data-sha256');if(typeof candidate==='string'&&/^[a-f\d]{64}$/i.test(candidate))payloadSha256=candidate.toLowerCase();}catch{}
  if (version === undefined) {
    try { version = document?.querySelector?.('meta[name="application-version"]')?.content; } catch {}
  }
  const build={version:typeof version==='string'&&/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version)?version:'unknown',payloadSha256};
  const context=diagnosticEnvironmentV17(environment);
  let count=0,total=0,lastElapsed=0,disposed=false,release=null;
  function record(event,details={}){
    if(disposed||!EVENTS.has(event))return false;
    let state;try{state=getState();}catch{state=null;}
    const current=readClock(started),elapsed=Math.max(lastElapsed,Math.round(finite(current-started,0,Number.MAX_SAFE_INTEGER,0)));lastElapsed=elapsed;
    const program=safeGet(state,'program'),arm=safeGet(safeGet(state,'robot'),'manipulator'),sim=finite(safeGet(safeGet(state,'sim'),'time'),0,1e9),item={sequence:Math.min(total+1,Number.MAX_SAFE_INTEGER),elapsedMs:elapsed,simulationTime:sim===null?null:Math.round(sim*1e6)/1e6,event,
      mode:pick(safeGet(program,'mode'),['blocks','cpp','python'],'unknown'),control:pick(safeGet(program,'control'),['simple','arduino'],'unknown'),family:arm?pick(safeGet(arm,'kind'),['articulated','parallel'],'unknown'):'mobile'};
    if(event==='simulation.start')item.resumed=safeGet(details,'resumed')===true;
    const phase=ERROR_PHASES[event];if(phase)Object.assign(item,classifyDiagnosticErrorV17(safeGet(details,'error'),phase));
    if(event==='storage.failure')item.operation=pick(safeGet(details,'operation'),['project_save','project_restore'],'unknown');
    events[total%limit]=item;total++;count=Math.min(count+1,limit);return true;
  }
  function snapshot(){
    const ordered=[];for(let i=0;i<count;i++)ordered.push({...events[(total-count+i)%limit]});
    return {format:'ASA-Robotics-Studio-Diagnostics',schemaVersion:1,build:{...build},environment:{...context},capacity:limit,dropped:Math.max(0,total-count),events:ordered};
  }
  function attach(target){
    release?.();if(disposed||!target?.addEventListener)return ()=>{};
    const error=event=>record('window.error',{error:safeGet(event,'error')}),rejection=event=>record('window.rejection',{error:safeGet(event,'reason')});
    target.addEventListener('error',error);target.addEventListener('unhandledrejection',rejection);
    let attached=true;const detach=()=>{if(!attached)return;attached=false;target.removeEventListener('error',error);target.removeEventListener('unhandledrejection',rejection);if(release===detach)release=null;};release=detach;return detach;
  }
  return {record,snapshot,serialize:()=>JSON.stringify(snapshot(),null,2)+'\n',attach,dispose(){release?.();disposed=true;}};
}
