import fs from 'node:fs';
import vm from 'node:vm';
import {transformSync} from 'esbuild';
import crypto from 'node:crypto';
const root=new URL('../',import.meta.url).pathname.replace(/\/$/,'');
const source=root+'/assets/asa-lab-v15/source';
const definitions=fs.readFileSync(source+'/arduino-block-definitions.ts','utf8');
const appearance=fs.readFileSync(source+'/arduino-block-appearance.ts','utf8');
const helpBody=appearance.slice(appearance.indexOf('const BLOCK_HELP'),appearance.indexOf('\nexport function'));
const help=vm.runInNewContext(transformSync(helpBody+';BLOCK_HELP',{loader:'ts'}).code);
const body=definitions.slice(definitions.indexOf('const DIGITAL_PINS'),definitions.indexOf('let registered'))+'\n'+definitions.slice(definitions.indexOf('  const definitions:'),definitions.indexOf('  // Keep the category'))+'\ndefinitions;';
const pins=Array.from({length:20},(_,i)=>i<14?String(i):'A'+(i-14));
const defs=vm.runInNewContext(transformSync(body,{loader:'ts'}).code,{ScratchBlocks:{SCALAR_VARIABLE_TYPE:'',LIST_VARIABLE_TYPE:'list'},ARDUINO_DIGITAL_PIN_OPTIONS:pins.map(x=>[x,x]),ARDUINO_PWM_PIN_OPTIONS:['3','5','6','9','10','11'].map(x=>[x,x]),ARDUINO_ANALOG_PIN_OPTIONS:pins.slice(14).map(x=>[x,x])});
const all=defs.map(d=>({...d,tooltip:help[d.type]||''}));
fs.writeFileSync(root+'/src/program-definitions-v15.js','// Complete ASA Lab definition catalogue; original source and provenance in assets/asa-lab-v15.\nexport const ASA_ALL_BLOCK_DEFINITIONS=Object.freeze('+JSON.stringify(Object.fromEntries(all.map(d=>[d.type,d])))+');\n');
let native=definitions.replace("from '@asa-lab/electronics/rendering'","from '../assets/asa-lab-v15/source/arduino-block-support.ts'").replace("from './arduino-block-appearance'","from '../assets/asa-lab-v15/source/arduino-block-appearance.ts'").replace("from './arduino-block-schema'","from '../assets/asa-lab-v15/source/arduino-block-schema.ts'");
fs.writeFileSync(root+'/src/asa-scratch-definitions-v15.js','// Generated from the unchanged ASA Lab source. Only import locations and TS syntax differ.\n'+transformSync(native,{loader:'ts',format:'esm'}).code);
const packagePath=root+'/node_modules/scratch-blocks/package.json';
if(fs.existsSync(packagePath)){
 const pkg=JSON.parse(fs.readFileSync(packagePath));if(pkg.version!=='2.1.19')throw Error('Expected pinned scratch-blocks 2.1.19');
 const media={};for(const file of ['sprites.png','zoom-in.svg','zoom-out.svg','zoom-reset.svg']){const bytes=fs.readFileSync(root+'/node_modules/scratch-blocks/media/'+file);media[file]='data:'+(file.endsWith('.png')?'image/png':'image/svg+xml')+';base64,'+bytes.toString('base64');}
 fs.writeFileSync(root+'/src/scratch-media-v15.js','// Original scratch-blocks 2.1.19 assets, embedded for offline use.\nexport const SCRATCH_MEDIA='+JSON.stringify(media)+';\n');
 fs.copyFileSync(root+'/node_modules/scratch-blocks/LICENSE',root+'/assets/asa-lab-v15/SCRATCH-BLOCKS-LICENSE');
}
const manifestPath=root+'/assets/asa-lab-v15/provenance.json',manifest=JSON.parse(fs.readFileSync(manifestPath));
if(!manifest.files.some(x=>x.path.endsWith('/arduino-block-support.ts')))manifest.files.push({path:'assets/asa-lab-v15/source/arduino-block-support.ts',sourcePath:'contexts/electronics/domain/arduino-block-support.ts',gitBlob:'38a381a5106b993742feb5bbcd9c2b229740a807'});
for(const entry of manifest.files){const bytes=fs.readFileSync(root+'/'+entry.path);entry.sha256=crypto.createHash('sha256').update(bytes).digest('hex');entry.bytes=bytes.length;}
manifest.media=['sprites.png','zoom-in.svg','zoom-out.svg','zoom-reset.svg'].map(name=>{const data=fs.readFileSync(root+'/node_modules/scratch-blocks/media/'+name);return {name,package:'scratch-blocks@2.1.19',bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')};});
const license=fs.readFileSync(root+'/assets/asa-lab-v15/SCRATCH-BLOCKS-LICENSE');manifest.license={path:'assets/asa-lab-v15/SCRATCH-BLOCKS-LICENSE',bytes:license.length,sha256:crypto.createHash('sha256').update(license).digest('hex')};
manifest.definitionCount=all.length;manifest.engine='Genuine scratch-blocks 2.1.19; CLASSIC renderer and original ASA Lab theme, definitions and connection checker';
fs.writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({definitions:all.length,mediaEmbedded:fs.existsSync(root+'/src/scratch-media-v15.js')}));
