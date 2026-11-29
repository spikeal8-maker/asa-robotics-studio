import * as THREE from 'three';

// Small printed labels use actual RGBA pixels, not a browser font or an HTML
// overlay. The same texture and depth-tested curved surface work in WebGL and
// the software renderer. These marks describe the cell format, not a brand.
const GLYPHS = {
  '0':['01110','11011','11011','11011','11011','11011','01110'],
  '1':['00100','01100','00100','00100','00100','00100','01110'],
  '3':['11110','00011','00011','01110','00011','00011','11110'],
  '2':['01110','11011','00011','00110','01100','11000','11111'],
  '4':['00011','00111','01111','11011','11111','00011','00011'],
  '5':['11111','11000','11000','11110','00011','00011','11110'],
  '6':['01110','11000','11000','11110','11011','11011','01110'],
  '7':['11111','00011','00110','00110','01100','01100','01100'],
  '8':['01110','11011','11011','01110','11011','11011','01110'],
  '9':['01110','11011','11011','01111','00011','00011','01110'],
  'A':['01110','11011','11011','11111','11011','11011','11011'],
  'B':['11110','11011','11011','11110','11011','11011','11110'],
  'C':['01111','11000','11000','11000','11000','11000','01111'],
  'D':['11110','11011','11011','11011','11011','11011','11110'],
  'E':['11111','11000','11000','11110','11000','11000','11111'],
  'F':['11111','11000','11000','11110','11000','11000','11000'],
  'G':['01111','11000','11000','11011','11011','11011','01111'],
  'H':['11011','11011','11011','11111','11011','11011','11011'],
  'I':['01110','00100','00100','00100','00100','00100','01110'],
  'K':['11011','11010','11100','11000','11100','11010','11011'],
  'L':['11000','11000','11000','11000','11000','11000','11111'],
  'M':['10001','11011','11111','10101','10001','10001','10001'],
  'O':['01110','11011','11011','11011','11011','11011','01110'],
  'U':['11011','11011','11011','11011','11011','11011','01110'],
  'N':['10001','11001','11001','10101','10011','10011','10001'],
  'R':['11110','11011','11011','11110','11100','11010','11011'],
  'P':['11110','11011','11011','11110','11000','11000','11000'],
  'S':['01111','11000','11000','01110','00011','00011','11110'],
  'T':['11111','00100','00100','00100','00100','00100','00100'],
  'V':['11011','11011','11011','11011','11011','01110','00100'],
  'Y':['11011','11011','01110','00100','00100','00100','00100'],
  ' ':['00000','00000','00000','00000','00000','00000','00000'],
  '+':['00000','00100','00100','11111','00100','00100','00000'],
  '-':['00000','00000','00000','11111','00000','00000','00000'],
};

export function makePrintedLabel(text, color = '#f4faf5') {
  const scale = 5, padding = 2, gridW = text.length * 6 - 1 + padding * 2;
  const width = gridW * scale, height = (7 + padding * 2) * scale;
  const pixels = new Uint8Array(width * height * 4), rgb = new THREE.Color(color).getRGB(new THREE.Color(), THREE.SRGBColorSpace);
  for (let n = 0; n < text.length; n++) {
    const rows = GLYPHS[text[n]] || GLYPHS['-'];
    for (let row = 0; row < 7; row++) for (let column = 0; column < 5; column++) {
      if (rows[row][column] !== '1') continue;
      for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) {
        const p = (((row + padding) * scale + y) * width + (n * 6 + column + padding) * scale + x) * 4;
        pixels[p] = Math.round(rgb.r * 255); pixels[p + 1] = Math.round(rgb.g * 255); pixels[p + 2] = Math.round(rgb.b * 255); pixels[p + 3] = 255;
      }
    }
  }
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace; texture.flipY = true;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false; texture.needsUpdate = true;
  return texture;
}

function printedMaterial(text, color) {
  return new THREE.MeshBasicMaterial({ color: '#ffffff', map: makePrintedLabel(text, color), transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
}

export function flatPrintedLabel(text, width, height, color = '#f4faf5') {
  const label = new THREE.Mesh(new THREE.PlaneGeometry(width, height), printedMaterial(text, color));
  label.name = `printed-${text}`; label.userData.noFeatureEdges = true; label.userData.printedLabel = text; label.renderOrder = 5;
  return label;
}

/** Cells in the attributed MakersPet model run along Z and have 9.075 mm radius. */
export function add18650Labels(root) {
  if (root.userData.labels18650) return root;
  root.userData.labels18650 = true;
  for (const cellX of [-.009925, .009925]) {
    const radius = .00912, centerY = .010465, length = .030, arc = .80, steps = 12;
    const positions = [], uv = [], indices = [];
    for (let row = 0; row <= steps; row++) {
      const angle = (row / steps - .5) * arc;
      for (let end = 0; end < 2; end++) {
        positions.push(cellX + Math.sin(angle) * radius, centerY + Math.cos(angle) * radius, (end - .5) * length);
        // Reading direction is along the cell; writing lies on the cylinder.
        uv.push(end, row / steps);
      }
    }
    for (let row = 0; row < steps; row++) { const a = row * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(indices); geometry.computeVertexNormals();
    const label = new THREE.Mesh(geometry, printedMaterial('18650', '#eefaf0'));
    label.name = 'cell-format-18650'; label.userData.noFeatureEdges = true; label.userData.printedLabel = '18650'; label.renderOrder = 5; root.add(label);
  }
  return root;
}
