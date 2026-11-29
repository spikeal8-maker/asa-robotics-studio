import * as THREE from 'three';
import { add18650Labels, flatPrintedLabel } from './component-labels-v5.js';
import { buildV6DetailedComponent, applyPreparedBatteryHousingV7 } from './parts-v6.js';

/** A display palette with a readable, matte graphite instead of crushed black.
 * The source CAD colours remain recorded in assets; no source geometry changes.
 * Called once on each independent model so disposal never crosses previews.
 */
export function applyReadableComponentMaterials(root, spec = {}) {
  const seen = new Set(), srgb = new THREE.Color();
  root.traverse(object => {
    if (!object.isMesh || object.userData.printedLabel) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material?.color || seen.has(material) || material.userData.readableV6) continue;
      seen.add(material); material.userData.readableV6 = true;
      const original = `#${material.color.getHexString()}`;
      material.userData.sourceColor = original;
      material.color.getRGB(srgb, THREE.SRGBColorSpace);
      const luminance = srgb.r * .2126 + srgb.g * .7152 + srgb.b * .0722;
      if (luminance < .46 && !spec.id?.startsWith('wheel-')) {
        // Retain the source hue and relative contrast. The small additive lift
        // is in display sRGB, then Three converts it back to working linear RGB.
        const target = .47 + luminance * .15, lift = target - luminance;
        material.color.setRGB(Math.min(1, srgb.r + lift), Math.min(1, srgb.g + lift), Math.min(1, srgb.b + lift), THREE.SRGBColorSpace);
        material.roughness = .64; material.metalness = Math.min(material.metalness || 0, .12);
      }
      if (spec.id === 'controller-uno' && original === '#138891') material.color.set('#249da6');
      if (spec.id === 'driver-l298n' && original === '#b84b42') material.color.set('#ce6256');
      if (spec.id === 'motor-tt' && original === '#fff985') material.color.set('#f1ca42');
      if (['chassis-asa-plate','topPlate-asa'].includes(spec.id)) material.color.set('#f3f5f5');
      // Reflective CAD metal without an environment map should still show the
      // USB shield, contacts and edge radii in the studio's diffuse illumination.
      if (material.isMeshStandardMaterial) { material.metalness = Math.min(material.metalness || 0, .35); material.roughness = Math.max(material.roughness || .5, .42); }
      material.needsUpdate = true;
    }
  });
  return root;
}

export function addComponentDetails(root, spec = {}) {
  applyPreparedBatteryHousingV7(root,spec);
  if (spec.id === 'battery-2x18650') add18650Labels(root);
  if (spec.id === 'controller-uno' && !root.userData.displayUnoLabel) {
    // Added display identification, not a claim that the source CAD includes
    // the factory silkscreen. 152 rays verified this rectangle is bare PCB.
    const label=flatPrintedLabel('UNO R3',.019,.004,'#eefaf7');
    label.rotation.x=-Math.PI/2;label.position.set(-.010,.00434,-.017);
    root.add(label);root.userData.displayUnoLabel=true;
  }
  return root;
}

