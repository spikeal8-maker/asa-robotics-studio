import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath}from'node:url';
import{buildStandardTTWheel}from'../../src/standard-wheels-v5.js';
const dir=path.dirname(fileURLToPath(import.meta.url));
const output={};
for(const[id,diameter,width]of[['wheel-tt65',.065,.026],['wheel-tt60',.0598,.013]]){
 const g=buildStandardTTWheel({id,diameter,width});g.updateMatrixWorld(true);output[id]=[];
 g.traverse(o=>{if(!o.isMesh)return;const geo=o.geometry.clone().applyMatrix4(o.matrixWorld);output[id].push({part:o.userData.wheelPart,positions:Array.from(geo.attributes.position.array),indices:geo.index?Array.from(geo.index.array):null});});
}
fs.writeFileSync(path.join(dir,'visual-meshes.json'),JSON.stringify(output));
console.log('Exported two current visual wheels for Boolean fabrication conversion');
