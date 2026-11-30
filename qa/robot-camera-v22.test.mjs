import test from 'node:test';
import assert from 'node:assert/strict';
import {createView} from '../src/scene.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {fakeDom} from './dom-harness-v16.mjs';

const distance=(a,b)=>Math.hypot(...a.map((value,index)=>value-b[index]));
const nearVector=(a,b,tolerance=1e-7)=>assert.ok(distance(a,b)<tolerance,JSON.stringify({a,b,tolerance}));
const radius=stats=>distance(stats.cameraPosition,stats.cameraTarget);

// Only the DOM and canvas boundary is substituted. The real scene, raycasting,
// part callbacks and installed Three.js OrbitControls execute unchanged.
function fixture(){
  const dom=fakeDom(),options=new WeakMap(),selected=[],moves=[];
  const add=dom.Node.prototype.addEventListener;
  dom.Node.prototype.addEventListener=function(type,listener,option){
    add.call(this,type,listener);let registered=options.get(this);if(!registered){registered=new Map();options.set(this,registered);}
    registered.set(listener,option===true||option?.capture===true);
  };
  dom.Node.prototype.querySelector=function(selector){
    if(!this.innerHTML)return null;this.queried??=new Map();if(!this.queried.has(selector))this.queried.set(selector,new dom.Node());return this.queried.get(selector);
  };
  dom.Node.prototype.querySelectorAll=function(selector){return this.innerHTML&&selector==='button'?[this.querySelector('button:first'),this.querySelector('button:last')]:[];};
  const state={robot:robotPresetConfig('user'),field:{width:2.4,depth:2.4},objects:[],lines:[],view:{},selected:null,sim:{x:0,y:0,z:0,yaw:0,running:false}};
  const host=new dom.Node();
  const view=createView(host,{kind:'robot',state,onSelect:value=>selected.push(value),onPartMove:value=>moves.push(value)});
  const canvas=host.children[0];
  dom.step();
  function emit(type,values={}){
    let stopped=false,prevented=false;
    const event={type,pointerId:1,pointerType:'mouse',button:0,clientX:140,clientY:110,pageX:140,pageY:110,preventDefault(){prevented=true;},stopPropagation(){stopped=true;},...values};
    for(const target of [canvas,dom.doc]){
      const listeners=[...(target.events.get(type)||[])];
      for(const capture of [true,false]){
        if(stopped)break;
        for(const listener of listeners)if(!!options.get(target)?.get(listener)===capture)listener(event);
      }
      if(stopped)break;
    }
    return {prevented};
  }
  const drag=(button,modifiers={})=>{
    emit('pointerdown',{button,...modifiers});
    emit('pointermove',{button,clientX:175,pageX:175,clientY:126,pageY:126,...modifiers});
    emit('pointerup',{button,clientX:175,pageX:175,clientY:126,pageY:126,...modifiers});
  };
  return {dom,state,host,view,canvas,selected,moves,emit,drag,dispose(){view.dispose();dom.restore();}};
}

test('right drag orbits the actual robot view without panning its target or changing the assembly',()=>{
  const h=fixture();try{
    const before=h.view.getRenderStats(),authored=JSON.stringify(h.state.robot);h.drag(2);const after=h.view.getRenderStats();
    assert.ok(distance(before.cameraPosition,after.cameraPosition)>.01,'right drag must rotate the camera');
    nearVector(before.cameraTarget,after.cameraTarget);
    assert.ok(Math.abs(radius(before)-radius(after))<1e-7,'orbit preserves distance');
    assert.equal(JSON.stringify(h.state.robot),authored);assert.equal(h.selected.length,0);assert.equal(h.moves.length,0);
    assert.equal(h.emit('contextmenu').prevented,true);
  }finally{h.dispose();}
});