// Authored display models. These are deliberately identified as dimensioned
// reference geometry in catalog.js, never as imported or manufacturer CAD.
const mat = (color, metalness = 0, roughness = .62) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
function box(g, w, h, d, color, x = 0, y = 0, z = 0, metalness = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, metalness));
  m.position.set(x, y, z); g.add(m); return m;
}
function cylinder(g, radius, length, color, x, y, z, axis = 'Y', metalness = .55, segments = 40) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, segments), mat(color, metalness, .42));
  if (axis === 'Z') m.rotation.x = Math.PI / 2;
  if (axis === 'X') m.rotation.z = Math.PI / 2;
  m.position.set(x, y, z); g.add(m); return m;
}
function slab(g, width, depth, height, color, holes = []) {
  const s = new THREE.Shape();
  s.moveTo(-width / 2, -depth / 2); s.lineTo(width / 2, -depth / 2);
  s.lineTo(width / 2, depth / 2); s.lineTo(-width / 2, depth / 2); s.closePath();
  for (const [x, z, radius] of holes) { const h = new THREE.Path(); h.absarc(x, -z, radius, 0, Math.PI * 2, true); s.holes.push(h); }
  const geo = new THREE.ExtrudeGeometry(s, { depth: height, bevelEnabled: false, curveSegments: 24 });
  geo.rotateX(-Math.PI / 2); const mesh = new THREE.Mesh(geo, mat(color)); g.add(mesh); return mesh;
}
function wire(g, points, color, radius = .00065) {
  const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const m = new THREE.Mesh(new THREE.TubeGeometry(path, 20, radius, 6, false), mat(color)); g.add(m); return m;
}
function spring(g, x, y, z, sign) {
  const points = [];
  for (let i = 0; i <= 72; i++) { const t = i / 72, a = t * Math.PI * 8; points.push([x + Math.cos(a) * .0026, y + Math.sin(a) * .0026, z + sign * t * .003]); }
  wire(g, points, '#bfc6cc', .0003);
}
function aaHolder(spec) {
  const g = new THREE.Group(), count = spec.count || 4, width = spec.width, depth = spec.depth;
  const black = '#252a32', wall = .0013, cellRadius = .00705, centerY = .0087;
  slab(g, width, depth, .0004, black, [[0, -.017, .0016], [0, .017, .0016]]);
  const topFloor=slab(g,width,depth,.0011,black,[[0,-.017,.0019],[0,.017,.0019]]);topFloor.position.y=.0004;
  // Real tapered recesses: no divider or painted disk fills the mounting bore.
  // The 90-degree conical seat meets the M2 head Ø3.8→Ø2.0 × 0.9 mm.
  // Its top lies at floor Y=1.5 mm, below the cells' Y=1.65 mm envelope.
  for(const z of[-.017,.017]){const section=[new THREE.Vector2(.0016,.0004),new THREE.Vector2(.0016,.0012),new THREE.Vector2(.0019,.0015),new THREE.Vector2(.0022,.0015),new THREE.Vector2(.0022,.0004),new THREE.Vector2(.0016,.0004)];const lip=new THREE.Mesh(new THREE.LatheGeometry(section,40),mat(black));lip.name='aa-mount-countersink';lip.position.z=z;g.add(lip);}
  for (const z of [-depth / 2 + wall / 2, depth / 2 - wall / 2]) box(g, width, .0158, wall, black, 0, .0079, z);
  for (const x of [-width / 2 + wall / 2, width / 2 - wall / 2]) box(g, wall, .012, depth, black, x, .006, 0);
  const pitch = (width - .0034) / count;
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * pitch, sign = i % 2 ? -1 : 1;
    if (i < count - 1) {
      const dividerX=x+pitch/2;
      if(Math.abs(dividerX)<.0025){for(const [a,b]of[[-depth/2+.0015,-.0195],[-.0145,.0145],[.0195,depth/2-.0015]])if(b>a)box(g,.00065,.005,b-a,black,dividerX,.0038,(a+b)/2);}
      else box(g,.00065,.005,depth-.003,black,dividerX,.0038,0);
    }
    // An AA cell is 50.5 × Ø14.1 mm including its positive nub. Alternating
    // orientations and exposed contacts show the actual series arrangement.
    cylinder(g, cellRadius, .0485, '#6e8e87', x, centerY, 0, 'Z', .25);
    cylinder(g, cellRadius + .00003, .0075, '#c5aa73', x, centerY, sign * .0205, 'Z', .5);
    cylinder(g, .00665, .0006, '#b9c2c8', x, centerY, -sign * .0245, 'Z');
    cylinder(g, .0058, .00065, '#d4d9dc', x, centerY, sign * .0245, 'Z');
    cylinder(g, .0024, .001, '#cbd1d5', x, centerY, sign * .025, 'Z');
    // Tiny printed polarity marks, geometric rather than a texture dependency.
    box(g, .0038, .00008, .00065, '#f0eee2', x, centerY + cellRadius + .00007, sign * .016);
    box(g, .00065, .00008, .0038, '#f0eee2', x, centerY + cellRadius + .00007, sign * .016);
    const endZ = depth / 2 - .0018;
    box(g, .006, .0085, .0004, '#bcc4cb', x, centerY, sign * endZ, .65);
    spring(g, x, centerY, -sign * endZ, sign);
    if (i < count - 1) box(g, pitch, .001, .0004, '#bcc4cb', x + pitch / 2, .003, (i % 2 ? -1 : 1) * endZ, .65);
  }
  // The two short flexible leads are kept inside the mounting footprint.
  wire(g, [[width / 2 - .004, .004, depth / 2 - .002], [width / 2 - .006, .003, depth / 2 - .01], [width / 2 - .014, .003, depth / 2 - .012]], '#cc4b42');
  wire(g, [[width / 2 - .007, .004, depth / 2 - .002], [width / 2 - .009, .003, depth / 2 - .009], [width / 2 - .017, .003, depth / 2 - .01]], '#24272e');
  g.userData.mountingHoles = [{ center: [0, 0, -.017], diameter: .0032, axis: 'Y', through: true }, { center: [0, 0, .017], diameter: .0032, axis: 'Y', through: true }];
  return g;
}
function ring(g, outer, inner, depth, color, x, y, z) {
  const s = new THREE.Shape(); s.absarc(0, 0, outer, 0, 2 * Math.PI, false);
  const h = new THREE.Path(); h.absarc(0, 0, inner, 0, 2 * Math.PI, true); s.holes.push(h);
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 40 }), mat(color, .65, .38));
  m.position.set(x, y, z); g.add(m); return m;
}
function pingSensor() {
  const g = new THREE.Group(), board = new THREE.Group();
  slab(board, .046, .022, .0016, '#277555', [[-.0205, -.0085, .00145], [.0205, .0085, .00145]]);
  board.rotation.x = Math.PI / 2; board.position.set(0, .011, .001); g.add(board);
  for (const x of [-.013, .013]) {
    ring(g, .008, .0068, .012, '#c7cdd1', x, .011, -.012);
    cylinder(g, .00665, .0006, '#343d43', x, .011, -.0114, 'Z', .2);
    for (let i = -4; i <= 4; i++) {
      const a = i * .00145, half = Math.sqrt(.0063 ** 2 - a ** 2);
      box(g, half * 2, .00025, .00016, '#89979f', x, .011 + a, -.0122, .5);
      box(g, .00025, half * 2, .00016, '#89979f', x + a, .011, -.0123, .5);
    }
  }
  box(g, .009, .003, .004, '#242a32', 0, .011, .004);
  for (const x of [-.0055, .0055]) for (let i = 0; i < 4; i++) box(g, .002, .00045, .0004, '#b8c2c8', x, .008 + i * .0018, .004);
  box(g, .008, .0025, .0025, '#222832', 0, .003, .003);
  for (let i = -1; i <= 1; i++) box(g, .00065, .00065, .007, '#c5a564', i * .00254, .003, .006);
  return g;
}
function lineSensor() {
  const g = new THREE.Group();
  // KY-033 / TCRT5000 one-channel module: 42 × 11 mm, three terminals.
  slab(g, .011, .042, .0013, '#3d8999', [[0, -.005, .00155]]);
  box(g, .0102, .0058, .0065, '#7c8593', 0, .0042, -.017);
  for (const [x, c] of [[-.0026, '#443657'], [.0026, '#a4bdcd']]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.00205, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat(c, .1, .28));
    cap.position.set(x, .006, -.017); g.add(cap);
  }
  box(g, .0039, .0018, .005, '#20252b', 0, .0022, .0007);
  for (const x of [-.0027, .0027]) for (let i = 0; i < 4; i++) box(g, .0015, .00035, .0006, '#aebbc1', x, .0017, -.001 + i * .00115, .65);
  box(g, .006, .0042, .0063, '#367da9', 0, .0035, .0085);
  cylinder(g, .002, .0006, '#c9c7b3', 0, .00585, .0085, 'Y', .4, 24);
  box(g, .0028, .00012, .00045, '#53636e', 0, .0062, .0085);
  for (const x of [-.0037, .0037]) { box(g, .0014, .0008, .002, '#b8bc8d', x, .0018, .014); box(g, .001, .0006, .0015, '#a69c82', x, .0017, .0065); }
  box(g, .008, .0025, .0025, '#212730', 0, .0026, .0175);
  for (let i = -1; i <= 1; i++) box(g, .00065, .00065, .0065, '#c4a965', i * .00254, .0026, .0177);
  g.userData.mountingHoles = [{ center: [0, 0, -.005], diameter: .0031, axis: 'Y', through: true }];
  g.userData.opticalOrigin = [0, .00805, -.017];
  g.userData.opticalDirection = [0, 1, 0];
  return g;
}
function kronaClip() {
  const g = new THREE.Group();
  slab(g, .029, .051, .0017, '#29313a', [[0, -.016, .0016], [0, .016, .0016]]);
  for (const x of [-.014, .014]) box(g, .0013, .011, .047, '#29313a', x, .0065, 0);
  for (const z of [-.0247, .0247]) box(g, .027, .006, .0012, '#29313a', 0, .0046, z);
  return g;
}

