import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CanvasSceneRenderer } from './canvas-renderer.js';
import { buildComponentModel } from './robot-model.js';
import { getComponent } from './catalog.js';
import { addModelEdges, updateModelEdges } from './model-edges.js';

let activeAutoPreview = null;
const fieldPreviewCategories = new Set(['balls', 'props', 'structures', 'books', 'tracks', 'zones']);

/** Miniature balls use a compressed diameter scale: smaller balls remain
 * readable without all six sizes appearing identical. Physical geometry and
 * full-size inspection are unchanged. Foam cubes retain their shared scale. */
export function previewFramingRadius(component, geometryRadius, mini = false) {
  if (mini && component?.type === 'ball') {
    const r=Number(component.radius);
    if(!Number.isFinite(r)||r<=0)return Math.max(.024,geometryRadius*.72);
    const scale=r<=.035?.63+.18*THREE.MathUtils.clamp((r-.02)/.015,0,1):r<=.11?.81+.10*THREE.MathUtils.clamp((r-.035)/.075,0,1):.91+.09*THREE.MathUtils.clamp((r-.11)/.011,0,1);
    return Math.max(.024,geometryRadius*.72/scale);
  }
  if (mini && component?.type === 'block' && component?.material === 'foam' && /^foam-(20|30|50)$/.test(component.variantId || component.id || '')) return Math.max(.044, geometryRadius);
  if (mini && component?.type === 'robot-preset') return .185;
  return Math.max(.002, geometryRadius);
}

export function componentSolidBoundsV21(model){
  const bounds=new THREE.Box3();model.updateWorldMatrix(true,true);
  model.traverse(node=>{
    if(!node.isMesh||node.name==='contact-shadow'||node.userData.noPick||node.material?.isShadowMaterial)return;
    for(let parent=node;parent;parent=parent.parent)if(!parent.visible)return;
    if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();
    if(node.geometry.boundingBox)bounds.union(node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld));
  });return bounds;
}

function disposeModel(model) {
  if (!model) return;
  const geometries = new Set(), materials = new Set(), textures = new Set();
  model.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : object.material ? [object.material] : []) {
      materials.add(material);
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'alphaMap', 'bumpMap']) if (material[key]) textures.add(material[key]);
    }
  });
  geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose());
}

/**
 * A real, isolated view of one catalogue component. Small cards share no WebGL
 * contexts and rasterize only while visible, after a change, or during hover.
 * The large inspector uses the same geometry and supports orbit/zoom/bottom view.
 */
