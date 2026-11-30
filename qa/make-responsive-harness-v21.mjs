import { mkdir, writeFile } from 'node:fs/promises';

const html = `<!doctype html>
<html lang="ru">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ASA v21 · проверка экранов</title>
<style>
body{margin:0;background:#e4e8f0;color:#263149;font:14px Arial,sans-serif}
header{display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:8px 12px;background:#fff;position:sticky;top:0;z-index:2}
select,button{font:inherit;padding:5px 9px}main{padding:12px;display:flex;align-items:flex-start}
iframe{border:1px solid #aab3c4;box-shadow:0 5px 24px #27385020;background:#fff;flex:none}
pre{margin:0;padding:12px;font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}
</style></head>
<body>
<header><label for="viewport-select">Экран</label><select id="viewport-select" aria-label="Размер тестового экрана"><option value="320×568">320×568</option><option value="390×844" selected>390×844</option><option value="844×390">844×390</option><option value="768×1024">768×1024</option><option value="1280×800">1280×800</option></select><button id="audit" type="button">Проверить размеры</button><output id="summary" aria-live="polite">390 × 844</output></header>
<main><iframe id="app-frame" title="Лаборатория ASA v21" src="/" width="390" height="844"></iframe></main>
<pre id="report" aria-label="Отчёт размеров"></pre>
<script>
const frame=document.getElementById('app-frame'),select=document.getElementById('viewport-select'),summary=document.getElementById('summary');
select.addEventListener('change',()=>{const [width,height]=select.value.split('×').map(Number);frame.width=width;frame.height=height;summary.textContent=width+' × '+height;document.getElementById('report').textContent='';});
document.getElementById('audit').addEventListener('click',()=>{
 try{
  const w=frame.contentWindow,d=frame.contentDocument;
  const box=selector=>{const el=d.querySelector(selector);if(!el)return null;const r=el.getBoundingClientRect(),s=w.getComputedStyle(el);return {x:r.x,y:r.y,width:r.width,height:r.height,display:s.display,overflowX:s.overflowX,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};};
  const result={viewport:{width:w.innerWidth,height:w.innerHeight},pageWidth:d.documentElement.scrollWidth,bodyWidth:d.body.scrollWidth,observer:box('.observation'),header:box('.header'),workspace:box('#workspace'),scene:box('.main-panel'),catalog:box('#inspector'),cards:box('.fu-card-grid')||box('.cu-card-grid'),detail:box('.fu-detail-panel')||box('.cu-detail-panel'),fieldTabs:box('.fu-tabs'),fieldTools:box('.fu-catalog-tools'),preset:box('.fu-preset-head'),presetThumbnail:box('.fu-preset-thumb'),materialCell:box('.fu-material-cell'),sizeRow:box('.fu-size-grid.with-material'),sizeColumns:d.querySelector('.fu-size-grid.with-material')?w.getComputedStyle(d.querySelector('.fu-size-grid.with-material')).gridTemplateColumns:null,imageSection:box('.fu-image-section'),trackImageScroll:box('.fu-track-image-scroll'),colorTrigger:box('.fu-swatch-button'),colorPalette:box('.fu-palette-popup'),armSensors:box('.arm-sensors-v21'),imageDimensions:box('.fu-image-dimensions'),imageActions:box('.fu-image-actions'),gallery:box('.fm-dialog'),galleryImages:d.querySelectorAll('.fm-field-image svg').length,fileActions:box('.fu-file-actions'),trackOptions:box('.fu-track-palette'),courseWidth:box('.fu-course-width'),drawingOptions:box('.fu-drawing-panel'),robotPresets:box('.cu-ready-robots'),programMode:box('.ps-representation'),programBody:box('.ps-body'),learning:box('.ps-learning'),learningCode:box('.ps-learning-code'),galleryGrid:box('.fm-field-grid'),rotationDial:box('.fu-angle-dial'),rotationDialog:box('.fu-rotation-dialog'),programWorkspace:box('.ps-scratch'),programToolbar:box('.ps-toolbar'),programActions:box('.ps-source-actions'),programPalette:box('.ps-categories'),programCode:box('.ps-source'),programCategories:box('.ps-categories'),programFlyout:box('.blocklyFlyout'),programReference:box('.ps-reference'),programText:box('.ps-source textarea'),robotPose:box('.fu-robot-pose'),robotChoices:box('.robot-ready-choices'),armControls:box('.arm-inspector'),armTools:box('.arm-tool-picker'),armJoints:box('.arm-joints'),programStacks:[...d.querySelectorAll('.pv-stack')].map(e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};}),toolbar:box('#toolbar'),results:box('[data-course-results]'),run:box('[data-action=play]'),inputControls:box('.studio-input-controls-v21'),inputBody:box('.studio-input-body'),drawingObserver:box('.drawing-observer-v21'),servoControl:box('.fu-servo-mobile'),freeObjectColorInputs:d.querySelectorAll('.fu-detail-panel input[type="color"]').length,sizeCells:[...d.querySelectorAll('.fu-size-grid.with-material > label')].map(e=>{const r=e.getBoundingClientRect();return {label:e.textContent.trim(),x:r.x,y:r.y,width:r.width,height:r.height};}),canvases:[...d.querySelectorAll('canvas')].map(c=>({width:c.clientWidth,height:c.clientHeight}))};
  document.getElementById('report').textContent=JSON.stringify(result,null,2);summary.textContent=result.pageWidth<=w.innerWidth?'Без выхода за ширину':'Выход за ширину';
 }catch(error){summary.textContent='Страница ещё не готова';document.getElementById('report').textContent=error.message;}
});
</script></body></html>`;

await mkdir(new URL('../dist/', import.meta.url), { recursive: true });
await writeFile(new URL('../dist/__qa-responsive-v21.html', import.meta.url), html);
console.log('Created responsive harness: /__qa-responsive-v21.html');