function rockerSwitch() {
  const g = new THREE.Group();
  // KCD11 external envelope from the Kejian manufacturer's mechanical drawing:
  // bezel 15 × 10.5, insertion body 13.2 × 9, 16.6 mm to terminal ends.
  // Drawing: https://wm.cdn.cn86.cn/kjele/2025/05/246df8ed37hequzk.jpg
  box(g,.009,.0087,.0132,'#56626e',0,.01075,0);
  const outline = new THREE.Shape();
  const w=.0105/2,d=.015/2,r=.0006;
  outline.moveTo(-w+r,-d);outline.lineTo(w-r,-d);outline.quadraticCurveTo(w,-d,w,-d+r);
  outline.lineTo(w,d-r);outline.quadraticCurveTo(w,d,w-r,d);outline.lineTo(-w+r,d);
  outline.quadraticCurveTo(-w,d,-w,d-r);outline.lineTo(-w,-d+r);outline.quadraticCurveTo(-w,-d,-w+r,-d);
  const window = new THREE.Path(); window.moveTo(-.0041,-.0058);window.lineTo(-.0041,.0058);window.lineTo(.0041,.0058);window.lineTo(.0041,-.0058);window.closePath();outline.holes.push(window);
  const bezelGeo=new THREE.ExtrudeGeometry(outline,{depth:.0015,curveSegments:6,bevelEnabled:false});bezelGeo.rotateX(-Math.PI/2);
  const bezel=new THREE.Mesh(bezelGeo,mat('#424d59'));bezel.position.y=.0151;g.add(bezel);
  const rocker = new THREE.Group();rocker.name='switch-rocker';rocker.position.y=.0174;rocker.rotation.x=.16;
  box(rocker,.0078,.0017,.0108,'#65717c');
  for(const [letter,z] of [['I',-.0026],['O',.0026]]){
    const label=flatPrintedLabel(letter,.003,.0033);label.rotation.x=-Math.PI/2;label.position.set(0,.00088,z);rocker.add(label);
  }
  g.add(rocker);
  for(const z of [-.0025,.0025]){
    const s=new THREE.Shape();s.moveTo(-.00185,0);s.lineTo(.00185,0);s.lineTo(.00185,.0067);s.lineTo(-.00185,.0067);s.closePath();
    const h=new THREE.Path();h.moveTo(-.00045,.0011);h.lineTo(-.00045,.0033);h.lineTo(.00045,.0033);h.lineTo(.00045,.0011);h.closePath();s.holes.push(h);
    const terminal=new THREE.Mesh(new THREE.ExtrudeGeometry(s,{depth:.0004,bevelEnabled:false}),mat('#bdc9d1',.3,.43));terminal.position.z=z-.0002;g.add(terminal);
  }
  for(const side of [-1,1]){
    // Flexible snap shoulders, separate from the top flange.
    box(g,.006,.0044,.0005,'#626f7b',0,.0112,side*.00685);
    box(g,.006,.00065,.0011,'#626f7b',0,.0100,side*.0067);
  }
  g.userData.mountingPlaneY=.0151;g.userData.mountingBody=[.009,.0132];g.userData.displayCutout=[.0095,.0145];
  g.userData.geometryLevel='dimensioned-reference';g.userData.manufacturerDrawing='https://wm.cdn.cn86.cn/kjele/2025/05/246df8ed37hequzk.jpg';
  return g;
}

export function buildDetailedComponent(spec) {
  const v6 = buildV6DetailedComponent(spec); if (v6) return v6;
  if (['battery-3aa', 'battery-4aa', 'battery-6aa', 'battery-8aa'].includes(spec.id)) return aaHolder(spec);
  if (spec.id === 'sensor-ping3') return pingSensor();
  if (spec.id === 'lineSensor-tcrt5000') return lineSensor();
  if (spec.id === 'battery-holder-9v-open') return kronaClip();
  if (spec.id === 'power-switch') return rockerSwitch();
  return null;
}
