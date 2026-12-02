import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {replaceProgramSourceV25} from '../src/program-source-actions-v25.js';
import {normalizeProgramV14,templateProgramV19,generateProgramCodeV14} from '../src/program-runtime-v14.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';

const checks=[],files=['src/program-source-actions-v25.js','src/program-runtime-v14.js','src/program-ui-state-v17.js','qa/program-source-actions-v25.test.mjs'];
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
function authored(control='simple'){
 const workspace=templateProgramV19('straight',control,{speed:17}),other=templateProgramV19('straight',control==='simple'?'arduino':'simple',{speed:63}),codeDrafts={};
 for(const family of ['mobile','arm-articulated','arm-parallel'])for(const control of ['simple','arduino'])for(const language of ['cpp','python'])codeDrafts[family+':'+control+':'+language]={text:'# independent '+family+' '+control+' '+language,generatedFrom:'owner'};
 return normalizeProgramV14({mode:'python',control,workspace,workspaces:{[control==='simple'?'arduino':'simple']:other},codeDrafts,textStartMode:'blank'});
}
for(const control of ['simple','arduino'])for(const mode of ['python','cpp'])check('opening '+control+' '+mode+' replaces exactly one text source and preserves both block graphs',()=>{
 const robot=robotPresetConfig('user'),before=authored(control),snapshot=structuredClone(before),workspace=templateProgramV19('straight',control,{speed:42}),result=replaceProgramSourceV25(before,robot,workspace,{mode,control});
 const key=programCodeKeyV17(result,robot);assert.deepEqual(before,snapshot);assert.deepEqual(result.workspace,before.workspace);
 for(const bank of ['simple','arduino'])assert.deepEqual(result.workspaces[bank],bank===before.control?before.workspace:before.workspaces[bank]);
 assert.equal(result.codeDrafts[key].text,generateProgramCodeV14({...before,mode,control,workspace},robot,mode,{runtimeOnly:true}));
 for(const [other,draft]of Object.entries(before.codeDrafts))if(other!==key)assert.deepEqual(result.codeDrafts[other],draft);
});
check('opening Blocks replaces only the selected control graph and keeps every text source',()=>{
 const robot=robotPresetConfig('user'),before=authored('arduino'),workspace=templateProgramV19('straight','arduino',{speed:42}),result=replaceProgramSourceV25(before,robot,workspace,{mode:'blocks',control:'arduino'});
 assert.deepEqual(result.workspace,normalizeProgramV14({control:'arduino',workspace}).workspace);assert.deepEqual(result.workspaces.simple,before.workspaces.simple);assert.deepEqual(result.codeDrafts,before.codeDrafts);
});
check('explicit full task can select simple text without replacing either saved control graph',()=>{
 const robot=robotPresetConfig('user'),before=authored('arduino'),workspace=templateProgramV19('straight','simple',{speed:42}),result=replaceProgramSourceV25(before,robot,workspace,{mode:'python',control:'simple'});
 assert.equal(result.control,'simple');assert.deepEqual(result.workspace,before.workspaces.simple);assert.deepEqual(result.workspaces.arduino,before.workspace);assert.deepEqual(result.codeDrafts['mobile:arduino:python'],before.codeDrafts['mobile:arduino:python']);
});
check('a new family receives an empty independent Blocks source when its full task opens text',()=>{
 const robot=robotPresetConfig('user'),workspace=templateProgramV19('straight','simple',{speed:42}),result=replaceProgramSourceV25({textStartMode:'blank'},robot,workspace,{mode:'python',control:'simple'});
 assert.equal(result.workspace.setup.length,0);assert.equal(result.workspace.loop.length,0);assert.ok(result.codeDrafts['mobile:simple:python'].text.length);
});
for(const mode of ['python','cpp'])check('opening '+mode+' preserves the executable legacy Blocks template instead of replacing it with empty containers',()=>{
 const robot=robotPresetConfig('user'),before=normalizeProgramV14({mode:'blocks',control:'simple',pattern:'line',speed:43,workspace:null}),workspace=templateProgramV19('straight','simple',{speed:42}),result=replaceProgramSourceV25(before,robot,workspace,{mode,control:'simple'});
 assert.equal(result.workspace.loop.length,2);assert.equal(generateProgramCodeV14({...result,mode:'blocks'},robot,'python'),generateProgramCodeV14(before,robot,'python'));assert.equal(before.workspace,null);
});
check('aggregate budget refusal is atomic and never truncates independent drafts',()=>{
 const robot=robotPresetConfig('user'),keys=['mobile:simple:cpp','mobile:arduino:cpp','mobile:arduino:python','arm-parallel:simple:cpp','arm-parallel:arduino:cpp','arm-parallel:arduino:python'],before=normalizeProgramV14({codeDrafts:Object.fromEntries(keys.map(key=>[key,{text:'x'.repeat(1_000_000),generatedFrom:''}]))}),snapshot=structuredClone(before);
 assert.throws(()=>replaceProgramSourceV25(before,robot,templateProgramV19('straight','simple',{speed:42}),{mode:'python'}),/размер/);assert.deepEqual(before,snapshot);
});
after(()=>writeFileSync('assets/validation/program-source-actions-v25.json',JSON.stringify({suite:'program-source-actions-v25',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,scope:'Real program normalization and generation, no host mutation. Browser action separation is checked separately.',sourceSha256:Object.fromEntries(files.map(file=>[file,createHash('sha256').update(readFileSync(file)).digest('hex')]))},null,2)+'\n'));