export function createComponentPreview(container, { component, interactive = false, autoRotate = false, mini = false, modelFactory = buildComponentModel } = {}) {
  if (!container) throw new Error('A preview container is required');
  let disposed = false, active = true, visible = true, contextLost = false, needsResize = true, dirty = true, frame = 0, rotating = false, lastTime = 0, lastRender = 0;
  let model = null, selected = null, radius = .05, distance = .25, preset = 'iso', previousSize = null;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(mini ? '#f6f8fc' : '#f0f3f9');
  const pivot = new THREE.Group(); scene.add(pivot);
  const camera = new THREE.PerspectiveCamera(32, 1, .0001, 20);
  scene.add(new THREE.HemisphereLight('#ffffff', '#bac4d2', 2.0));
  const key = new THREE.DirectionalLight('#fffaf3', 2.5); key.position.set(2, 3, 2); scene.add(key);
  const fill = new THREE.DirectionalLight('#e3ebf7', 1.0); fill.position.set(-2, 1, -2); scene.add(fill);
  let renderer;
  if (!mini) {
    try {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' });
      if (context) renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, alpha: false, powerPreference: 'low-power' });
    } catch { renderer = null; }
  }
  if (!renderer) renderer = new CanvasSceneRenderer({ mini, maxPixels: mini ? 80000 : 340000 });
  // Small catalogue cards need antialiasing even on a 1x screen. The software
  // pixel budget still caps large cards, and only the hovered card animates.
  renderer.setPixelRatio(mini ? 2 : Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  container.dataset.previewRenderer = renderer.isSoftwareRenderer ? 'depth-buffer' : 'webgl2';
  const canvas = renderer.domElement;
  canvas.className = 'component-preview-canvas';
  canvas.style.cssText = `display:block;width:100%;height:100%;outline:none;${interactive ? 'touch-action:none;cursor:grab;' : 'pointer-events:none;'}`;
  canvas.setAttribute('role', 'img');
  if (interactive) canvas.tabIndex = 0;
  container.appendChild(canvas);
  const controls = interactive ? new OrbitControls(camera, canvas) : null;
  if (controls) {
    controls.enableDamping = true; controls.dampingFactor = .13;
    controls.enablePan = false; controls.rotateSpeed = .65; controls.zoomSpeed = .65;
    controls.minPolarAngle = .001; controls.maxPolarAngle = Math.PI - .001;
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  }

  function schedule() { if (!disposed && !frame && active && visible && !contextLost && !document.hidden) frame = requestAnimationFrame(render); }
  function invalidate() { dirty = true; schedule(); }
  function fitDistance() {
    const halfVertical=THREE.MathUtils.degToRad(camera.fov/2),halfHorizontal=Math.atan(Math.tan(halfVertical)*Math.max(.2,camera.aspect));
    const padding=mini&&(selected?.type==='ball'||fieldPreviewCategories.has(selected?.category))?1.06:1.15;
    return previewFramingRadius(selected,radius,mini)/Math.sin(Math.min(halfVertical,halfHorizontal))*padding;
  }
  function frameCamera(name = preset) {
    preset = name;
    const damping = controls?.enableDamping;
    if (controls) { controls.enableDamping = false; controls.update(); }
    distance = fitDistance();
    camera.near = Math.max(.00001, radius / 50); camera.far = Math.max(2, distance + radius * 30); camera.updateProjectionMatrix();
    const frontZ = (selected?.type === 'robot-preset' || ['sensor-hcsr04', 'sensor-ping3'].includes(selected?.id)) ? -1 : 1;
    const direction = name === 'front' ? [0, .05, frontZ] : name === 'top' ? [0, 1, .0001] : name === 'bottom' ? [0, -1, .0001] : name === 'side' ? [1, .05, 0] : [1.25, .9, 1.4 * frontZ];
    camera.position.copy(new THREE.Vector3(...direction).normalize().multiplyScalar(distance)); camera.lookAt(0, 0, 0);
    if (controls) { controls.target.set(0, 0, 0); controls.minDistance = radius * 1.25; controls.maxDistance = distance * 4; controls.update(); controls.enableDamping = damping; }
    invalidate();
  }
  function resize() {
    if(disposed)return;
    // The backing store changes only immediately before its replacement frame.
    // This also restarts a preview whose last frame saw a collapsed container.
    needsResize=true;invalidate();
  }
  function applyViewport() {
    const w=container.clientWidth,h=container.clientHeight;
    if(w<2||h<2)return false;
    needsResize=false;
    if(previousSize?.width===w&&previousSize?.height===h)return false;
    if(!renderer.isSoftwareRenderer)renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5,Math.sqrt(900000/(w*h))));
    renderer.setSize(w,h,false);camera.aspect=w/h;
    const oldDistance=distance;distance=fitDistance();camera.position.multiplyScalar(distance/oldDistance);
    camera.far=Math.max(2,distance+radius*30);camera.updateProjectionMatrix();
    if(controls){controls.maxDistance=distance*4;controls.update();}
    previousSize={width:w,height:h};dirty=true;return true;
  }
  function setComponent(value) {
    selected = typeof value === 'string' ? getComponent(value) : value;
    scene.background = new THREE.Color(selected?.type?.startsWith('track-') && selected.inverted ? '#526074' : '#f6f8fc');
    if (model) { pivot.remove(model); disposeModel(model); }
    model = selected ? addModelEdges(modelFactory(selected), { opacity: mini ? .76 : .8 }) : null;
    if (model) {
      const box = componentSolidBoundsV21(model), size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
      if (![size.x, size.y, size.z].every(Number.isFinite) || size.length() <= 0) throw new Error('Component geometry has no finite bounds');
      model.position.sub(center); pivot.add(model); radius = Math.max(.002, size.length() / 2);
    } else radius = .03;
    pivot.rotation.set(0, 0, 0);
    canvas.setAttribute('aria-label', `${selected?.label || selected?.name || 'Деталь'} — настоящая 3D-геометрия${interactive ? '. Потяните для вращения, прокрутите для масштаба.' : '.'}`);
    frameCamera('iso');
  }
  function setAutoRotate(value) {
    const next = !!value;
    if (next && activeAutoPreview && activeAutoPreview !== api) activeAutoPreview.setAutoRotate(false);
    rotating = next;
    if (next) activeAutoPreview = api;
    else if (activeAutoPreview === api) activeAutoPreview = null;
    lastTime = performance.now(); invalidate();
  }
  function setView(name) { pivot.rotation.set(0, 0, 0); frameCamera(['front', 'top', 'bottom', 'side'].includes(name) ? name : 'iso'); }
  function render(now) {
    frame = 0;
    if (disposed || !active || !visible || contextLost || document.hidden || container.clientWidth < 2 || container.clientHeight < 2) return;
    const resized=needsResize?applyViewport():false;
    const dt = lastTime ? Math.min((now - lastTime) / 1000, .1) : 0; lastTime = now;
    if (rotating) { pivot.rotation.y += dt * .8; if(selected?.type==='can'){pivot.rotation.x+=dt*.45;pivot.rotation.z=Math.sin(pivot.rotation.y*.65)*.18;} dirty = true; }
    const changing = controls?.update(); if (changing) dirty = true;
    const interval = renderer.isSoftwareRenderer ? (mini ? 55 : 40) : 16;
    if (dirty && (resized || now - lastRender >= interval)) { if (model) updateModelEdges(model, camera); renderer.render(scene, camera); lastRender = now; dirty = false; }
    if (rotating || changing || dirty) schedule();
  }
  const onControlsChange = () => invalidate();
  const onControlsStart = () => { canvas.style.cursor = 'grabbing'; setAutoRotate(false); };
  const onControlsEnd = () => { canvas.style.cursor = 'grab'; invalidate(); };
  controls?.addEventListener('change', onControlsChange); controls?.addEventListener('start', onControlsStart); controls?.addEventListener('end', onControlsEnd);
  const noContext = e => { if (interactive) e.preventDefault(); }; canvas.addEventListener('contextmenu', noContext);
  const onKey = e => {
    if (!interactive || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Home') { setView('iso'); return; }
    setAutoRotate(false);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') pivot.rotation.y += e.key === 'ArrowLeft' ? -.18 : .18;
    else pivot.rotation.x += e.key === 'ArrowUp' ? -.18 : .18;
    invalidate();
  }; canvas.addEventListener('keydown', onKey);
  const suspend=()=>{if(frame)cancelAnimationFrame(frame);frame=0;};
  const setActive=value=>{
    const next=!!value;if(next===active)return;
    active=next;
    if(!active){setAutoRotate(false);suspend();return;}
    // A parent may be visible while this card is clipped by its scroll area.
    // Only the intersection observer decides visibility; activation cannot
    // override it or reset an unchanged preview's camera every frame.
    resize();lastTime=performance.now();invalidate();
  };
  const onVisibility = () => { if (!document.hidden) { lastTime = performance.now(); invalidate(); }else suspend(); }; document.addEventListener('visibilitychange', onVisibility);
  const onContextLost=event=>{event.preventDefault();contextLost=true;suspend();};
  const onContextRestored=()=>{contextLost=false;needsResize=true;invalidate();};
  canvas.addEventListener('webglcontextlost',onContextLost);canvas.addEventListener('webglcontextrestored',onContextRestored);
  const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(container);
  const intersectionObserver = new IntersectionObserver(entries => { visible = entries[0]?.isIntersecting !== false; if (visible) { lastTime = performance.now(); resize();invalidate(); }else { setAutoRotate(false); suspend(); } }, { rootMargin: '0px' }); intersectionObserver.observe(container);
  const api = {
    setComponent, setAutoRotate, setView, setActive, isActive:()=>active&&visible&&!document.hidden,
    getRenderStats:()=>({rotation:[pivot.rotation.x,pivot.rotation.y,pivot.rotation.z],radius,framingRadius:previewFramingRadius(selected,radius,mini),distance}),
    fit: () => frameCamera(preset), resize,
    zoom(amount) {
      const nextDistance = Math.max(radius * 1.25, Math.min(distance * 4, camera.position.length() * (amount > 0 ? .82 : 1.22)));
      camera.position.setLength(nextDistance); controls?.update(); invalidate();
    },
    dispose() {
      if (disposed) return; disposed = true; cancelAnimationFrame(frame);
      if (activeAutoPreview === api) activeAutoPreview = null;
      resizeObserver.disconnect(); intersectionObserver.disconnect(); document.removeEventListener('visibilitychange', onVisibility);
      controls?.removeEventListener('change', onControlsChange); controls?.removeEventListener('start', onControlsStart); controls?.removeEventListener('end', onControlsEnd); controls?.dispose();
      canvas.removeEventListener('webglcontextlost',onContextLost);canvas.removeEventListener('webglcontextrestored',onContextRestored);
      canvas.removeEventListener('contextmenu', noContext); canvas.removeEventListener('keydown', onKey);
      disposeModel(model); renderer.dispose(); renderer.forceContextLoss?.(); canvas.remove();
    }
  };
  setComponent(component); resize(); if (autoRotate) setAutoRotate(true); else schedule();
  return api;
}
