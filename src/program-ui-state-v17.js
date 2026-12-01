/** Presentation preferences and editable source are separate from the executable
 * block graph. The future ASA Lab host can replace the text runner without
 * changing the document or silently executing stale blocks. */
export const PROGRAM_CODE_FONTS_V24=Object.freeze([
  {id:'system',label:'Системный моноширинный',family:'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace'},
  {id:'consolas',label:'Consolas',family:'Consolas, "Liberation Mono", "Courier New", monospace'},
  {id:'menlo',label:'Menlo',family:'Menlo, Monaco, Consolas, "Liberation Mono", monospace'},
  {id:'courier',label:'Courier New',family:'"Courier New", Courier, "Liberation Mono", monospace'},
]);
export const PROGRAM_LAYOUT_DEFAULTS_V17=Object.freeze({categoryWidth:64,paletteWidth:260,paletteScale:1,referenceWidth:250,sound:false,learning:false,learningLanguage:'python',codeFontSize:14,codeFont:'system',referenceExpanded:Object.freeze([])});
const finite=(value,fallback)=>Number.isFinite(Number(value))?Number(value):fallback;
const bounded=(value,min,max,fallback)=>Math.min(max,Math.max(min,finite(value,fallback)));
export function normalizeProgramUiV17(raw={}){
  const layout=raw.editorLayout||{},editorLayout={categoryWidth:Math.round(bounded(layout.categoryWidth,38,96,64)),paletteWidth:Math.round(bounded(layout.paletteWidth,160,520,260)),paletteScale:bounded(layout.paletteScale,.7,1.4,1),referenceWidth:Math.round(bounded(layout.referenceWidth,170,420,250)),sound:layout.sound===true,learning:layout.learning===true,learningLanguage:layout.learningLanguage==='cpp'?'cpp':'python',codeFontSize:Math.round(bounded(layout.codeFontSize,12,22,14)),codeFont:PROGRAM_CODE_FONTS_V24.some(font=>font.id===layout.codeFont)?layout.codeFont:'system',referenceExpanded:[...new Set(Array.isArray(layout.referenceExpanded)?layout.referenceExpanded.filter(category=>typeof category==='string'&&/^[a-z][a-z-]{0,30}$/.test(category)).slice(0,24):[])]};
  const codeDrafts={};let total=0;
  for(const [key,draft]of Object.entries(raw.codeDrafts||{})){
    if(!/^(mobile|arm-articulated|arm-articulated-long|arm-parallel):(simple|arduino):(cpp|python)$/.test(key)||!draft||typeof draft.text!=='string')continue;
    if(draft.text.length>1_000_000||(total+=draft.text.length)>6_000_000)throw Error('Текст программы превышает допустимый размер');
    codeDrafts[key]={text:draft.text,generatedFrom:typeof draft.generatedFrom==='string'?draft.generatedFrom.slice(0,64):''};
  }
  return {editorLayout,codeDrafts,textStartMode:raw.textStartMode==='blank'?'blank':'legacy-generated'};
}
export function programCodeKeyV17(program,robot={},language=program.mode){const family=robot.manipulator?robot.manipulator.kind==='articulated'&&robot.manipulator.profile==='long-reach'?'arm-articulated-long':'arm-'+robot.manipulator.kind:'mobile';return `${family}:${program.control==='arduino'?'arduino':'simple'}:${language==='python'?'python':'cpp'}`;}
// A change detector, not a security signature. This avoids storing a second
// multi-kilobyte generated program in every text draft.
export function programSourceFingerprintV17(source){let a=2166136261,b=0x9e3779b9;for(let i=0;i<source.length;i++){const c=source.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b+c,2246822519);}return `${(a>>>0).toString(16)}-${(b>>>0).toString(16)}-${source.length}`;}
export function programLayoutV17(layout={},availableWidth=900){
  const clean=normalizeProgramUiV17({editorLayout:layout}).editorLayout,width=Math.max(240,finite(availableWidth,900));
  const categoryWidth=Math.min(clean.categoryWidth,width<440?56:96),hostWidth=width-categoryWidth-6;
  const paletteWidth=Math.round(Math.min(clean.paletteWidth,Math.max(160,hostWidth-(width<540?92:240))));
  const paletteScale=Math.max(.42,Math.min(1.18,Math.max(.45,Math.min(.75,.675*paletteWidth/330))*1.25*clean.paletteScale));
  return {...clean,categoryWidth,paletteWidth,paletteScale,referenceWidth:Math.min(clean.referenceWidth,Math.max(170,width-150)),mobile:width<540};
}
export function sourceExecutionNoticeV17(program){return program?.mode==='cpp'||program?.mode==='python'?'Текстовый код выполняется на поле в учебном интерпретаторе. Поддерживаются команды робота, переменные, условия и циклы; неподдерживаемые конструкции останавливают запуск с ошибкой. C++ не эмулирует процессор Arduino, Python не является полным CPython.':null;}
