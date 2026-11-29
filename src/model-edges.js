import * as THREE from 'three';

// Outline the model's actual creases and view-dependent silhouette. Adjacent
// triangles on one plane, and the strips used to tessellate a round surface,
// are deliberately not drawn as a wireframe.
const topologies = new WeakMap();
const roots = new WeakMap();
const EMPTY_RAYCAST = () => {};
const tempWorldCamera = new THREE.Vector3();
const tempDirection = new THREE.Vector3();
const tempInverse = new THREE.Matrix4();
const tempMatrix = new THREE.Matrix4();
const tempLocalCamera = new THREE.Vector3();
const tempLocalDirection = new THREE.Vector3();

export function featureEdgeTopology(geometry, threshold = 28) {
  const existing = topologies.get(geometry);
  if (existing && existing.threshold === threshold) return existing;
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  if (!position) return null;
  const indices = geometry.index?.array;
  const vertexIds = new Uint32Array(position.count), vertices = [], vertexMap = new Map();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    // Welding is used only for adjacency of the outline. The CAD mesh itself
    // remains unchanged. 1e-8 m is well below every supported physical feature.
    const key = `${Math.round(x * 1e8)},${Math.round(y * 1e8)},${Math.round(z * 1e8)}`;
    let id = vertexMap.get(key);
    if (id === undefined) { id = vertices.length / 3; vertexMap.set(key, id); vertices.push(x, y, z); }
    vertexIds[i] = id;
  }
  const faces = [], edges = new Map(), count = indices?.length || position.count;
  for (let i = 0; i + 2 < count; i += 3) {
    const ids = [0, 1, 2].map(k => vertexIds[indices ? indices[i + k] : i + k]);
    if (new Set(ids).size < 3) continue;
    const [a, b, c] = ids.map(id => id * 3);
    const ux = vertices[b] - vertices[a], uy = vertices[b + 1] - vertices[a + 1], uz = vertices[b + 2] - vertices[a + 2];
    const vx = vertices[c] - vertices[a], vy = vertices[c + 1] - vertices[a + 1], vz = vertices[c + 2] - vertices[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    if (length < 1e-16) continue;
    nx /= length; ny /= length; nz /= length;
    const face = faces.length / 6;
    faces.push(nx, ny, nz, (vertices[a] + vertices[b] + vertices[c]) / 3, (vertices[a + 1] + vertices[b + 1] + vertices[c + 1]) / 3, (vertices[a + 2] + vertices[b + 2] + vertices[c + 2]) / 3);
    for (let k = 0; k < 3; k++) {
      const va = ids[k], vb = ids[(k + 1) % 3], key = va < vb ? `${va},${vb}` : `${vb},${va}`;
      let edge = edges.get(key);
      if (!edge) { edge = { a: va, b: vb, faces: [], normals: [] }; edges.set(key, edge); }
      edge.faces.push(face);
      if(normal){
        const ia=indices?indices[i+k]:i+k,ib=indices?indices[i+(k+1)%3]:i+(k+1)%3;
        const first=va===edge.a?ia:ib,second=va===edge.a?ib:ia;
        edge.normals.push([normal.getX(first),normal.getY(first),normal.getZ(first),normal.getX(second),normal.getY(second),normal.getZ(second)]);
      }
    }
  }
  const feature = [], smooth = [], cosine = Math.cos(threshold * Math.PI / 180);
  for (const edge of edges.values()) {
    const a = edge.a * 3, b = edge.b * 3;
    const hard = edge.faces.length !== 2 || (() => {
      const f = edge.faces[0] * 6, g = edge.faces[1] * 6;
      const geometricCrease=faces[f] * faces[g] + faces[f + 1] * faces[g + 1] + faces[f + 2] * faces[g + 2] < cosine;
      if(!geometricCrease||edge.normals.length!==2)return geometricCrease;
      // A low-segment smooth tube has 36-degree face facets but continuous
      // authored normals. These are tessellation, not ceramic/metal seams.
      // A box corner or cylinder end rim has separate normals and stays sharp.
      const [n,m]=edge.normals,continuous=[0,3].every(k=>n[k]*m[k]+n[k+1]*m[k+1]+n[k+2]*m[k+2]>.9995);
      return !continuous;
    })();
    if (hard) feature.push(...vertices.slice(a, a + 3), ...vertices.slice(b, b + 3));
    else {
      const f = edge.faces[0] * 6, g = edge.faces[1] * 6;
      const difference = Math.abs(faces[f] - faces[g]) + Math.abs(faces[f + 1] - faces[g + 1]) + Math.abs(faces[f + 2] - faces[g + 2]);
      if (difference > 1e-5) smooth.push(edge.a, edge.b, edge.faces[0], edge.faces[1]);
    }
  }
  const data = { threshold, feature: new Float32Array(feature), vertices: new Float32Array(vertices), faces: new Float32Array(faces), smooth: new Uint32Array(smooth) };
  topologies.set(geometry, data); return data;
}

