import {build} from 'esbuild';
import {readFile, writeFile, mkdir, copyFile, readdir, unlink} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {buildEvidence, STANDALONE_REPORT} from './scripts/standalone-evidence.mjs';
const bundled=await build({entryPoints:['src/main.js'],bundle:true,minify:true,format:'iife',target:['chrome100','firefox100','safari16'],write:false,legalComments:'inline',logLevel:'warning'});
const script=bundled.outputFiles[0].text;
const packed=gzipSync(Buffer.from(script),{level:9});
const cssFiles=['styles.css','editors.css','studio-v2.css','constructor-v3.css','ruler-v7.css','field-v9.css','field-v10.css','field-v11.css','field-v12.css','field-v13.css','field-v14.css','studio-v15.css','program-scratch-v15.css','manipulator-v16.css','studio-v17.css','field-inspector-v19.css','course-results-v21.css','drawing-view-v21.css','studio-input-controls-v21.css','field-compact-v22.css','studio-compact-v22.css','field-inspector-compact-v23.css','field-decals-v23.css','program-ui-v23.css','robot-choices-v23.css','observation-panels-v23.css','field-authoring-v24.css','program-ui-v24.css','program-example-library-v24.css','program-input-v24.css','studio-layout-v24.css','studio-settings-v26.css','program-observer-v29.css'];
const css=(await Promise.all(cssFiles.map(file=>readFile('src/'+file,'utf8')))).join('\n');
import {filename, release, version} from './scripts/studio-version.mjs';
const template=(await readFile('src/index.html','utf8'))
  .replace('{{STUDIO_RELEASE}}',release)
  .replace('{{STUDIO_VERSION}}',version);
const readme=await readFile('README.md','utf8');
const updated=readme.replace(/^# ASA Robotics Studio v\S+$/m,'# ASA Robotics Studio ' + release)
  .replace(/ASA-Robotics-Studio-v[0-9][\w.+-]*\.html/g,filename);
if(updated!==readme) await writeFile('README.md',updated);
const licensePaths=['three/LICENSE','cannon-es/LICENSE','scratch-blocks/LICENSE','fflate/LICENSE'];
const licenses=[];for(const name of licensePaths)licenses.push(name+'\n'+await readFile('node_modules/'+name,'utf8'));
licenses.push('Blockly 12.5.1\n'+await readFile('assets/licenses/Blockly-Apache-2.txt','utf8'));
licenses.push('ASA Lab text runtime · AGPL-3.0-only\nSource: https://github.com/spikeal8-maker/asa-lab/tree/c63d19de69e63bcc9cb51e64ea35f3cabe600679\nStudio source and adaptations: https://github.com/spikeal8-maker/asa-robotics-studio\n'+await readFile('assets/asa-lab-v17/text-runtime/LICENSE','utf8'));
const randomSource=await readFile('assets/asa-lab-v17/text-runtime/source/arduino-random.ts','utf8');
const randomNotice=randomSource.match(/\/\*![\s\S]*?\*\//)?.[0];
if(!randomNotice?.includes('The Regents of the University of California'))throw Error('Missing upstream random implementation license notice');
licenses.push('ASA Lab / avr-libc random recurrence · BSD-3-Clause\n'+randomNotice);
const payloadMarker='__ASA_PACKED_RUNTIME_V26__',bootstrapMarker='__ASA_BOOTSTRAP_V26__';
// A build-owned immutable shell keeps native HTML downloads byte-identical.
// Never serialize the live DOM: browser overlays and project UI are transient.
// Base64 also protects the embedded shell from HTML parsers and preview injectors.
const sourceTemplate=template.replace('/*APP_STYLES*/',()=>css).replace('<script>/*APP_SCRIPT*/</script>',()=>'<script id="asa-payload-v15" type="application/gzip-base64" data-sha256="'+createHash('sha256').update(script).digest('hex')+'">'+payloadMarker+'</script><script>'+bootstrapMarker+'</script>').replace('</head>',()=>'<!-- Third-party licenses\n'+licenses.join('\n\n')+'\n-->\n</head>');
const bootstrap=await build({stdin:{contents:`import {gunzipSync,strFromU8} from 'fflate';
(async()=>{
 const ownSource=document.currentScript.textContent,payload=document.getElementById('asa-payload-v15').textContent.trim();
 window.__ASA_CLEAN_HTML=strFromU8(Uint8Array.from(atob(${JSON.stringify(Buffer.from(sourceTemplate,'utf8').toString('base64'))}),c=>c.charCodeAt(0))).replace(${JSON.stringify(payloadMarker)},()=>payload).replace(${JSON.stringify(bootstrapMarker)},()=>ownSource);
 const host=document.getElementById('app');
 host.innerHTML='<div role="status" style="height:100dvh;display:grid;place-content:center;text-align:center;font:15px Segoe UI,Arial;color:#485e86;background:#f5f7fc"><strong style="font-size:24px;color:#4263ed">ASA LAB</strong><p>Открываю лабораторию…</p></div>';
 try{
  const data=Uint8Array.from(atob(payload),c=>c.charCodeAt(0));
  let code;
  if(typeof DecompressionStream==='function'){
   try{code=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).text();}
   catch{code=strFromU8(gunzipSync(data));}
  }else code=strFromU8(gunzipSync(data));
  const entry=document.createElement('script');entry.textContent=code;document.body.appendChild(entry);entry.remove();
 }catch(error){console.error(error);host.textContent='Не удалось открыть лабораторию: '+error.message;}
})();`,resolveDir:process.cwd(),sourcefile:'bootstrap-v15.js'},bundle:true,minify:true,format:'iife',target:['chrome100','firefox100','safari16'],write:false,legalComments:'inline',logLevel:'warning'});
const boot=bootstrap.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
const html=sourceTemplate.replace(payloadMarker,()=>packed.toString('base64')).replace(bootstrapMarker,()=>boot);
if(Buffer.byteLength(html)>25*1024*1024)throw Error('Standalone HTML exceeds 25 MiB');
await mkdir('dist',{recursive:true});
for(const file of await readdir('dist'))if(/^__qa-.*\.html$/.test(file)||(/^ASA-Robotics-Studio-v\d[\w.+-]*\.html$/.test(file)&&file!==filename))await unlink('dist/'+file);
await writeFile('dist/index.html',html);
await copyFile('dist/index.html','dist/ASA-Robotics-Studio.html');
await copyFile('dist/index.html','dist/'+filename);
await copyFile('dist/index.html','main.html');
await mkdir('assets/validation',{recursive:true});
await writeFile(STANDALONE_REPORT,JSON.stringify(buildEvidence(process.cwd(),Buffer.from(html),createHash('sha256').update(script).digest('hex')),null,2)+'\n');
console.log(JSON.stringify({built:true,version,bytes:Buffer.byteLength(html),scriptBytes:Buffer.byteLength(script),packedBytes:packed.length,standalone:true,compression:'gzip',fallback:'fflate'}));
