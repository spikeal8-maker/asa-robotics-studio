import {MANIPULATOR_PRESETS,createManipulatorConfig,createManipulatorModel} from './manipulator-v15.js';
import {createComponentPreview} from './component-preview.js';

export function manipulatorPresetComponentV23(id){
 const preset=MANIPULATOR_PRESETS.find(p=>p.id===id);
 return preset?{id:preset.id,presetId:preset.id,type:'manipulator-preset',label:preset.label,kind:preset.kind,profile:preset.profile}:null;
}

/** Use the same solid geometry and default joint pose as the actual robot.
 * Cosmetic cable segments are omitted from small cards; no joints, tools or
 * mounting surfaces are substituted with a drawing or flattened image. */
export function buildManipulatorPresetModelV23(component){
 const preset=MANIPULATOR_PRESETS.find(p=>p.id===(component?.presetId||component?.id));
 if(!preset)throw new Error('Неизвестная сборка манипулятора');
 return createManipulatorModel({manipulator:createManipulatorConfig(preset.id)},false,{decorative:false}).group;
}

/** The shared miniature renderer uses a CPU depth buffer and does no work
 * when inactive, clipped or in a hidden document. No WebGL context per card. */
export function createManipulatorPresetPreviewV23(container,{component}={}){
 const preview=createComponentPreview(container,{component,mini:true,modelFactory:buildManipulatorPresetModelV23});
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');
 let disposed=false;
 const onMotionChange=()=>{if(reduced.matches)preview.setAutoRotate(false);};
 reduced.addEventListener?.('change',onMotionChange);
 return {...preview,
  setAutoRotate(value){if(!disposed)preview.setAutoRotate(!!value&&!reduced.matches);},
  dispose(){if(disposed)return;disposed=true;reduced.removeEventListener?.('change',onMotionChange);preview.dispose();}
 };
}