test('left selection and actual part dragging preserve the robot camera',()=>{
  const h=fixture();try{
    const perspective=h.view.getRenderStats();h.drag(0);
    nearVector(h.view.getRenderStats().cameraPosition,perspective.cameraPosition);nearVector(h.view.getRenderStats().cameraTarget,perspective.cameraTarget);
    h.view.setCamera('top');h.dom.step();const initial=h.view.getRenderStats();
    let point=null;
    for(let y=65;y<=155&&!point;y+=10)for(let x=100;x<=180&&!point;x+=10){
      h.selected.length=0;h.emit('pointerdown',{clientX:x,pageX:x,clientY:y,pageY:y});h.emit('pointerup',{clientX:x,pageX:x,clientY:y,pageY:y});
      if(['controller','breadboard','battery','sensor'].includes(h.selected.at(-1)?.id))point={x,y};
    }
    assert.ok(point,'a left click must select an actual visible movable part');
    h.drag(0);nearVector(h.view.getRenderStats().cameraPosition,initial.cameraPosition);nearVector(h.view.getRenderStats().cameraTarget,initial.cameraTarget);
    h.view.setTool('move-part');
    h.emit('pointerdown',{clientX:point.x,pageX:point.x,clientY:point.y,pageY:point.y});
    h.emit('pointermove',{clientX:point.x+20,pageX:point.x+20,clientY:point.y+8,pageY:point.y+8});
    h.emit('pointerup',{clientX:point.x+20,pageX:point.x+20,clientY:point.y+8,pageY:point.y+8});
    assert.deepEqual(h.moves.map(move=>move.phase),['start','change','end']);
    assert.ok(Math.hypot(h.moves[1].x-h.moves[0].x,h.moves[1].z-h.moves[0].z)>.001,'the real ray-plane drag changes part coordinates');
    nearVector(h.view.getRenderStats().cameraPosition,initial.cameraPosition);nearVector(h.view.getRenderStats().cameraTarget,initial.cameraTarget);
    h.view.setCamera('perspective');h.dom.step();const released=h.view.getRenderStats();h.drag(2);
    assert.ok(distance(h.view.getRenderStats().cameraPosition,released.cameraPosition)>.001,'right orbit remains available after part release');
  }finally{h.dispose();}
});

test('middle drag and Shift-right drag pan, while the mouse wheel still zooms',()=>{
  const h=fixture();try{
    for(const [button,modifiers]of [[1,{}],[2,{shiftKey:true}]]){
      h.view.setCamera('perspective');h.dom.step();const before=h.view.getRenderStats();h.drag(button,modifiers);const after=h.view.getRenderStats();
      assert.ok(distance(before.cameraTarget,after.cameraTarget)>.001,'pan changes the target');
      nearVector(after.cameraPosition.map((v,i)=>v-before.cameraPosition[i]),after.cameraTarget.map((v,i)=>v-before.cameraTarget[i]));
    }
    h.view.setCamera('perspective');h.dom.step();const before=h.view.getRenderStats();h.emit('wheel',{deltaY:-100,deltaMode:0});const after=h.view.getRenderStats();
    assert.ok(radius(after)<radius(before));nearVector(before.cameraTarget,after.cameraTarget);
  }finally{h.dispose();}
});

test('touch orbit and two-finger dolly remain available, and camera-only mode permits left orbit',()=>{
  const h=fixture();try{
    const before=h.view.getRenderStats();h.drag(0,{pointerType:'touch'});const after=h.view.getRenderStats();
    assert.ok(distance(before.cameraPosition,after.cameraPosition)>.001);nearVector(before.cameraTarget,after.cameraTarget);
    h.view.setCamera('perspective');h.dom.step();const beforePinch=h.view.getRenderStats();
    h.emit('pointerdown',{pointerType:'touch',pointerId:11,clientX:100,pageX:100});
    h.emit('pointerdown',{pointerType:'touch',pointerId:12,clientX:180,pageX:180});
    h.emit('pointermove',{pointerType:'touch',pointerId:12,clientX:205,pageX:205});
    h.emit('pointerup',{pointerType:'touch',pointerId:12,clientX:205,pageX:205});
    h.emit('pointerup',{pointerType:'touch',pointerId:11,clientX:100,pageX:100});
    assert.ok(Math.abs(radius(h.view.getRenderStats())-radius(beforePinch))>.001);
    h.view.setCamera('perspective');h.dom.step();h.view.setTool('camera');const cameraMode=h.view.getRenderStats();h.drag(0);
    assert.ok(distance(h.view.getRenderStats().cameraPosition,cameraMode.cameraPosition)>.001);
    h.view.setTool('select');h.view.setCamera('perspective');h.dom.step();const selecting=h.view.getRenderStats();h.drag(0);nearVector(h.view.getRenderStats().cameraPosition,selecting.cameraPosition);
  }finally{h.dispose();}
});

test('disposing the robot view removes its gesture listeners',()=>{
  const h=fixture();try{
    h.emit('pointerdown',{button:2});h.view.dispose();const before=h.view.getRenderStats();
    h.emit('pointermove',{button:2,clientX:200,pageX:200});h.emit('pointerup',{button:2});h.emit('wheel',{deltaY:-100,deltaMode:0});
    assert.deepEqual(h.view.getRenderStats(),before);assert.equal(h.dom.doc.events.get('pointermove')?.size||0,0);
  }finally{h.dispose();}
});
