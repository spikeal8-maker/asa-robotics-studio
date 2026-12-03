import * as THREE from 'three';

const SRGB_TO_LINEAR=Float32Array.from({length:256},(_,i)=>{const c=i/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
const LINEAR_TO_SRGB=Uint8ClampedArray.from({length:8193},(_,i)=>{const c=i/4096;return (c<=.0031308?c*12.92:1.055*c**(1/2.4)-.055)*255;});
export function litTextureChannel(channel,light){const byte=Math.max(0,Math.min(255,Math.round(channel))),index=Math.max(0,Math.min(8192,Math.round(SRGB_TO_LINEAR[byte]*light*4096)));return LINEAR_TO_SRGB[index];}

// Deterministic software rendering of the actual Three.js triangles. The depth
// buffer is essential for CAD: sorting whole triangles can draw a hidden rear
// face over a hole, or split a motor housing into apparently disconnected bits.
// This renderer is also used for small catalogue previews, which do not need a
// separate WebGL context for every card.
export class CanvasSceneRenderer {
  constructor({ mini = false, maxPixels } = {}) {
    this.domElement = document.createElement('canvas');
    this.context = this.domElement.getContext('2d', { alpha: false });
    if (!this.context) throw new Error('Canvas 2D is unavailable');
    this.isSoftwareRenderer = true;
    this.mini = mini;
    this.maxPixels = maxPixels || (mini ? 100000 : 900000);
    this.shadowMap = { enabled: false, type: null };
    this.outputColorSpace = THREE.SRGBColorSpace;
    this.toneMappingExposure = 1;
    this.info = { render: { triangles: 0, calls: 0 } };
    this.width = 1; this.height = 1; this.pixelRatio = 1;
    this.renderWidth = 1; this.renderHeight = 1; this.scale = 1;
    this.cache = new WeakMap(); this.lightingCache = new WeakMap(); this.textureCache = new WeakMap(); this.paletteCache = new Map();
    this.transparent = []; this.lines = []; this.linePool = []; this.lineJobs = []; this.overlay = [];
    // Opaque faces are rasterized immediately. Reuse their one synchronous
    // submission record; queued transparent and overlay faces keep owned data.
    this.opaqueTriangle = {};
    this.projected = new Float64Array(256);
    this.vp = new THREE.Matrix4(); this.mvp = new THREE.Matrix4();
    this.normalMatrix = new THREE.Matrix3();
    this.instanceMatrix = new THREE.Matrix4(); this.modelMatrix = new THREE.Matrix4();
    this.color = new THREE.Color(); this.bg = new THREE.Color();
    this.frustum = new THREE.Frustum();
    this.lastRender = 0;
    this.littleEndian = new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 4;
    this.setSize(1, 1);
  }

  pack(r, g, b) {
    r = Math.round(Math.max(0, Math.min(255, r))); g = Math.round(Math.max(0, Math.min(255, g))); b = Math.round(Math.max(0, Math.min(255, b)));
    return this.littleEndian ? ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0 : ((r << 24) | (g << 16) | (b << 8) | 255) >>> 0;
  }

  setPixelRatio(ratio) { this.pixelRatio = Math.min(this.mini ? 2 : 1.5, Math.max(.65, ratio)); }

  setSize(width, height, updateStyle = false) {
    // Ignore transient invalid layout measurements; retain the last completed
    // image instead of allocating an empty/invalid backing store.
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1)return;
    this.width = width; this.height = height;
    this.scale = Math.min(this.pixelRatio, Math.sqrt(this.maxPixels / (this.width * this.height)));
    const w = Math.max(1, Math.round(this.width * this.scale)), h = Math.max(1, Math.round(this.height * this.scale));
    if (!this.imageData || this.domElement.width !== w || this.domElement.height !== h) {
      this.domElement.width = w; this.domElement.height = h;
      this.imageData = this.context.createImageData(w, h);
      this.pixels = this.imageData.data;
      this.pixels32 = new Uint32Array(this.pixels.buffer, this.pixels.byteOffset, w * h);
      this.depth = new Float32Array(w * h);
    }
    this.renderWidth = w; this.renderHeight = h;
    if (updateStyle) { this.domElement.style.width = `${width}px`; this.domElement.style.height = `${height}px`; }
  }

  geometryData(geometry) {
    const pos = geometry.attributes.position;
    if (!pos) return null;
    const cached = this.cache.get(geometry);
    const normal = geometry.attributes.normal, uv = geometry.attributes.uv;
    if (cached && cached.positionAttribute === pos && cached.normalAttribute === normal && cached.version === pos.version && cached.normalVersion === normal?.version && cached.index === geometry.index && cached.indexVersion === geometry.index?.version) return cached;
    const count = pos.count;
    const vectorArray = attribute => {
      if (!attribute) return null;
      // Dynamic silhouettes retain a large GPU capacity but only a small
      // drawRange is active. A contiguous attribute already is the CPU buffer;
      // copying its whole capacity on every camera move wastes both time/GC.
      if (!attribute.isInterleavedBufferAttribute && attribute.itemSize === 3 && !attribute.normalized) return attribute.array;
      const values = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) { values[i * 3] = attribute.getX(i); values[i * 3 + 1] = attribute.getY(i); values[i * 3 + 2] = attribute.getZ(i); }
      return values;
    };
    const positions = vectorArray(pos), normals = vectorArray(normal);
    const indices = geometry.index ? geometry.index.array : null;
    const data = { positions, indices, normals, count, num: indices ? indices.length : count, uv, colors: geometry.attributes.color, positionAttribute: pos, normalAttribute: normal, version: pos.version, normalVersion: normal?.version, index: geometry.index, indexVersion: geometry.index?.version };
    this.cache.set(geometry, data); return data;
  }

  textureData(texture) {
    if (!texture?.image) return null;
    const image = texture.image;
    const cached = this.textureCache.get(texture);
    if (cached && cached.version === texture.version) return cached;
    const width = image.width || image.videoWidth, height = image.height || image.videoHeight;
    if (!width || !height) return null;
    try {
      let pixels;
      if (image.data && image.data.length === width * height * 4) pixels = image.data;
      else {
        const c = document.createElement('canvas'); c.width = width; c.height = height;
        const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(image, 0, 0);
        pixels = ctx.getImageData(0, 0, width, height).data;
      }
      const data = { pixels, width, height, flipY: texture.flipY !== false, bilinear: texture.userData?.fieldImage===true||texture.userData?.cpuMipmaps===true, version: texture.version };
      // Surface grain can be much finer than a catalogue pixel. Bilinear
      // magnification alone still samples that grain arbitrarily on rotation.
      // Opted-in surfaces get a cached, bounded chain in linear colour space;
      // ordinary CAD and uploaded-image sampling keep their existing path.
      if(texture.userData?.cpuMipmaps===true){
        data.mipmaps=[{...data}];let previous=data;
        while(previous.width>1||previous.height>1){
          const w=Math.max(1,Math.floor(previous.width/2)),h=Math.max(1,Math.floor(previous.height/2)),next=new Uint8Array(w*h*4);
          for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            let alpha=0,red=0,green=0,blue=0,count=0;
            for(let yy=Math.floor(y*previous.height/h);yy<Math.floor((y+1)*previous.height/h);yy++)for(let xx=Math.floor(x*previous.width/w);xx<Math.floor((x+1)*previous.width/w);xx++){
              const i=(yy*previous.width+xx)*4,a=previous.pixels[i+3]/255;alpha+=a;count++;
              red+=SRGB_TO_LINEAR[previous.pixels[i]]*a;green+=SRGB_TO_LINEAR[previous.pixels[i+1]]*a;blue+=SRGB_TO_LINEAR[previous.pixels[i+2]]*a;
            }
            const i=(y*w+x)*4;
            if(alpha){next[i]=LINEAR_TO_SRGB[Math.round(red/alpha*4096)];next[i+1]=LINEAR_TO_SRGB[Math.round(green/alpha*4096)];next[i+2]=LINEAR_TO_SRGB[Math.round(blue/alpha*4096)];}
            next[i+3]=Math.round(alpha/count*255);
          }
          previous={pixels:next,width:w,height:h,flipY:data.flipY,bilinear:true,version:data.version};data.mipmaps.push(previous);
        }
      }
      this.textureCache.set(texture, data); return data;
    } catch { return null; }
  }

  palette(r, g, b) {
    const key = `${r | 0},${g | 0},${b | 0}`;
    let p = this.paletteCache.get(key);
    if (!p) {
      p = new Uint32Array(256);
      // Light belongs in linear colour space. Multiplying sRGB bytes made a
      // graphite housing look almost black on its shaded faces and concealed
      // the genuine CAD detail. This lookup costs no per-pixel conversions.
      const toLinear = byte => { const c = byte / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
      const toDisplay = c => (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055) * 255;
      const lr = toLinear(r), lg = toLinear(g), lb = toLinear(b);
      for (let i = 0; i < 256; i++) p[i] = this.pack(toDisplay(lr * i / 200), toDisplay(lg * i / 200), toDisplay(lb * i / 200));
      this.paletteCache.set(key, p);
    }
    return p;
  }

  light(nx, ny, nz, back = false, metallic = false) {
    const m = this.normalMatrix.elements;
    let x = m[0] * nx + m[3] * ny + m[6] * nz;
    let y = m[1] * nx + m[4] * ny + m[7] * nz;
    let z = m[2] * nx + m[5] * ny + m[8] * nz;
    const len = Math.hypot(x, y, z) || 1, flip = back ? -1 / len : 1 / len;
    x *= flip; y *= flip; z *= flip;
    const key = Math.max(0, x * .447 + y * .745 + z * .496);
    const fill = Math.max(0, x * -.577 + y * .577 + z * -.577);
    return Math.max(.35, Math.min(1.10, metallic ? .46 + key * .51 + fill * .13 : .48 + key * .48 + fill * .11 + y * .03));
  }

  lightingFor(object,data,metallic) {
    // Lighting is expressed in world space, so orbiting a camera must not
    // repeat the same normal transform for every shared vertex/triangle.
    // Keep only the current transform for each live mesh (WeakMap lifetime).
    let entry=this.lightingCache.get(object),changed=!entry||entry.data!==data;
    const matrix=this.normalMatrix.elements;
    if(!changed)for(let i=0;i<9;i++)if(entry.matrix[i]!==matrix[i]){changed=true;break;}
    if(changed){entry={data,matrix:new Float64Array(matrix),values:new Map()};this.lightingCache.set(object,entry);}
    if(!entry.values.has(metallic))entry.values.set(metallic,new Float32Array(data.count*2).fill(NaN));
    return entry.values.get(metallic);
  }

  projectVertices(data, start = 0, end = data.count) {
    const len = data.count * 6;
    if (this.projected.length < len) this.projected = new Float64Array(len * 2);
    const out = this.projected, p = data.positions, m = this.mvp.elements, hw = this.renderWidth / 2, hh = this.renderHeight / 2;
    for (let i = start; i < end; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], k = i * 6;
      const cw = m[3] * x + m[7] * y + m[11] * z + m[15], cz = m[2] * x + m[6] * y + m[10] * z + m[14];
      const iw = Math.abs(cw) > 1e-20 ? 1 / cw : 1e20;
      out[k] = (m[0] * x + m[4] * y + m[8] * z + m[12]) * iw * hw + hw;
      out[k + 1] = -(m[1] * x + m[5] * y + m[9] * z + m[13]) * iw * hh + hh;
      out[k + 2] = cz * iw; out[k + 3] = cw; out[k + 4] = cz; out[k + 5] = iw;
    }
    return out;
  }

  collectMesh(object, modelMatrix) {
    // Very thin ground rims have a subpixel physical width in a distant CPU
    // view. Use their authored centreline for AA without adding a second pass
    // over the mesh pixels or changing their WebGL geometry / picking shape.
    if(object.userData.cpuLineGeometry){this.lineJobs.push({object,geometry:object.userData.cpuLineGeometry,matrix:modelMatrix===this.modelMatrix?modelMatrix.clone():modelMatrix});return;}
    const data = this.geometryData(object.geometry); if (!data) return;
    this.mvp.multiplyMatrices(this.vp, modelMatrix); this.normalMatrix.getNormalMatrix(modelMatrix);
    const p = this.projectVertices(data), idx = data.indices, mirrored = modelMatrix.determinant() < 0;
    const mats = Array.isArray(object.material) ? object.material : [object.material];
    const groups = Array.isArray(object.material) && object.geometry.groups.length ? object.geometry.groups : [{ start: 0, count: data.num, materialIndex: 0 }];
    const range = object.geometry.drawRange;
    const from = range?.start || 0, to = Math.min(data.num, Number.isFinite(range?.count) ? from + range.count : data.num);
    for (const group of groups) {
      const mat = mats[group.materialIndex] || mats[0];
      // ShadowMaterial only receives a shadow map. A software renderer without
      // shadow maps must leave that surface transparent, not paint its colour.
      if (!mat || !mat.visible || mat.opacity <= 0 || mat.isShadowMaterial) continue;
      (mat.color || this.bg.set('#ffffff')).getRGB(this.color, THREE.SRGBColorSpace);
      const r = this.color.r * 255, g = this.color.g * 255, b = this.color.b * 255;
      const basic = mat.isMeshBasicMaterial, metallic = (mat.metalness || 0) > .35;
      const texture = this.textureData(mat.map);
      const vertexLighting=data.normals&&!mat.flatShading&&!basic?this.lightingFor(object,data,metallic):null;
      const state = { r, g, b, palette: this.palette(r, g, b), opacity: mat.opacity ?? 1, depthTest: mat.depthTest !== false, depthWrite: mat.depthWrite !== false, bias: mat.userData?.cpuDepthBias ?? (mat.polygonOffset ? -.000005 : 0), texture, order: object.renderOrder || 0 };
      const transparency = mat.transparent || state.opacity < .999;
      const start = Math.max(from, group.start), end = Math.min(to, group.start + group.count);
      for (let n = start; n + 2 < end; n += 3) {
        const ia = idx ? idx[n] : n, ib = idx ? idx[n + 1] : n + 1, ic = idx ? idx[n + 2] : n + 2;
        const a = ia * 6, b0 = ib * 6, c = ic * 6;
        const nearA = p[a + 4] + p[a + 3], nearB = p[b0 + 4] + p[b0 + 3], nearC = p[c + 4] + p[c + 3];
        if (nearA < 0 && nearB < 0 && nearC < 0) continue;
        if (p[a + 4] > p[a + 3] && p[b0 + 4] > p[b0 + 3] && p[c + 4] > p[c + 3]) continue;
        const ax = p[a], ay = p[a + 1], bx = p[b0], by = p[b0 + 1], cx = p[c], cy = p[c + 1];
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        let facingArea = area;
        if (nearA < 0 || nearB < 0 || nearC < 0) {
          // Screen-space winding reverses when a vertex is behind the camera.
          // Determine it in homogeneous coordinates before clipping, otherwise
          // a large ground plane is incorrectly lit as its downward-facing side.
          const m = this.mvp.elements, v = data.positions;
          const clip = [ia, ib, ic].map(index => {
            const x = v[index * 3], y = v[index * 3 + 1], z = v[index * 3 + 2];
            return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[3] * x + m[7] * y + m[11] * z + m[15]];
          });
          const [a0, b1, c2] = clip;
          facingArea = -(a0[0] * (b1[1] * c2[2] - b1[2] * c2[1]) - a0[1] * (b1[0] * c2[2] - b1[2] * c2[0]) + a0[2] * (b1[0] * c2[1] - b1[1] * c2[0]));
        }
        const front = mirrored ? facingArea > 0 : facingArea < 0;
        if (mat.side === THREE.FrontSide && !front || mat.side === THREE.BackSide && front) continue;
        if (nearA >= 0 && nearB >= 0 && nearC >= 0) {
          if (Math.abs(area) < .00001) continue;
          if (Math.max(ax, bx, cx) < 0 || Math.min(ax, bx, cx) >= this.renderWidth || Math.max(ay, by, cy) < 0 || Math.min(ay, by, cy) >= this.renderHeight) continue;
        }
        let la = 1, lb = 1, lc = 1;
        if (!basic) {
          if (data.normals && !mat.flatShading) {
            const ns = data.normals;
            const side=front?0:1,ka=ia*2+side,kb=ib*2+side,kc=ic*2+side;
            la=vertexLighting[ka];lb=vertexLighting[kb];lc=vertexLighting[kc];
            if(Number.isNaN(la)){la=this.light(ns[ia*3],ns[ia*3+1],ns[ia*3+2],!front,metallic);vertexLighting[ka]=la;this.info.render.lightingSamples++;}
            if(Number.isNaN(lb)){lb=this.light(ns[ib*3],ns[ib*3+1],ns[ib*3+2],!front,metallic);vertexLighting[kb]=lb;this.info.render.lightingSamples++;}
            if(Number.isNaN(lc)){lc=this.light(ns[ic*3],ns[ic*3+1],ns[ic*3+2],!front,metallic);vertexLighting[kc]=lc;this.info.render.lightingSamples++;}
            la=vertexLighting[ka];lb=vertexLighting[kb];lc=vertexLighting[kc];
          } else {
            const v = data.positions, ai = ia * 3, bi = ib * 3, ci = ic * 3;
            const ux = v[bi] - v[ai], uy = v[bi + 1] - v[ai + 1], uz = v[bi + 2] - v[ai + 2];
            const vx = v[ci] - v[ai], vy = v[ci + 1] - v[ai + 1], vz = v[ci + 2] - v[ai + 2];
            la = lb = lc = this.light(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx, !front, metallic);
          }
        }
        const uv = data.uv;
        const f = transparency || !state.depthTest ? {} : this.opaqueTriangle;
        f.x0 = ax; f.y0 = ay; f.z0 = p[a + 2]; f.q0 = p[a + 5]; f.l0 = la; f.u0 = texture ? uv?.getX(ia) || 0 : 0; f.v0 = texture ? uv?.getY(ia) || 0 : 0;
        f.x1 = bx; f.y1 = by; f.z1 = p[b0 + 2]; f.q1 = p[b0 + 5]; f.l1 = lb; f.u1 = texture ? uv?.getX(ib) || 0 : 0; f.v1 = texture ? uv?.getY(ib) || 0 : 0;
        f.x2 = cx; f.y2 = cy; f.z2 = p[c + 2]; f.q2 = p[c + 5]; f.l2 = lc; f.u2 = texture ? uv?.getX(ic) || 0 : 0; f.v2 = texture ? uv?.getY(ic) || 0 : 0;
        f.depth = (p[a + 3] + p[b0 + 3] + p[c + 3]) / 3; f.state = state;
        if (nearA < 0 || nearB < 0 || nearC < 0) this.clipNear(f, [ia, ib, ic], data, transparency);
        else this.submitTriangle(f, transparency);
      }
    }
  }

  clipNear(f, indices, data, transparent) {
    const m = this.mvp.elements, verts = indices.map((index, i) => {
      const p = data.positions, x = p[index * 3], y = p[index * 3 + 1], z = p[index * 3 + 2];
      return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15], f['u' + i], f['v' + i], f['l' + i]];
    });
    const out = [];
    for (let i = 0; i < 3; i++) {
      const a = verts[i], b = verts[(i + 1) % 3], da = a[2] + a[3], db = b[2] + b[3];
      if (da >= 0) out.push(a);
      if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push(a.map((v, j) => v + (b[j] - v) * t)); }
    }
    for (let i = 1; i + 1 < out.length; i++) {
      const tri = { state: f.state, depth: f.depth }, points = [out[0], out[i], out[i + 1]];
      points.forEach((p, k) => { const q = 1 / p[3]; tri['x' + k] = (p[0] * q + 1) * this.renderWidth / 2; tri['y' + k] = (1 - p[1] * q) * this.renderHeight / 2; tri['z' + k] = p[2] * q; tri['q' + k] = q; tri['u' + k] = p[4]; tri['v' + k] = p[5]; tri['l' + k] = p[6]; });
      this.submitTriangle(tri, transparent);
    }
  }

  submitTriangle(f, transparent) {
    this.info.render.triangles++;
    if (!f.state.depthTest) this.overlay.push(f);
    else if (transparent) this.transparent.push(f);
    else this.rasterTriangle(f);
  }

  rasterTriangle(f) {
    const s = f.state, w = this.renderWidth, h = this.renderHeight;
    const minX = Math.max(0, Math.floor(Math.min(f.x0, f.x1, f.x2))), maxX = Math.min(w - 1, Math.ceil(Math.max(f.x0, f.x1, f.x2)));
    const minY = Math.max(0, Math.floor(Math.min(f.y0, f.y1, f.y2))), maxY = Math.min(h - 1, Math.ceil(Math.max(f.y0, f.y1, f.y2)));
    const area = (f.y1 - f.y2) * (f.x0 - f.x2) + (f.x2 - f.x1) * (f.y0 - f.y2);
    if (!Number.isFinite(area) || Math.abs(area) < .000001 || minX > maxX || minY > maxY) return;
    const inv = 1 / area, dx0 = (f.y1 - f.y2) * inv, dy0 = (f.x2 - f.x1) * inv;
    const dx1 = (f.y2 - f.y0) * inv, dy1 = (f.x0 - f.x2) * inv;
    let row0 = ((f.y1 - f.y2) * (minX + .5 - f.x2) + (f.x2 - f.x1) * (minY + .5 - f.y2)) * inv;
    let row1 = ((f.y2 - f.y0) * (minX + .5 - f.x2) + (f.x0 - f.x2) * (minY + .5 - f.y2)) * inv;
    const z0 = f.z0 - f.z2, z1 = f.z1 - f.z2, l0 = f.l0 - f.l2, l1 = f.l1 - f.l2;
    const depth = this.depth, pixels32 = this.pixels32, pixels = this.pixels;
    const flat = Math.abs(l0) + Math.abs(l1) < .015, flatColor = s.palette[Math.max(0, Math.min(255, f.l2 * 200)) | 0];
    let tex=s.texture;
    if(tex?.mipmaps){
      // Perspective-correct UV derivatives at the triangle centre estimate
      // its texel footprint. Pick the level before the raster loop, not for
      // every fragment. Geometry, seams and physical sizes remain unchanged.
      const q=(f.q0+f.q1+f.q2)/3,u=(f.u0*f.q0+f.u1*f.q1+f.u2*f.q2)/3,v=(f.v0*f.q0+f.v1*f.q1+f.v2*f.q2)/3;
      const dq0=f.q0-f.q2,dq1=f.q1-f.q2,du0=f.u0*f.q0-f.u2*f.q2,du1=f.u1*f.q1-f.u2*f.q2,dv0=f.v0*f.q0-f.v2*f.q2,dv1=f.v1*f.q1-f.v2*f.q2;
      const derivative=(a,b,coordinate,dx,dy)=>((a*dx+b*dy)*q-coordinate*(dq0*dx+dq1*dy))/(q*q);
      const footprint=Math.max(Math.hypot(derivative(du0,du1,u,dx0,dx1)*tex.width,derivative(dv0,dv1,v,dx0,dx1)*tex.height),Math.hypot(derivative(du0,du1,u,dy0,dy1)*tex.width,derivative(dv0,dv1,v,dy0,dy1)*tex.height));
      const level=Math.min(tex.mipmaps.length-1,Math.max(0,Math.ceil(Math.log2(Math.max(1,footprint)))));
      tex=tex.mipmaps[Number.isFinite(level)?level:0];
    }
    const opaque = s.opacity > .999 && !tex;
    // A translucent image must cover the shared edge of its triangles once.
    // CAD uses the existing coverage rule; floor image ink uses a half-open
    // edge convention to avoid a dark diagonal when its opacity is reduced.
    const topLeft=(x0,y0,x1,y1)=>area>0?y0<y1||(y0===y1&&x0>x1):y1<y0||(y0===y1&&x1>x0);
    const edge0=tex?.bilinear&&topLeft(f.x1,f.y1,f.x2,f.y2),edge1=tex?.bilinear&&topLeft(f.x2,f.y2,f.x0,f.y0),edge2=tex?.bilinear&&topLeft(f.x0,f.y0,f.x1,f.y1);
    const u0 = f.u0 * f.q0, u1 = f.u1 * f.q1, u2 = f.u2 * f.q2, v0 = f.v0 * f.q0, v1 = f.v1 * f.q1, v2 = f.v2 * f.q2;
    for (let y = minY; y <= maxY; y++) {
      let a = row0, b = row1, pi = y * w + minX;
      for (let x = minX; x <= maxX; x++, pi++, a += dx0, b += dx1) {
        if (a < -1e-8 || b < -1e-8 || a + b > 1.00000001) continue;
        if(tex?.bilinear&&(Math.abs(a)<1e-8&&!edge0||Math.abs(b)<1e-8&&!edge1||Math.abs(1-a-b)<1e-8&&!edge2))continue;
        const z = f.z2 + a * z0 + b * z1 + s.bias;
        if (z < -1.000001 || z > 1.000001 || s.depthTest && z > depth[pi] + .0000002) continue;
        const light = flat ? f.l2 : f.l2 + a * l0 + b * l1;
        if (opaque) {
          pixels32[pi] = flat ? flatColor : s.palette[Math.max(0, Math.min(255, light * 200)) | 0];
          if (s.depthWrite) depth[pi] = z;
          continue;
        }
        let r = s.r * light, g = s.g * light, bb = s.b * light, alpha = s.opacity;
        if (tex) {
          const c = 1 - a - b, q = a * f.q0 + b * f.q1 + c * f.q2;
          const uu = Math.max(0, Math.min(.999999, (a * u0 + b * u1 + c * u2) / q));
          let vv = (a * v0 + b * v1 + c * v2) / q; if (tex.flipY) vv = 1 - vv;
          vv = Math.max(0, Math.min(.999999, vv));
          const td = tex.pixels;
          // Match the linear-light palette used for untextured CAD. Multiplying
          // display bytes made the same material much darker as soon as it
          // acquired a texture, hiding felt, rubber and printed surface detail.
          if(tex.bilinear){
            const px=Math.max(0,Math.min(tex.width-1,uu*tex.width-.5)),py=Math.max(0,Math.min(tex.height-1,vv*tex.height-.5)),x0=Math.floor(px),y0=Math.floor(py),x1=Math.min(x0+1,tex.width-1),y1=Math.min(y0+1,tex.height-1),tx=px-x0,ty=py-y0;
            const p0=(y0*tex.width+x0)*4,p1=(y0*tex.width+x1)*4,p2=(y1*tex.width+x0)*4,p3=(y1*tex.width+x1)*4;
            const a0=(1-tx)*(1-ty)*td[p0+3],a1=tx*(1-ty)*td[p1+3],a2=(1-tx)*ty*td[p2+3],a3=tx*ty*td[p3+3],sum=a0+a1+a2+a3;
            if(sum<=.00001)continue;
            // Premultiplied interpolation prevents invisible black pixels from
            // drawing a black fringe around a transparent uploaded image.
            r=litTextureChannel(s.r*(td[p0]*a0+td[p1]*a1+td[p2]*a2+td[p3]*a3)/(sum*255),light);
            g=litTextureChannel(s.g*(td[p0+1]*a0+td[p1+1]*a1+td[p2+1]*a2+td[p3+1]*a3)/(sum*255),light);
            bb=litTextureChannel(s.b*(td[p0+2]*a0+td[p1+2]*a1+td[p2+2]*a2+td[p3+2]*a3)/(sum*255),light);alpha*=sum/255;
          }else{
            const tp=((vv*tex.height|0)*tex.width+(uu*tex.width|0))*4;
            r=litTextureChannel(s.r*td[tp]/255,light);g=litTextureChannel(s.g*td[tp+1]/255,light);bb=litTextureChannel(s.b*td[tp+2]/255,light);alpha*=td[tp+3]/255;
          }
        }
        if (alpha <= .001) continue;
        if (alpha >= .999) pixels32[pi] = this.pack(r, g, bb);
        else { const pp = pi * 4, invAlpha = 1 - alpha; pixels[pp] = r * alpha + pixels[pp] * invAlpha; pixels[pp + 1] = g * alpha + pixels[pp + 1] * invAlpha; pixels[pp + 2] = bb * alpha + pixels[pp + 2] * invAlpha; }
        if (s.depthWrite) depth[pi] = z;
      }
      row0 += dy0; row1 += dy1;
    }
    this.info.render.calls++;
  }

  collectLine(object, geometry=object.geometry, modelMatrix=object.matrixWorld) {
    const data = this.geometryData(geometry), mat = Array.isArray(object.material) ? object.material[0] : object.material;
    if (!data || !mat || !mat.visible || mat.opacity <= 0) return;
    const range = geometry.drawRange;
    const start = range?.start || 0, end = Math.min(data.num, Number.isFinite(range?.count) ? start + range.count : data.num);
    if (end - start < 2) return;
    this.mvp.multiplyMatrices(this.vp, modelMatrix);
    const idx = data.indices, stride = object.isLineSegments ? 2 : 1;
    const partial = !idx && !object.userData.cpuLinePlanar;
    const p = this.projectVertices(data, partial ? start : 0, partial ? end : data.count);
    let depthPlane=null;
    if(object.userData.cpuLinePlanar&&data.count>=3){
      const b=Math.floor((data.count-1)/3)*6,c=Math.floor((data.count-1)*2/3)*6,dx1=p[b]-p[0],dy1=p[b+1]-p[1],dx2=p[c]-p[0],dy2=p[c+1]-p[1],det=dx1*dy2-dx2*dy1;
      if(Math.abs(det)>1e-8){const dz1=p[b+2]-p[2],dz2=p[c+2]-p[2],dx=(dz1*dy2-dz2*dy1)/det,dy=(dx1*dz2-dx2*dz1)/det;depthPlane={dx,dy,offset:p[2]-dx*p[0]-dy*p[1]};}
    }
    (mat.color || this.bg.set('#d7dce5')).getRGB(this.color, THREE.SRGBColorSpace);
    let r = this.color.r * 255, g = this.color.g * 255, b = this.color.b * 255;
    const opacity=mat.opacity??1,depthTest=mat.depthTest!==false,beforeTransparent=object.userData.cpuBeforeTransparent===true;
    const width=(object.userData.cpuLineWidth||(depthTest ? .7 : 1.7))*this.scale,bias=object.userData.cpuDepthBias??.000003,tolerance=object.userData.cpuDepthTolerance??(object.userData.featureEdges ? .0000004 : .000005);
    for (let i = start; i + 1 < end; i += stride) {
      const ia = idx ? idx[i] : i, ib = idx ? idx[i + 1] : i + 1, a = ia * 6, bb = ib * 6;
      if (p[a + 3] <= 0 || p[bb + 3] <= 0 || p[a + 2] < -1 || p[bb + 2] < -1) continue;
      if (mat.vertexColors && data.colors) { this.color.setRGB(data.colors.getX(ia), data.colors.getY(ia), data.colors.getZ(ia)); this.color.getRGB(this.color, THREE.SRGBColorSpace); r = this.color.r * 255; g = this.color.g * 255; b = this.color.b * 255; }
      this.info.render.lineCandidates++;
      if(depthTest&&!depthPlane&&this.lineOccluded(p[a],p[a+1],p[a+2],p[bb],p[bb+1],p[bb+2],width,bias,tolerance)){this.info.render.lineCulled++;continue;}
      const slot=this.lines.length,line=this.linePool[slot]||(this.linePool[slot]={});
      line.x0=p[a];line.y0=p[a+1];line.z0=p[a+2];line.x1=p[bb];line.y1=p[bb+1];line.z1=p[bb+2];
      line.r=r;line.g=g;line.b=b;line.opacity=opacity;line.depthTest=depthTest;line.beforeTransparent=beforeTransparent;line.depthPlane=depthPlane;line.width=width;line.bias=bias;line.tolerance=tolerance;
      this.lines.push(line);
    }
  }

  lineOccluded(x0,y0,z0,x1,y1,z1,width,bias,tolerance) {
    // Test a conservative screen-space rectangle only for short CAD edges.
    // At this point all opaque triangles have filled depth. Reject the edge
    // only if EVERY potentially covered pixel is in front of its nearest z.
    // No detail or holes are removed; long strokes use the exact raster path.
    const radius=Math.max(.55,width/2),w=this.renderWidth,h=this.renderHeight;
    const left=Math.max(0,Math.floor(Math.min(x0,x1)-radius)),right=Math.min(w-1,Math.ceil(Math.max(x0,x1)+radius));
    const top=Math.max(0,Math.floor(Math.min(y0,y1)-radius)),bottom=Math.min(h-1,Math.ceil(Math.max(y0,y1)+radius));
    if(right<left||bottom<top)return true;
    if((right-left+1)*(bottom-top+1)>64)return false;
    const nearest=Math.min(z0,z1)-bias-tolerance;
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++)if(nearest<=this.depth[y*w+x])return false;
    return true;
  }

  rasterLine(line) {
    const w = this.renderWidth, h = this.renderHeight, dx = line.x1 - line.x0, dy = line.y1 - line.y0;
    // Clip screen-space lines before stepping, so a close camera never produces
    // millions of DDA samples for a single off-screen grid segment.
    let t0 = 0, t1 = 1;
    // Keep the identical Liang–Barsky tests and order without allocating five
    // short arrays for each of the tens of thousands of CAD outline segments.
    for (let edge = 0; edge < 4; edge++) {
      const p = edge < 2 ? (edge === 0 ? -dx : dx) : (edge === 2 ? -dy : dy);
      const q = edge === 0 ? line.x0 : edge === 1 ? w - 1 - line.x0 : edge === 2 ? line.y0 : h - 1 - line.y0;
      if (p === 0) { if (q < 0) return; continue; }
      const t = q / p; if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    }
    if (t0 > t1) return;
    const sx = line.x0 + dx * t0, sy = line.y0 + dy * t0, ex = line.x0 + dx * t1, ey = line.y0 + dy * t1;
    const samples = Math.max(1, Math.ceil(Math.max(Math.abs(ex - sx), Math.abs(ey - sy)))), radius = Math.max(.55, line.width / 2), coverageRadius = radius + .5;
    for (let i = 0; i <= samples; i++) {
      const f = i / samples, x = sx + (ex - sx) * f, y = sy + (ey - sy) * f, t = t0 + (t1 - t0) * f;
      const z = line.z0 + (line.z1 - line.z0) * t - line.bias;
      for (let py = Math.floor(y - radius); py <= Math.ceil(y + radius); py++) for (let px = Math.floor(x - radius); px <= Math.ceil(x + radius); px++) {
        if (px < 0 || px >= w || py < 0 || py >= h) continue;
        // A surface-bound AA stroke covers neighbouring pixel centres. Their
        // actual plane depth differs from the centreline in an oblique view;
        // reusing the centreline z can paint a ring over a low object's edge.
        const plane=line.depthPlane,pixelZ=plane?plane.dx*(px+.5)+plane.dy*(py+.5)+plane.offset-line.bias:z;
        const pi = py * w + px; if (line.depthTest && pixelZ > this.depth[pi] + line.tolerance) continue;
        const offsetX = px + .5 - x, offsetY = py + .5 - y;
        // Points outside this square have exactly zero circular AA coverage.
        // The covered pixels still use the same hypot and byte blending, so
        // neither the physical width nor a visible edge pixel is discarded.
        if (Math.abs(offsetX) >= coverageRadius || Math.abs(offsetY) >= coverageRadius) continue;
        const cover = Math.max(0, Math.min(1, coverageRadius - Math.hypot(offsetX, offsetY))), alpha = cover * line.opacity;
        if (!alpha) continue; const pp = pi * 4, inv = 1 - alpha;
        this.pixels[pp] = line.r * alpha + this.pixels[pp] * inv; this.pixels[pp + 1] = line.g * alpha + this.pixels[pp + 1] * inv; this.pixels[pp + 2] = line.b * alpha + this.pixels[pp + 2] * inv;
      }
    }
  }

  render(scene, camera) {
    this.lastRender = performance.now();
    (scene.background?.isColor ? scene.background : this.bg.set('#eef1f6')).getRGB(this.color, THREE.SRGBColorSpace);
    this.pixels32.fill(this.pack(this.color.r * 255, this.color.g * 255, this.color.b * 255)); this.depth.fill(Infinity);
    this.transparent.length = 0; this.lines.length = 0; this.lineJobs.length = 0; this.overlay.length = 0;
    this.info.render.triangles = 0; this.info.render.calls = 0; this.info.render.lightingSamples = 0; this.info.render.lineCandidates = 0; this.info.render.lineCulled = 0;
    scene.updateMatrixWorld(); if (camera.parent === null) camera.updateMatrixWorld();
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.vp);
    scene.traverseVisible(object => {
      if (object.userData.cpuSkip) return;
      if (object.isMesh) {
        if (!object.isInstancedMesh && !this.frustum.intersectsObject(object)) return;
        if (object.isInstancedMesh) {
          for (let i = 0; i < object.count; i++) { object.getMatrixAt(i, this.instanceMatrix); this.modelMatrix.multiplyMatrices(object.matrixWorld, this.instanceMatrix); this.collectMesh(object, this.modelMatrix); }
        } else this.collectMesh(object, object.matrixWorld);
      } else if (object.isLine) this.lineJobs.push({object,geometry:object.geometry,matrix:object.matrixWorld});
    });
    for(const job of this.lineJobs)this.collectLine(job.object,job.geometry,job.matrix);
    // Field grid ink belongs underneath transparent track ribbons. Mechanical
    // feature edges keep their existing final pass above their own surfaces.
    for (const line of this.lines) if (line.depthTest&&line.beforeTransparent) this.rasterLine(line);
    this.transparent.sort((a, b) => a.state.order - b.state.order || b.depth - a.depth);
    for (const triangle of this.transparent) this.rasterTriangle(triangle);
    for (const line of this.lines) if (line.depthTest&&!line.beforeTransparent) this.rasterLine(line);
    for (const triangle of this.overlay) this.rasterTriangle(triangle);
    for (const line of this.lines) if (!line.depthTest) this.rasterLine(line);
    this.context.putImageData(this.imageData, 0, 0);
  }

  dispose() { this.transparent.length = 0; this.lines.length = 0; this.linePool.length = 0; this.lineJobs.length = 0; this.overlay.length = 0; this.opaqueTriangle = {}; this.cache = new WeakMap(); this.lightingCache = new WeakMap(); this.textureCache = new WeakMap(); this.paletteCache.clear(); }
  forceContextLoss() {}
}