function edgeMaterial(opacity) {
  const mat = new THREE.LineBasicMaterial({ color: '#17212e', transparent: true, opacity, depthTest: true, depthWrite: false, linewidth: 1, toneMapped: false });
  // A tiny clip-space offset keeps a surface's own edge visible. It is much
  // smaller than a mounting hole or wall, so hidden rear edges stay occluded.
  mat.onBeforeCompile = shader => { shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z -= 0.0000006 * gl_Position.w;'); };
  mat.customProgramCacheKey = () => 'asa-feature-edge-v1';
  return mat;
}

function lineGeometry(values, dynamic = false) {
  const geometry = new THREE.BufferGeometry();
  const attribute = new THREE.BufferAttribute(values, 3);
  if (dynamic) attribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', attribute);
  return geometry;
}

function addLines(parent, geometry, material) {
  const line = new THREE.LineSegments(geometry, material);
  line.name = 'model-feature-edges'; line.renderOrder = 8;
  line.userData.featureEdges = true; line.userData.cpuDepthBias = .0000006; line.userData.cpuLineWidth = .9;
  line.frustumCulled = false; line.raycast = EMPTY_RAYCAST;
  parent.add(line); return line;
}

export function addModelEdges(root, { opacity = .74, threshold = 28 } = {}) {
  if (!root || roots.has(root)) return root;
  const meshes = [];
  root.traverse(object => {
    if (!object.isMesh || object.userData.noFeatureEdges || (object.userData.cpuLayer || 0) < 0) return;
    const mats = Array.isArray(object.material) ? object.material : [object.material];
    if (mats.every(mat => mat.isShadowMaterial || mat.opacity < .5)) return;
    meshes.push(object);
  });
  const records = [], material = edgeMaterial(opacity); let lineCount = 0;
  for (const mesh of meshes) {
    const topology = featureEdgeTopology(mesh.geometry, threshold);
    if (!topology) continue;
    for (let instance = 0; instance < (mesh.isInstancedMesh ? mesh.count : 1); instance++) {
      let parent = mesh;
      if (mesh.isInstancedMesh) {
        parent = new THREE.Group(); parent.name = 'instance-feature-edges'; parent.matrixAutoUpdate = false;
        mesh.getMatrixAt(instance, tempMatrix); parent.matrix.copy(tempMatrix); mesh.add(parent);
      }
      if (topology.feature.length) { addLines(parent, lineGeometry(topology.feature.slice()), material); lineCount++; }
      if (topology.smooth.length) {
        const positions = new Float32Array(topology.smooth.length / 4 * 6);
        const geometry = lineGeometry(positions, true); geometry.setDrawRange(0, 0);
        // Unused dynamic vertices begin at zero. Keep those zeroes from changing
        // the fit bounds of a CAD part whose local origin is away from its mesh.
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        geometry.boundingBox = mesh.geometry.boundingBox.clone();
        const line = addLines(parent, geometry, material);
        lineCount++;
        records.push({ object: parent, topology, line, signs: new Uint8Array(topology.faces.length / 6), lastMatrix: new Float64Array(16).fill(NaN), lastCamera: new Float64Array(7).fill(NaN), positions });
      }
    }
  }
  if (!lineCount) material.dispose();
  roots.set(root, records); return root;
}

export function updateModelEdges(root, camera) {
  const records = roots.get(root); if (!records?.length) return;
  root.updateWorldMatrix(true, true); camera.getWorldPosition(tempWorldCamera); camera.getWorldDirection(tempDirection);
  const cameraValues=[tempWorldCamera.x,tempWorldCamera.y,tempWorldCamera.z,tempDirection.x,tempDirection.y,tempDirection.z,camera.isOrthographicCamera?1:0];
  for (const record of records) {
    const object = record.object;
    let changed=false;const matrix=object.matrixWorld.elements;
    for(let i=0;i<16;i++)if(record.lastMatrix[i]!==matrix[i]){changed=true;break;}
    if(!changed)for(let i=0;i<7;i++)if(record.lastCamera[i]!==cameraValues[i]){changed=true;break;}
    if(!changed)continue;
    record.lastMatrix.set(matrix);record.lastCamera.set(cameraValues);
    tempInverse.copy(object.matrixWorld).invert();
    const local = tempLocalCamera.copy(tempWorldCamera).applyMatrix4(tempInverse);
    const direction = tempLocalDirection.copy(tempDirection).transformDirection(tempInverse).negate();
    const { faces, vertices, smooth } = record.topology;
    for (let i = 0, face = 0; i < faces.length; i += 6, face++) {
      const vx = camera.isOrthographicCamera ? direction.x : local.x - faces[i + 3];
      const vy = camera.isOrthographicCamera ? direction.y : local.y - faces[i + 4];
      const vz = camera.isOrthographicCamera ? direction.z : local.z - faces[i + 5];
      record.signs[face] = faces[i] * vx + faces[i + 1] * vy + faces[i + 2] * vz >= 0 ? 1 : 0;
    }
    let count = 0;
    for (let i = 0; i < smooth.length; i += 4) {
      if (record.signs[smooth[i + 2]] === record.signs[smooth[i + 3]]) continue;
      for (let endpoint = 0; endpoint < 2; endpoint++) {
        const v = smooth[i + endpoint] * 3;
        record.positions[count++] = vertices[v]; record.positions[count++] = vertices[v + 1]; record.positions[count++] = vertices[v + 2];
      }
    }
    record.line.geometry.setDrawRange(0, count / 3); record.line.geometry.attributes.position.needsUpdate = true;
  }
}
