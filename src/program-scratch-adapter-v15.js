/* The document keeps Scratch's native serializer intact (positions, shadows,
 * variables and detached blocks) beside the small deterministic robot program.
 * The latter is derived from connected hat stacks, never from HTML cards. */
import {ASA_ALL_BLOCK_DEFINITIONS} from './program-definitions-v15.js';
import {ROBOT_LIFECYCLE_TYPES_V16} from './program-simple-v16.js';
const clone=value=>structuredClone(value);
const literals=new Set(['asa_number','asa_text','asa_level','asa_pin','asa_pwm_pin','asa_analog_pin']);
const variableTypes=new Set(['asa_var_get','asa_var_set','asa_var_change']);
let nextId=0;
const uid=()=>`robot-v15-${++nextId}-${Math.random().toString(36).slice(2,8)}`;

export function programToScratchStateV15(program,control=null) {
  if(program.scratch){
    const saved=clone(program.scratch);
    // Older hats accepted an outer chain that the execution adapter ignored.
    // Preserve those exact blocks as detached authoring material. Moving them
    // into DO would silently start executing formerly inactive commands.
    const roots=saved.blocks?.blocks||[],detached=[];
    for(const hat of roots){
      if(!ROBOT_LIFECYCLE_TYPES_V16.includes(hat.type)||!hat.next?.block)continue;
      const chain=hat.next.block;delete hat.next;
      chain.x=Number.isFinite(hat.x)?hat.x+48:78;
      chain.y=(Number.isFinite(hat.y)?hat.y:30)+180;
      detached.push(chain);
    }
    roots.push(...detached);
    if(control)for(const hat of saved.blocks?.blocks||[]){
      if(hat.type==='asa_setup'||hat.type==='robot_start')hat.type=control==='simple'?'robot_start':'asa_setup';
      if(hat.type==='asa_loop'||hat.type==='robot_forever')hat.type=control==='simple'?'robot_forever':'asa_loop';
    }
    return saved;
  }
  const variables=new Map();
  function block(node,shadow=false){
    const result={type:node.type,id:node.id||uid()};
    if(node.fields&&Object.keys(node.fields).length)result.fields=clone(node.fields);
    if(['robot_line','robot_reflectance'].includes(node.type)&&result.fields)result.fields.INDEX=String(result.fields.INDEX??0);
    if(node.type==='asa_robot_joint_set'&&result.fields)result.fields.JOINT=String(result.fields.JOINT??1);
    if(variableTypes.has(node.type)&&typeof result.fields?.NAME==='string'){
      const name=result.fields.NAME,id='variable-'+name;
      variables.set(id,{id,name,type:''});result.fields.NAME={id,name,type:''};
    }
    const inputs={};for(const [key,value]of Object.entries(node.inputs||{}))inputs[key]={[literals.has(value.type)?'shadow':'block']:block(value,true)};
    const body=chain(node.body||[]),otherwise=chain(node.elseBody||[]);
    if(body)inputs.DO={block:body};if(otherwise)inputs.ELSE={block:otherwise};
    if(Object.keys(inputs).length)result.inputs=inputs;
    return result;
  }
  function chain(nodes){let result=null;for(let i=nodes.length-1;i>=0;i--){const current=block(nodes[i]);if(result)current.next={block:result};result=current;}return result;}
  const hats=[{type:control==='simple'?'robot_start':'asa_setup',id:uid(),x:30,y:30,inputs:{}},{type:control==='simple'?'robot_forever':'asa_loop',id:uid(),x:460,y:30,inputs:{}}];
  const setup=chain(program.setup||[]),loop=chain(program.loop||[]);if(setup)hats[0].inputs.DO={block:setup};if(loop)hats[1].inputs.DO={block:loop};
  return {blocks:{languageVersion:0,blocks:hats},...(variables.size?{variables:[...variables.values()]}:{})};
}

export function scratchStateToProgramV15(scratch) {
  const variableNames=new Map((scratch.variables||[]).map(v=>[v.id,v.name]));
  function expression(node,depth=0){
    if(!node||depth>40)throw Error('Слишком много вложенных блоков Scratch');
    const fields={};for(const [name,value]of Object.entries(node.fields||{}))fields[name]=value&&typeof value==='object'?String(value.name||variableNames.get(value.id)||value.id||'variable'):value;
    const inputs={};for(const [name,connection]of Object.entries(node.inputs||{})){if(name==='DO'||name==='ELSE')continue;const child=connection.block||connection.shadow;if(child)inputs[name]=expression(child,depth+1);}
    return {type:node.type,fields,inputs};
  }
  function chain(first,depth=0){
    if(depth>30)throw Error('Слишком много уровней программы Scratch');
    const nodes=[],seen=new Set();for(let current=first;current;current=current.next?.block){
      if(nodes.length>512||seen.has(current))throw Error('Неверная последовательность Scratch');seen.add(current);
      if(current.enabled===false||current.disabledReasons?.length)continue;
      const result=expression(current);result.id=current.id||uid();result.body=chain(current.inputs?.DO?.block,depth+1);result.elseBody=chain(current.inputs?.ELSE?.block,depth+1);nodes.push(result);
    }return nodes;
  }
  const result={version:2,setup:[],loop:[],scratch:clone(scratch)};
  const hats=(scratch.blocks?.blocks||[]).filter(block=>ROBOT_LIFECYCLE_TYPES_V16.includes(block.type)&&block.enabled!==false&&!block.disabledReasons?.length).sort((a,b)=>(a.y||0)-(b.y||0)||(a.x||0)-(b.x||0));
  for(const hat of hats)result[hat.type==='asa_setup'||hat.type==='robot_start'?'setup':'loop'].push(...chain(hat.inputs?.DO?.block));
  return result;
}

export function programContainsUnsupportedModuleV15(program){
  const supported=new Set(['asa_setup','asa_loop','asa_wait','asa_repeat','asa_forever','asa_if','asa_if_else','asa_while','asa_for','asa_builtin_led','asa_digital_write','asa_analog_write','asa_servo_write','asa_serial_print','asa_digital_read','asa_analog_read','asa_ultrasonic','asa_pulse_in','asa_millis','asa_servo_read','asa_serial_available','asa_serial_read','asa_number','asa_text','asa_pin','asa_pwm_pin','asa_analog_pin','asa_math_add','asa_math_minus','asa_math_multiply','asa_math_divide','asa_math_modulo','asa_compare_lt','asa_compare_gt','asa_compare_eq','asa_logic_and','asa_logic_or','asa_logic_not','asa_random','asa_map','asa_constrain','asa_abs','asa_level','asa_var_get','asa_var_set','asa_var_change','asa_comment','asa_robot_joint_set','asa_robot_gripper']);
  const found=new Set();function visit(value){if(!value||typeof value!=='object')return;if(ASA_ALL_BLOCK_DEFINITIONS[value.type]&&!supported.has(value.type))found.add(value.type);for(const [key,child]of Object.entries(value))if(key!=='scratch')visit(child);}
  visit(program);return [...found];
}
