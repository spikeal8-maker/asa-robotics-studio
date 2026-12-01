import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {JSDOM} from 'jsdom';
import {createProgramV14} from '../src/program-editor-v14.js';
import {programCommandReferenceV17} from '../src/program-code-reference-v17.js';
import {tokenizePythonSourceV18,programKeyboardEditV18,applyProgramTextEditV18,programSnippetEditV18,programCompletionsV18,programCompletionEditV18,programDropTargetV18} from '../src/program-text-editor-v18.js';
import {compileSourceProgramV17} from '../src/program-source-compiler-v17.js';
import {normalizeProgramV14,templateProgramV17} from '../src/program-runtime-v14.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {stepSourceProgramV17} from '../src/program-source-runtime-v17.js';

const checks=[],failures=[],metrics={};
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push(name);}catch(error){failures.push({name,error:error.message});throw error;}});
function robot(kind='mobile'){return {parts:{sensor:'sensor-hcsr04',lineSensor:'lineSensor-tcrt5000'},lineSensorCount:2,servoAngle:0,...(kind==='mobile'?{}:{manipulator:{kind,angles:[0,35,20,0],targets:[0,35,20,0],tool:'gripper'}})};}
function state(language='python',control='simple',kind='mobile',text){const s={robot:robot(kind),program:normalizeProgramV14({mode:language,control,workspace:templateProgramV17('straight',control)}),sim:{running:false,time:0,distance:1,lineAnalog:[256,716],lineReflectance:[.25,.7],lineSignals:[0,1],motorTelemetry:{left:{angleDeg:180,revolutions:.5,powerW:1.2},right:{angleDeg:-90,revolutions:-.25,powerW:.8}}},circuit:{}};if(text!==undefined)s.program.codeDrafts[programCodeKeyV17(s.program,s.robot)]={text,generatedFrom:''};return s;}
function harness(language='python',control='simple',kind='mobile',width=800){
  const dom=new JSDOM('<div id="editor"></div>'),container=dom.window.document.querySelector('#editor'),s=state(language,control,kind);
  Object.defineProperty(container,'clientWidth',{value:width});
  const editor=createProgramV14(container,{state:s,onChange:patch=>{s.program=normalizeProgramV14({...s.program,...patch.program});}}),area=container.querySelector('.ps-code');
  return {dom,container,s,editor,area,input(text,at=text.length){area.value=text;area.setSelectionRange(at,at);area.dispatchEvent(new dom.window.Event('input',{bubbles:true}));},key(key,extra={}){const e=new dom.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...extra});area.dispatchEvent(e);return e;},click(selector){container.querySelector(selector).click();},dispose(){editor.dispose();dom.window.close();}};
}
function changed(source,change){return source.slice(0,change.from)+change.text+source.slice(change.to);}
function run(s,seconds=.1){s.sim.running=true;let result;for(let i=0;i<Math.ceil(seconds*120);i++){s.sim.time+=1/120;result=stepSourceProgramV17(s,1/120);if(result.error||result.done)break;}return result;}
function exampleProgram(e,language){
  if(e.placement==='program'){
    // Helper declarations have a real call site, so the reference matrix also
    // verifies their body and early return rather than only parsing them.
    const helper=language==='cpp'?/^void (pauseFor|pauseIfPositive)\(/.exec(e.example):/^def (pause_for|pause_if_positive)\(/.exec(e.example);
    if(helper)return e.example+(language==='cpp'?'\nvoid setup(){'+helper[1]+'(0);'+helper[1]+'(0.02);}\nvoid loop(){}':'\ndef setup():\n    '+helper[1]+'(0)\n    '+helper[1]+'(0.02)\ndef loop():\n    pass');
    return e.example;
  }
  return language==='cpp'?'void setup(){\n'+e.example+'\n}\nvoid loop(){}':'def setup():\n'+e.example.split('\n').map(line=>'    '+line).join('\n')+'\ndef loop():\n    pass';
}

check('Python tokens preserve Unicode, escaped strings, multiline strings and comment boundaries',()=>{
  const source='def setup():\n    text = "цвет # не комментарий \\""\n    # комментарий\n    value = 3.25e-2\n    note = """строка\nещё строка"""\n    print(value)\n';
  const lines=tokenizePythonSourceV18(source);assert.equal(lines.map(line=>line.map(t=>t.text).join('')).join('\n'),source);
  const tokens=lines.flat();assert.ok(tokens.some(t=>t.kind==='keyword'&&t.text==='def'));assert.ok(tokens.some(t=>t.kind==='number'&&t.text==='3.25e-2'));assert.ok(tokens.some(t=>t.kind==='comment'&&t.text==='# комментарий'));assert.ok(tokens.some(t=>t.kind==='string'&&t.text.includes('# не комментарий')));
});
check('both actual source editors render escaped colored tokens and line numbers',()=>{
  for(const language of ['python','cpp']){const h=harness(language);try{const source=language==='python'?'def setup():\n    print("<script>bad</script>")\n':'void setup(){\n  Serial.println("<script>bad</script>");\n}';h.input(source);const highlight=h.container.querySelector('.ps-code-highlight');assert.equal(highlight.textContent,source+'\n');assert.ok(highlight.querySelectorAll('span').length>4);assert.equal(highlight.querySelector('script'),null);assert.equal(h.container.querySelector('.ps-code-lines').textContent,source.split('\n').map((_,i)=>i+1).join('\n')+'\n');}finally{h.dispose();}}
});
check('Enter creates Python block indentation and ignores punctuation in strings and comments',()=>{
  const h=harness();try{h.input('def setup():');h.key('Escape');h.key('Enter');assert.equal(h.area.value,'def setup():\n    ');h.input('def setup():\n    if True: # условие');h.key('Enter');assert.equal(h.area.value,'def setup():\n    if True: # условие\n        ');h.input('def setup():\n    print(":") # :');h.key('Enter');assert.ok(h.area.value.endsWith('\n    '));}finally{h.dispose();}
});
check('C++ Enter opens a brace pair and keeps the caret in the indented body',()=>{
  const h=harness('cpp');try{h.input('void setup() {}');h.area.setSelectionRange(14,14);h.key('Enter');assert.equal(h.area.value,'void setup() {\n  \n}');assert.equal(h.area.selectionStart,17);assert.equal(h.area.selectionEnd,17);}finally{h.dispose();}
});
check('Tab and Shift+Tab indent selected lines without swallowing the following line',()=>{
  const source='def setup():\n    first = 1\n    second = 2\ndef loop():\n    pass';
  const from=source.indexOf('    first'),to=source.indexOf('def loop'),indent=programKeyboardEditV18(source,from,to,'Tab',false,'python'),indented=changed(source,indent);
  assert.match(indented,/\n        first = 1\n        second = 2\ndef loop/);
  const outdent=programKeyboardEditV18(indented,indent.selectionStart,indent.selectionEnd,'Tab',true,'python');assert.equal(changed(indented,outdent),source);
});
check('edit transactions use native insertText and never assign the complete textarea value',()=>{
  const dom=new JSDOM('<textarea>def setup():</textarea>'),area=dom.window.document.querySelector('textarea'),history=[];
  dom.window.document.execCommand=(command,showUi,text)=>{assert.equal(command,'insertText');history.push(area.value);area.setRangeText(text,area.selectionStart,area.selectionEnd,'end');return true;};
  const original=area.value,change=programKeyboardEditV18(original,original.length,original.length,'Enter',false,'python');
  applyProgramTextEditV18(area,change);assert.equal(history.length,1);assert.equal(area.value,original+'\n    ');assert.equal(area.selectionStart,area.value.length);dom.window.close();
});
check('Ctrl/Cmd+Z, composition and ordinary navigation stay native',()=>{
  const h=harness();try{h.input('def setup():\n    pass');assert.equal(h.key('z',{ctrlKey:true}).defaultPrevented,false);assert.equal(h.key('z',{metaKey:true,shiftKey:true}).defaultPrevented,false);assert.equal(h.key('Enter',{isComposing:true}).defaultPrevented,false);assert.equal(h.key('ArrowLeft').defaultPrevented,false);}finally{h.dispose();}
});
check('reference insertion preserves a nested Python body and its executable meaning',()=>{
  const h=harness();try{const source='def setup():\n    if True:\n        \ndef loop():\n    pass';h.input(source);const at=source.indexOf('\ndef loop');h.area.setSelectionRange(at,at);h.click('[data-action="reference"]');h.click('[data-snippet="wheels"]');assert.match(h.area.value,/if True:\n        motors.wheels\(40, 60\)\ndef loop/);assert.equal(h.s.program.codeDrafts[programCodeKeyV17(h.s.program,h.s.robot)].text,h.area.value);const result=run(h.s);assert.equal(result.error,null);assert.equal(result.left,.4);assert.equal(result.right,.6);}finally{h.dispose();}
});
check('multiline snippets inserted on empty and populated lines retain every existing statement',()=>{
  for(const source of ['def setup():\n    \ndef loop():\n    pass','def setup():\n    wait(0.1)\ndef loop():\n    pass']){const at=source.indexOf('\n')+5,edit=programSnippetEditV18(source,'for i in range(2):\n    wait(0.02)',at,at,'python'),result=changed(source,edit);assert.match(result,/    for i in range\(2\):\n        wait\(0.02\)/);assert.match(result,/def loop\(\):\n    pass/);assert.equal(compileSourceProgramV17(result,'python').ok,true,result);}
});
check('snippet drag targets use the rendered line height, padding and scroll position',()=>{
  const source='def setup():\n    first = 1\n    second = 2\n    pass',expected=source.indexOf('    second');
  assert.equal(programDropTargetV18(source,12+2*22.4,0,22.4,12).position,expected);
  assert.equal(programDropTargetV18(source,12,2*22.4,22.4,12).position,expected);
  assert.equal(programDropTargetV18(source,-200,0).position,0);
  assert.equal(programDropTargetV18(source,20000,0).position,source.length);
});
check('completions are language-aware, ignore strings/comments and insert an expression at its cursor',()=>{
  for(const language of ['python','cpp']){const entries=programCommandReferenceV17('simple',language),source=language==='python'?'def setup():\n    brightness = sensors.re':'void setup(){ int brightness = sensors.re';const completion=programCompletionsV18(source,source.length,language,entries);assert.ok(completion);const next=changed(source,programCompletionEditV18(source,completion.from,source.length,completion.items[0],language));assert.match(next,/brightness = sensors.reflection\(/);assert.equal((next.match(/brightness = /g)||[]).length,1);for(const prefix of [language==='python'?'# sensors.re':'// sensors.re','"sensors.re'])assert.equal(programCompletionsV18(prefix,prefix.length,language,entries),null);}
});
check('moving the caret by mouse after a completion never replaces intervening program lines',()=>{
  for(const language of ['python','cpp']){
    const h=harness(language),source=language==='python'?'def setup():\n    motors.wh\n    keep = 42\n    wait(1)\ndef loop():\n    pass':'void setup(){\n  motors.wh\n  int keep = 42;\n  wait(1);\n}\nvoid loop(){}';
    try{
      h.input(source,source.indexOf('motors.wh')+'motors.wh'.length);assert.equal(h.container.querySelector('.ps-completions').hidden,false);
      h.area.dispatchEvent(new h.dom.window.MouseEvent('pointerdown',{bubbles:true,button:0}));const target=source.indexOf(language==='python'?'\ndef loop':'\n}\nvoid loop');h.area.setSelectionRange(target,target);h.area.click();
      assert.equal(h.container.querySelector('.ps-completions').hidden,true);h.key('Enter');
      const expected=source.slice(0,target)+(language==='python'?'\n    ':'\n  ')+source.slice(target);
      assert.equal(h.area.value,expected);assert.equal(h.s.program.codeDrafts[programCodeKeyV17(h.s.program,h.s.robot)].text,expected);
    }finally{h.dispose();}
  }
});
check('stale completion clicks reject changed source, moved caret and forward or backward selections',()=>{
  const h=harness(),source='def setup():\n    motors.wh\n    keep = 42\n    wait(1)\ndef loop():\n    pass',at=source.indexOf('motors.wh')+'motors.wh'.length;
  try{
    for(const mutation of ['caret-before','caret-after','selection-forward','selection-backward','source']){
      h.input(source,at);const button=h.container.querySelector('[data-completion="0"]');assert.ok(button);const selected=source.indexOf('42');
      if(mutation==='caret-before')h.area.setSelectionRange(0,0);
      else if(mutation==='caret-after')h.area.setSelectionRange(source.length,source.length);
      else if(mutation.startsWith('selection-'))h.area.setSelectionRange(selected,selected+2,mutation==='selection-backward'?'backward':'forward');
      else{h.area.value=source.replace('42','51');h.area.setSelectionRange(at,at);}
      const expected=h.area.value,selection=[h.area.selectionStart,h.area.selectionEnd,h.area.selectionDirection];button.click();
      assert.equal(h.area.value,expected,mutation);assert.deepEqual([h.area.selectionStart,h.area.selectionEnd,h.area.selectionDirection],selection,mutation);assert.equal(h.container.querySelector('.ps-completions').hidden,true);
    }
    h.input(source,at);h.area.setSelectionRange(source.indexOf('42'),source.indexOf('42')+2,'backward');h.dom.window.document.dispatchEvent(new h.dom.window.Event('selectionchange'));assert.equal(h.container.querySelector('.ps-completions').hidden,true);h.key(' ',{ctrlKey:true,code:'Space'});assert.equal(h.container.querySelector('.ps-completions').hidden,true,'no suggestion replaces a selection');
    h.input(source,at);h.area.setSelectionRange(source.length,source.length);h.key('Enter');assert.equal(h.area.value,source+'\n    ','keyboard acceptance also validates the captured caret without a select event');
  }finally{h.dispose();}
});
check('completion navigation keeps selection shortcuts native and dismisses obsolete ranges',()=>{
  const h=harness();try{
    for(const [key,extra] of [['ArrowLeft',{}],['ArrowRight',{}],['Home',{}],['End',{}],['PageUp',{}],['PageDown',{}],['ArrowUp',{shiftKey:true}],['ArrowDown',{shiftKey:true}],['ArrowLeft',{ctrlKey:true,shiftKey:true}],['a',{ctrlKey:true}],['a',{metaKey:true}]]){
      h.input('motors.wh');assert.equal(h.key(key,extra).defaultPrevented,false,key);assert.equal(h.container.querySelector('.ps-completions').hidden,true,key);assert.equal(h.area.value,'motors.wh');
    }
    h.input('motors.st');assert.equal(h.key('ArrowDown').defaultPrevented,true);assert.equal(h.container.querySelector('.ps-completions').hidden,false);h.key('Enter');assert.equal(h.area.value,'motors.stop()');
  }finally{h.dispose();}
});
check('setup and loop completions replace only the declared name and produce executable programs',()=>{
  let count=0;
  for(const language of ['python','cpp'])for(const control of ['simple','arduino'])for(const name of ['setup','loop']){
    const h=harness(language,control),keyword=language==='python'?'def':'void',comment=language==='python'?'#':'//',partial=keyword+' '+name.slice(0,2),source=comment+' keep before\n'+partial+'\n'+comment+' keep after';
    try{
      h.input(source,source.indexOf(partial)+partial.length);const labels=[...h.container.querySelectorAll('.ps-completions code')].map(e=>e.textContent);assert.deepEqual(labels,[language==='python'?'def '+name+'():':'void '+name+'()']);
      h.key('Tab');const entry=programCommandReferenceV17(control,language).find(e=>e.placement==='program'&&e.command===name),expected=comment+' keep before\n'+entry.example+'\n'+comment+' keep after';assert.equal(h.area.value,expected);
      const compiled=compileSourceProgramV17(h.area.value,language,{robot:h.s.robot});assert.equal(compiled.ok,true,compiled.error);assert.equal(run(h.s).error,null);count++;
    }finally{h.dispose();}
  }
  metrics.executedDeclarationCompletions=count;
});
check('declaration and call completions preserve existing arguments, bodies and the rest of an identifier',()=>{
  for(const language of ['python','cpp'])for(const target of ['declaration','call','middle']){
    const h=harness(language),name=target==='declaration'?'lo':'loop',call=target==='call'?'motors.wh':'motors.wheels',source=language==='python'?'def '+name+'():\n    '+call+'(23, 47)\ndef setup():\n    pass':'void '+name+'(){\n  '+call+'(23, 47);\n}\nvoid setup(){}';
    const at=target==='call'?source.indexOf(call)+call.length:source.indexOf(name)+2;
    try{
      h.input(source,at);h.click('[data-completion="0"]');const expected=target==='declaration'?source.replace('lo()','loop()'):target==='call'?source.replace('motors.wh(','motors.wheels('):source;assert.equal(h.area.value,expected);
      const compiled=compileSourceProgramV17(h.area.value,language,{robot:h.s.robot});assert.equal(compiled.ok,true,compiled.error);const result=run(h.s);assert.equal(result.error,null);assert.equal(result.left,.23);assert.equal(result.right,.47);
    }finally{h.dispose();}
  }
});
check('custom helper declarations stay untouched and completions in their bodies execute through calls',()=>{
  for(const language of ['python','cpp']){
    const h=harness(language);try{
      h.input(language==='python'?'def sensor_helper':'void sensor_helper');assert.equal(h.container.querySelector('.ps-completions').hidden,true);
      const source=language==='python'?'def sense():\n    motors.wh\n\ndef setup():\n    sense()\ndef loop():\n    pass':'void sense(){\n  motors.wh\n}\nvoid setup(){sense();}\nvoid loop(){}';h.input(source,source.indexOf('motors.wh')+'motors.wh'.length);h.key('Enter');
      assert.equal(h.area.value,source.replace('motors.wh',language==='python'?'motors.wheels(40, 60)':'motors.wheels(40, 60);'));const compiled=compileSourceProgramV17(h.area.value,language,{robot:h.s.robot});assert.equal(compiled.ok,true,compiled.error);const result=run(h.s);assert.equal(result.error,null);assert.equal(result.left,.4);assert.equal(result.right,.6);
    }finally{h.dispose();}
  }
});
check('unconnected upstream modules are absent from the actual Arduino completion UI',()=>{
  const h=harness('cpp','arduino');try{for(const prefix of ['to','noTo','readU']){h.input(prefix);assert.equal(h.container.querySelector('.ps-completions').hidden,true,prefix);}h.input('Servo');const servoLabels=[...h.container.querySelectorAll('.ps-completions code')].map(e=>e.textContent);assert.ok(servoLabels.length);assert.ok(servoLabels.every(label=>/^servo(?:Write|Read)\(/.test(label)));h.input('analogW');assert.equal(h.container.querySelector('.ps-completions').hidden,false);h.key('Tab');assert.equal(h.area.value,'analogWrite(5, 128);');assert.equal(h.container.querySelector('.ps-completions').hidden,true);}finally{h.dispose();}
});
check('all visible examples compile and execute for both languages, controls and robot families',()=>{
  let count=0;
  for(const language of ['cpp','python'])for(const control of ['simple','arduino'])for(const kind of ['mobile','parallel','articulated'])for(const e of programCommandReferenceV17(control,language,robot(kind))){
    const source=exampleProgram(e,language),s=state(language,control,kind,source),compiled=compileSourceProgramV17(source,language,{robot:s.robot});
    assert.equal(compiled.ok,true,[language,control,kind,e.id,compiled.error].join(' / '));
    const result=run(s,1.1);assert.equal(result.error,null,[language,control,kind,e.id,result.error].join(' / '));count++;
  }
  metrics.executableExamples=count;assert.ok(count>300);
});
check('selected C++/Python source in both control modes drives exact independent wheel commands',()=>{
  for(const language of ['cpp','python'])for(const control of ['simple','arduino']){
    const text=control==='simple'?(language==='cpp'?'void setup(){motors.wheels(41,-23);}void loop(){wait(.02);}':'def setup():\n    motors.wheels(41,-23)\ndef loop():\n    wait(.02)'):(language==='cpp'?'void setup(){pinMode(4,OUTPUT);pinMode(7,OUTPUT);pinMode(5,OUTPUT);pinMode(8,OUTPUT);pinMode(12,OUTPUT);pinMode(6,OUTPUT);digitalWrite(4,HIGH);digitalWrite(7,LOW);digitalWrite(8,LOW);digitalWrite(12,HIGH);analogWrite(5,102);analogWrite(6,204);}void loop(){delay(20);}':'def setup():\n    pinMode(4,OUTPUT)\n    pinMode(7,OUTPUT)\n    pinMode(5,OUTPUT)\n    pinMode(8,OUTPUT)\n    pinMode(12,OUTPUT)\n    pinMode(6,OUTPUT)\n    digitalWrite(4,HIGH)\n    digitalWrite(7,LOW)\n    digitalWrite(8,LOW)\n    digitalWrite(12,HIGH)\n    analogWrite(5,102)\n    analogWrite(6,204)\ndef loop():\n    delay(20)');
    const h=harness(language,control);try{h.input(text);const result=run(h.s);assert.equal(result.error,null);assert.ok(Math.abs(result.left-(control==='simple'?.41:.4))<1e-6);assert.ok(Math.abs(result.right-(control==='simple'?-.23:-.8))<1e-6);}finally{h.dispose();}
  }
});
check('service strips remain hidden for drafts and legacy text while runtime errors stay visible',()=>{
  const h=harness();try{h.input('def setup():\n    pass');h.s.program.cppCustom='old source';h.s.program.workspace=templateProgramV17('line','simple');h.editor.setState(h.s);assert.equal(h.container.querySelector('.ps-code-note').hidden,true);assert.equal(h.container.querySelector('.ps-footer').hidden,true);assert.equal(h.container.querySelector('[data-action="download-legacy"]').hidden,false);h.s.sim.programRuntime={error:'Строка 2: неизвестная команда'};h.editor.setState(h.s);assert.equal(h.container.querySelector('.ps-footer').hidden,false);assert.match(h.container.querySelector('[role="alert"]').textContent,/Строка 2/);h.s.sim.programRuntime={};h.editor.setState(h.s);assert.equal(h.container.querySelector('.ps-footer').hidden,true);}finally{h.dispose();}
});
check('the 320-pixel editor constrains suggestions inside its width and keeps help on demand',()=>{
  const h=harness('python','simple','mobile',320);try{h.input('motors.wh');const popup=h.container.querySelector('.ps-completions');assert.equal(popup.hidden,false);assert.ok(parseFloat(popup.style.left)+parseFloat(popup.style.width)<=312);assert.equal(h.container.querySelector('.ps-help').hidden,true);assert.equal(h.container.querySelector('.ps-serial').hidden,true);h.click('[data-action="help"]');assert.equal(h.container.querySelector('.ps-help').hidden,false);h.click('[data-action="serial"]');assert.equal(h.container.querySelector('.ps-serial').hidden,false);}finally{h.dispose();}
});
after(()=>{const files=['src/program-editor-v14.js','src/program-text-editor-v18.js','src/program-code-reference-v17.js','src/program-scratch-v15.css','src/program-source-compiler-v17.js','src/program-source-runtime-v17.js','src/program-runtime-v14.js','src/project-shortcuts-v17.js','qa/program-editor-v18.test.mjs'];const sourceSha256=Object.fromEntries(files.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(new URL('../'+file,import.meta.url))).digest('hex')]));fs.mkdirSync(new URL('../assets/validation/',import.meta.url),{recursive:true});fs.writeFileSync(new URL('../assets/validation/program-editor-v18.json',import.meta.url),JSON.stringify({revision:18,suite:'program-editor',passed:checks.length,failed:failures.length,checks,failures,metrics,sourceSha256,editorDOMTest:true,browserNativeUndo:'NOT_RUN',browserLayout:'NOT_RUN'},null,2)+'\n');});
