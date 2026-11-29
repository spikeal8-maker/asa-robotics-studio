import { ROBOT_PRESET_SPRITES_V14, ROBOT_PRESET_SPRITE_GEOMETRY_V14 } from './robot-preset-sprites-v14.js';

let activeTurntable = null;

/** Cached views of the real CAD assembly. Only a hovered, visible card advances
 * frames; no extra WebGL context, geometry build or triangle loop is needed. */
export function createRobotPresetPreview(container, { component } = {}) {
  if (!container || !ROBOT_PRESET_SPRITES_V14[component?.id]) throw new Error('Неизвестная миниатюра робота');
  const geometry = ROBOT_PRESET_SPRITE_GEOMETRY_V14;
  const image = document.createElement('div');
  image.className = 'cu-ready-turntable';
  image.setAttribute('role', 'img');
  image.setAttribute('aria-label', component.label + ' — собранный робот, вращение при наведении');
  image.style.backgroundImage = `url("${ROBOT_PRESET_SPRITES_V14[component.id]}")`;
  image.style.backgroundSize = `${geometry.count * 100}% 100%`;
  container.appendChild(image);
  container.dataset.previewRenderer = 'cached-3d-frames';
  let active = true, visible = false, rotating = false, disposed = false;
  let current = 0, frame = 0, lastTime = 0;
  const paint = () => { image.style.backgroundPosition = `${current / (geometry.count - 1) * 100}% 0`; };
  const suspend = () => { if (frame) cancelAnimationFrame(frame); frame = 0; };
  const schedule = () => {
    if (!frame && !disposed && active && visible && rotating && !document.hidden) frame = requestAnimationFrame(tick);
  };
  function tick(now) {
    frame = 0;
    if (disposed || !active || !visible || !rotating || document.hidden) return;
    if (now - lastTime >= 100) { current = (current + 1) % geometry.count; lastTime = now; paint(); }
    schedule();
  }
  function resize() {
    if (disposed) return;
    const width = Math.min(container.clientWidth, container.clientHeight * geometry.width / geometry.height);
    image.style.width = Math.max(0, width) + 'px';
    image.style.height = Math.max(0, width * geometry.height / geometry.width) + 'px';
  }
  function setAutoRotate(value) {
    const next = !!value && !matchMedia('(prefers-reduced-motion:reduce)').matches;
    if (next && activeTurntable && activeTurntable !== api) activeTurntable.setAutoRotate(false);
    rotating = next;
    if (next) { activeTurntable = api; lastTime = performance.now(); schedule(); }
    else { if (activeTurntable === api) activeTurntable = null; suspend(); }
  }
  function setActive(value) {
    if (active === !!value) return;
    active = !!value;
    if (!active) setAutoRotate(false);
    else resize();
  }
  const onVisibility = () => { if (document.hidden) setAutoRotate(false); };
  document.addEventListener('visibilitychange', onVisibility);
  const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(container);
  const intersectionObserver = new IntersectionObserver(entries => {
    visible = entries[0]?.isIntersecting === true;
    if (!visible) setAutoRotate(false);
    else { resize(); schedule(); }
  }, { rootMargin: '0px' }); intersectionObserver.observe(container);
  const api = {
    setActive, setAutoRotate, resize,
    fit() { current = 0; paint(); },
    isActive: () => active && visible && !document.hidden,
    dispose() {
      if (disposed) return;
      disposed = true; setAutoRotate(false); suspend();
      resizeObserver.disconnect(); intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility); image.remove();
    },
  };
  paint(); resize(); return api;
}
