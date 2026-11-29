/** Reproducible ASA Lab domain runtime port. Original TypeScript remains intact.
 * Only the explicit Studio host extension is applied before TS erasure.
 * Rebuild: node qa/build-text-runtime-v17.mjs. Verify: append --check. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {transform} from 'esbuild';

const base=path.resolve(import.meta.dirname,'..');
const archive=path.join(base,'assets/asa-lab-v17/text-runtime');
const upstream=JSON.parse(fs.readFileSync(path.join(archive,'upstream-files.json'),'utf8'));
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const blob=bytes=>crypto.createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
function replaceOnce(text,from,to){const first=text.indexOf(from);if(first<0||text.indexOf(from,first+from.length)>=0)throw Error('Upstream anchor changed: '+from.slice(0,70));return text.slice(0,first)+to+text.slice(first+from.length);}
export function adaptArduinoRuntimeV17(text){
  text=`import {STUDIO_VALUE_CALLS_V17,STUDIO_COMMAND_CALLS_V17,studioValueV17,studioStatementV17} from '../program-source-bridge-v17.js';\n`+text;
  text=replaceOnce(text,"  if (action.kind === 'pin-mode') {","  if (action.kind === 'studio-command') return;\n  if (action.kind === 'pin-mode') {");
  text=replaceOnce(text,"    const lower = name.toLowerCase();\n    if (lower === 'random')","    const lower = name.toLowerCase();\n    if (Object.hasOwn(STUDIO_VALUE_CALLS_V17, name)) return numericValue('float', studioValueV17(name, argumentsList.map(value => value.value), this.state.inputs, this.validateOnly));\n    if (lower === 'random')");
  text=replaceOnce(text,"    if (Object.hasOwn(STUDIO_VALUE_CALLS_V17, name))","    if (name === '_asaRandomInt') {\n      if (this.validateOnly) return zeroValue('long');\n      const [low, high] = argumentsList.map(value => value.value);\n      if (!Number.isInteger(low) || !Number.isInteger(high) || low > high || Math.abs(low) > 1000000 || Math.abs(high) > 1000000) throw new SyntaxError('random.randint требует целые границы от -1000000 до 1000000 и low <= high');\n      return draw(this.state, [numericValue('long', low), numericValue('long', high + 1)]);\n    }\n    if (Object.hasOwn(STUDIO_VALUE_CALLS_V17, name))");
  text=replaceOnce(text,"  const range = valueCalls[name] ?? (expression ? undefined : commandCalls[name]);","  const range = STUDIO_VALUE_CALLS_V17[name] ?? valueCalls[name] ?? (expression ? undefined : (STUDIO_COMMAND_CALLS_V17[name] ?? commandCalls[name]));");
  text=replaceOnce(text,"  private readUnary(): ArduinoValue {\n","  private readUnary(): ArduinoValue {\n    if (this.current()?.value === '(') {\n      const end = this.tokens.findIndex((token, index) => index > this.index && token.value === ')');\n      const type = end > this.index && end <= this.index + 3 ? this.tokens.slice(this.index + 1, end).map(token => token.value).join(' ') : '';\n      if (ARDUINO_NUMERIC_TYPES.includes(type as ArduinoNumericType)) {\n        this.index = end + 1;\n        return convertValue(this.parseUnary(), type as ArduinoNumericType, this.validateOnly);\n      }\n    }\n");
  const macros="['min', 'max', 'abs', 'constrain']";
  if(text.split(macros).length!==4)throw Error('Upstream macro routing changed');
  text=text.replaceAll(macros,"['min', 'max', 'abs', 'constrain', '_asaPyOr', '_asaPyAnd']");
  text=replaceOnce(text,"    validateCallArguments(name, types.length, true);\n","    validateCallArguments(name, types.length, true);\n    if (name === '_asaPyOr' || name === '_asaPyAnd') {\n      if (this.validateOnly) return zeroValue('float');\n      const first = new ExpressionParser(tokens[0]!, this.state).parse();\n      const selected = name === '_asaPyOr' ? first.value !== 0 : first.value === 0;\n      return selected ? first : new ExpressionParser(tokens[1]!, this.state).parse();\n    }\n");
  text=replaceOnce(text,"  if (name === 'randomseed') return seed(state, evaluateValue(argumentsList[0]!, state));","  if (Object.hasOwn(STUDIO_COMMAND_CALLS_V17, call[1]!)) {\n    const values = argumentsList.filter(Boolean).map(argument => evaluateValue(argument, state).value);\n    studioStatementV17(call[1]!, values, state);\n    return;\n  }\n  if (name === 'randomseed') return seed(state, evaluateValue(argumentsList[0]!, state));");
  return text;
}
const check=process.argv.includes('--check'),manifest={...upstream,adaptedOn:'2026-11-30',adaptations:['TypeScript annotations erased with pinned esbuild; arduino-program-runtime adds explicit Studio host hooks and bounded C-style numeric casts through the existing ASA convertValue.','Python and/or use two explicit lazy host macros preserving the selected numeric operand and evaluating it once.','Explicit bounded Studio value/command allowlists; no eval or browser API. GPIO numeric semantics remain ASA Lab.','Studio commands are recorded as timed actions and consumed only by the 120 Hz simulation adapter.','Python subset and exact generated-support recognition are Studio-specific; this is not CPython, AVR machine code or a circuit solver.'],sourceSha256:{},outputSha256:{}};
for(const [name,meta]of Object.entries(upstream.files)){
  const input=fs.readFileSync(path.join(archive,'source',name));
  if(blob(input)!==meta.blob)throw Error('Original source differs: '+name);
  manifest.sourceSha256[name]=hash(input);
  const source=name==='arduino-program-runtime.ts'?adaptArduinoRuntimeV17(input.toString()):input.toString();
  const {code}=await transform(source,{loader:'ts',format:'esm',target:'es2022',minify:false,legalComments:'inline'});
  const output=`/* ASA Lab ${upstream.commit}; AGPL-3.0.\n * Adapted 2026-11-30. Generated by qa/build-text-runtime-v17.mjs; edit its adapter or the Studio bridge.\n * Exact original: assets/asa-lab-v17/text-runtime/source/${name}. */\n`+code;
  const target=path.join(base,'src/asa-runtime-v17',name.replace(/\.ts$/,'.js'));
  manifest.outputSha256[path.relative(base,target)]=hash(output);
  if(check){if(!fs.existsSync(target)||fs.readFileSync(target,'utf8')!==output)throw Error('Runtime port is stale: '+name);}
  else{fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,output);}
}
const manifestFile=path.join(archive,'provenance.json'),manifestText=JSON.stringify(manifest,null,2)+'\n';
if(check){if(fs.readFileSync(manifestFile,'utf8')!==manifestText)throw Error('Runtime provenance is stale');}
else fs.writeFileSync(manifestFile,manifestText);
console.log(`ASA Lab runtime ${check?'verified':'prepared'}: ${Object.keys(upstream.files).length} exact source modules`);
