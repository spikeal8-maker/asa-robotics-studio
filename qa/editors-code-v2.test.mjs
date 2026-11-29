import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
globalThis.window = {};
await import('../src/editors.js');
const stub = `#include <algorithm>\n#include <cstdlib>\nusing byte = unsigned char;\nusing std::min; using std::max; using std::abs;\nconst byte A0=14,A1=15,A2=16,OUTPUT=1,INPUT=0,INPUT_PULLUP=2,LOW=0,HIGH=1;\nvoid digitalWrite(byte,bool){} void analogWrite(byte,int){} void pinMode(byte,byte){}\nvoid delay(unsigned long){} void delayMicroseconds(unsigned int){}\nunsigned long pulseIn(byte,byte,unsigned long){return 100;} unsigned long millis(){return 100;}\nint analogRead(byte){return 700;} int digitalRead(byte){return HIGH;}\ntemplate<class A,class B,class C> A constrain(A a,B b,C c){return a<b?b:a>c?c:a;}\nstruct SerialType{void begin(int){} template<class T> void println(T){}} Serial;\n`;
const directory = await mkdtemp(join(tmpdir(),'asa-code-v2-'));
let checks=0;
try {
  for(const driver of ['driver-l298n','driver-tb6612']) for(const pattern of ['avoid','straight','square','line']) for(const speed of [0,60,100]) {
    const robot={parts:{driver},specs:{controller:{label:'Arduino Uno R3'},driver:{label:driver==='driver-tb6612'?'TB6612FNG':'L298N'},battery:{label:'4 × AA',voltage:6}}};
    const code=window.RoboticsEditors.arduinoCode({pattern,speed,threshold:20,turn:90,avoid:pattern==='avoid'},robot);
    assert.ok(!code.includes('\\n')); assert.ok(code.includes('void setup()')); assert.ok(code.includes('void loop()'));
    if(pattern==='line'){assert.ok(code.includes('const byte LINE_PINS[] = {A0, A1, A2}'));assert.ok(code.includes('!lineCalibrated'));}
    const file=join(directory,`${driver}-${pattern}-${speed}.cpp`);await writeFile(file,stub+code);
    execFileSync('g++',['-std=c++11','-fsyntax-only',file],{stdio:'pipe'});checks++;
  }
  for(const sensor of ['sensor-hcsr04','sensor-ping3']) for(const count of [1,2,3]) {
    const robot={parts:{driver:'driver-l298n',sensor,lineSensor:'lineSensor-tcrt5000'},lineSensorCount:count,specs:{sensor:{protocol:sensor==='sensor-ping3'?'single-signal':'trig-echo'},lineSensor:{label:'Датчик линии KY-033',interface:'digital',output:'DO',activeLevel:'HIGH'}}};
    const code=window.RoboticsEditors.arduinoCode({pattern:'line',speed:60},robot);
    const expected=Array.from({length:count},(_,i)=>'A'+i).join(', ');
    assert.ok(code.includes(`const byte LINE_PINS[] = {${expected}};`));
    assert.ok(code.includes(`const byte LINE_COUNT = ${count};`));
    assert.ok(code.includes('digitalRead(LINE_PINS[i])'));assert.ok(!code.includes('analogRead('));assert.ok(!code.includes('QTR-3A'));
    if(sensor==='sensor-ping3'){
      assert.ok(!code.includes('ECHO'));assert.ok(code.includes('const byte SIG = 9;'));
      assert.match(code,/pinMode\(SIG, OUTPUT\);[\s\S]*pinMode\(SIG, INPUT\);[\s\S]*pulseIn\(SIG, HIGH, 30000\)/);
    }else assert.ok(code.includes('pulseIn(ECHO, HIGH, 30000)'));
    if(count===1)assert.ok(!code.includes('readLine(1)'));
    const file=join(directory,`${sensor}-${count}.cpp`);await writeFile(file,stub+code);
    execFileSync('g++',['-std=c++11','-fsyntax-only',file],{stdio:'pipe'});checks++;
  }
  console.log(JSON.stringify({passed:checks,check:'generated C++ syntax with Arduino API stubs; not an on-device execution test'}));
} finally {await rm(directory,{recursive:true,force:true});}
