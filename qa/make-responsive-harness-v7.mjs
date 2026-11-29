import { writeFile } from 'node:fs/promises';

const html=`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ASA · проверка экранов</title>
<style>body{margin:0;background:#e4e8f0;color:#263149;font:14px Arial}header{display:flex;align-items:center;gap:12px;padding:8px 12px;background:white;position:sticky;top:0;z-index:2}select,button{font:inherit;padding:5px 9px}main{padding:12px;display:flex;justify-content:flex-start;align-items:flex-start}iframe{border:1px solid #aab3c4;box-shadow:0 5px 24px #27385020;background:white;flex-shrink:0}pre{margin:0;padding:12px;font-size:12px;white-space:pre-wrap}</style>
<header><strong>Экран</strong><select aria-label="Размер тестового экрана"><option>320×568</option><option>360×800</option><option selected>390×844</option><option>430×932</option><option>768×1024</option><option>844×390</option><option>1024×768</option></select><button id="audit">Проверить размеры</button><output id="summary"></output></header>
<main><iframe title="Мобильная лаборатория" src="index.html" width="390" height="844"></iframe></main><pre id="report"></pre>
<script>
const frame=document.querySelector('iframe'),sel=document.querySelector('select');
sel.addEventListener('change',()=>{const [w,h]=sel.value.split('×').map(Number);frame.width=w;frame.height=h;document.querySelector('#summary').textContent=w+' × '+h;});
document.querySelector('#audit').addEventListener('click',()=>{const w=frame.contentWindow,d=frame.contentDocument;const box=s=>{const e=d.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,display:w.getComputedStyle(e).display,overflowX:w.getComputedStyle(e).overflowX,scrollWidth:e.scrollWidth,clientWidth:e.clientWidth};};
const result={viewport:{width:w.innerWidth,height:w.innerHeight},pageWidth:d.documentElement.scrollWidth,bodyWidth:d.body.scrollWidth,observer:box('.observation'),header:box('.header'),workspace:box('#workspace'),scene:box('.main-panel'),catalog:box('#inspector'),cards:box('.component-grid'),detail:box('.part-detail-panel'),canvases:[...d.querySelectorAll('canvas')].map(c=>({width:c.clientWidth,height:c.clientHeight}))};document.querySelector('#report').textContent=JSON.stringify(result,null,2);document.querySelector('#summary').textContent=result.pageWidth<=w.innerWidth?'Без выхода за ширину':'Выход за ширину';});
</script></html>`;
await writeFile('dist/__qa-responsive-v7.html',html);
console.log('Created temporary responsive harness: dist/__qa-responsive-v7.html');
