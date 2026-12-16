import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WeaponId } from './weapons';

// ---------------------------------------------------------------------------
// Asset tracking (shared geometries, materials and textures are disposed once
// by the engine when it is destroyed).
// ---------------------------------------------------------------------------

const assetGeometries = new Set<THREE.BufferGeometry>();
const assetMaterials = new Set<THREE.Material>();
const assetTextures = new Set<THREE.Texture>();

/** True when a geometry belongs to the shared gun asset cache. */
export function isGunAssetGeometry(geo: THREE.BufferGeometry): boolean {
  return assetGeometries.has(geo);
}

/** Free every shared gun geometry, material and texture. Assets rebuild on next use. */
export function disposeGunAssets(): void {
  for (const t of assetTextures) t.dispose();
  for (const m of assetMaterials) m.dispose();
  for (const g of assetGeometries) g.dispose();
  assetTextures.clear();
  assetMaterials.clear();
  assetGeometries.clear();
  materials.clear();
  stdMaterials.clear();
  textures.clear();
  geoCache.clear();
  mergedCache.clear();
  akPartsCache = null;
  for (const g of [boxGeo, cylGeo, sphereGeo]) assetGeometries.add(g);
}

const materials = new Map<number, THREE.MeshLambertMaterial>();

function mat(color: number): THREE.MeshLambertMaterial {
  let m = materials.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    materials.set(color, m);
    assetMaterials.add(m);
  }
  return m;
}

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
const sphereGeo = new THREE.SphereGeometry(0.5, 10, 8);
assetGeometries.add(boxGeo);
assetGeometries.add(cylGeo);
assetGeometries.add(sphereGeo);

function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  color: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(boxGeo, mat(color));
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function cyl(
  parent: THREE.Object3D,
  r: number,
  len: number,
  color: number,
  x: number,
  y: number,
  z: number,
  axis: 'x' | 'y' | 'z' = 'z',
): THREE.Mesh {
  const m = new THREE.Mesh(cylGeo, mat(color));
  m.scale.set(r * 2, len, r * 2);
  m.position.set(x, y, z);
  if (axis === 'z') m.rotation.x = Math.PI / 2;
  else if (axis === 'x') m.rotation.z = Math.PI / 2;
  parent.add(m);
  return m;
}

function ball(parent: THREE.Object3D, r: number, color: number, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(sphereGeo, mat(color));
  m.scale.setScalar(r * 2);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------------------
// Shared asset helpers (geometry / material caches) for the detailed AK-47.
// ---------------------------------------------------------------------------

const geoCache = new Map<string, THREE.BufferGeometry>();

function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    assetGeometries.add(g);
    geoCache.set(key, g);
  }
  return g;
}

function r3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const rr = Math.max(0.0005, Math.min(r, w / 2, h / 2));
  const x = -w / 2;
  const y = -h / 2;
  const s = new THREE.Shape();
  s.moveTo(x + rr, y);
  s.lineTo(x + w - rr, y);
  s.quadraticCurveTo(x + w, y, x + w, y + rr);
  s.lineTo(x + w, y + h - rr);
  s.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  s.lineTo(x + rr, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - rr);
  s.lineTo(x, y + rr);
  s.quadraticCurveTo(x, y, x + rr, y);
  return s;
}

/** Rounded box centred on its origin. Axes: w = X, h = Y, d = Z. */
function roundedBoxGeo(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const key = `rb:${r3(w)}:${r3(h)}:${r3(d)}:${r3(r)}`;
  return geo(key, () => {
    const b = Math.min(r, d * 0.45, w * 0.45, h * 0.45);
    const shape = roundedRectShape(w - b * 2, h - b * 2, Math.max(0.0005, r - b));
    const depth = Math.max(0.0008, d - b * 2);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: b > 0.0008,
      bevelSize: b,
      bevelThickness: b,
      bevelSegments: 2,
      curveSegments: 4,
      steps: 1,
    });
    g.translate(0, 0, -(depth / 2));
    g.computeVertexNormals();
    return g;
  });
}

/**
 * Extrude a side profile along X.
 * The shape uses X = weapon Z (forward is negative) and Y = weapon Y.
 * Width is the total thickness along weapon X, including the bevel.
 */
function profileGeo(key: string, shape: THREE.Shape, width: number, bevel: number): THREE.BufferGeometry {
  return geo(key, () => {
    const b = Math.min(bevel, width * 0.45);
    const depth = Math.max(0.0008, width - b * 2);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: b > 0.0008,
      bevelSize: b,
      bevelThickness: b,
      bevelSegments: 2,
      curveSegments: 6,
      steps: 1,
    });
    g.rotateY(-Math.PI / 2);
    g.translate(depth / 2, 0, 0);
    g.computeVertexNormals();
    return g;
  });
}

function polyShape(points: Array<[number, number]>): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) s.lineTo(points[i][0], points[i][1]);
  s.closePath();
  return s;
}

function roundCylGeo(r: number, len: number, seg = 14): THREE.BufferGeometry {
  const key = `rc:${r3(r)}:${r3(len)}:${seg}`;
  return geo(key, () => new THREE.CylinderGeometry(r, r, len, seg, 1));
}

function taperGeo(rTop: number, rBottom: number, len: number, seg = 10): THREE.BufferGeometry {
  const key = `tc:${r3(rTop)}:${r3(rBottom)}:${r3(len)}:${seg}`;
  return geo(key, () => new THREE.CylinderGeometry(rTop, rBottom, len, seg, 1));
}

function capsuleGeo(r: number, len: number, radial = 8): THREE.BufferGeometry {
  const key = `cap:${r3(r)}:${r3(len)}:${radial}`;
  return geo(key, () => new THREE.CapsuleGeometry(r, len, 3, radial));
}

function torusGeo(radius: number, tube: number): THREE.BufferGeometry {
  const key = `tor:${r3(radius)}:${r3(tube)}`;
  return geo(key, () => new THREE.TorusGeometry(radius, tube, 6, 12));
}

function part(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

// Static parts are merged per material into a few cached meshes. This keeps
// the draw call count low, and every AK instance shares the same geometry.
interface MergedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

interface PartSpec {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrix: THREE.Matrix4;
}

function spec(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
): PartSpec {
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1),
  );
  return { geometry, material, matrix };
}

const mergedCache = new Map<string, MergedPart[]>();

function mergeParts(key: string, specs: PartSpec[]): MergedPart[] {
  const cached = mergedCache.get(key);
  if (cached) return cached;
  const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const s of specs) {
    const g = s.geometry.index ? s.geometry.toNonIndexed() : s.geometry.clone();
    g.applyMatrix4(s.matrix);
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    }
    const list = groups.get(s.material);
    if (list) list.push(g);
    else groups.set(s.material, [g]);
  }
  const out: MergedPart[] = [];
  let i = 0;
  for (const [material, list] of groups) {
    let merged: THREE.BufferGeometry | null = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (!merged) merged = list[0];
    if (list.length > 1) for (const g of list) g.dispose();
    merged.computeBoundingSphere();
    assetGeometries.add(merged);
    geoCache.set(`${key}:${i}`, merged);
    out.push({ geometry: merged, material });
    i++;
  }
  mergedCache.set(key, out);
  return out;
}

// ---------------------------------------------------------------------------
// Procedural texture + material caches (no external assets).
// ---------------------------------------------------------------------------

const textures = new Map<string, THREE.CanvasTexture | null>();
const stdMaterials = new Map<string, THREE.MeshStandardMaterial>();

function variationTexture(kind: 'wood' | 'polymer' | 'metal'): THREE.CanvasTexture | null {
  const cached = textures.get(kind);
  if (cached !== undefined) return cached;
  if (typeof document === 'undefined') {
    textures.set(kind, null);
    return null;
  }
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    textures.set(kind, null);
    return null;
  }
  const img = ctx.createImageData(size, size);
  let seed = kind === 'wood' ? 0x1a2b3c4d : kind === 'polymer' ? 0x5e6f7a8b : 0x0badf00d;
  const rnd = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v: number;
      if (kind === 'wood') {
        // Long grain streaks along U with soft waves.
        const wave = Math.sin(y * 0.55 + Math.sin(x * 0.11) * 2.2) * 0.5 + 0.5;
        const fine = Math.sin(y * 2.1 + Math.sin(x * 0.05) * 1.4) * 0.5 + 0.5;
        const streak = rnd() < 0.08 ? -18 : 0;
        v = 196 + wave * 34 + fine * 14 + rnd() * 10 + streak;
      } else if (kind === 'polymer') {
        // Fine speckle for the grip.
        v = 206 + rnd() * 42;
      } else {
        // Brushed metal.
        v = 220 + Math.sin(y * 0.7) * 6 + rnd() * 22;
      }
      const c = Math.max(0, Math.min(255, Math.round(v)));
      const i = (y * size + x) * 4;
      img.data[i] = c;
      img.data[i + 1] = c;
      img.data[i + 2] = c;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const rep = kind === 'wood' ? 3 : kind === 'polymer' ? 6 : 4;
  tex.repeat.set(rep, rep);
  tex.needsUpdate = true;
  assetTextures.add(tex);
  textures.set(kind, tex);
  return tex;
}

function stdMat(
  key: string,
  color: number,
  roughness: number,
  metalness: number,
  tex?: 'wood' | 'polymer' | 'metal',
): THREE.MeshStandardMaterial {
  let m = stdMaterials.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      map: tex ? variationTexture(tex) : null,
    });
    stdMaterials.set(key, m);
    assetMaterials.add(m);
  }
  return m;
}

interface AkMats {
  wood: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  steelLight: THREE.MeshStandardMaterial;
  mag: THREE.MeshStandardMaterial;
  magRib: THREE.MeshStandardMaterial;
  poly: THREE.MeshStandardMaterial;
  cavity: THREE.MeshStandardMaterial;
  glove: THREE.MeshStandardMaterial;
  gloveDark: THREE.MeshStandardMaterial;
  glovePanel: THREE.MeshStandardMaterial;
}

function akMaterials(): AkMats {
  return {
    wood: stdMat('ak-wood', 0x412517, 0.65, 0.02, 'wood'),
    woodDark: stdMat('ak-wood-dark', 0x321c12, 0.69, 0.02, 'wood'),
    steel: stdMat('ak-steel', 0x34383c, 0.5, 0.35, 'metal'),
    steelDark: stdMat('ak-steel-dark', 0x24272a, 0.54, 0.42, 'metal'),
    steelLight: stdMat('ak-steel-light', 0x5e636a, 0.42, 0.55, 'metal'),
    mag: stdMat('ak-mag', 0x302e2a, 0.58, 0.4, 'metal'),
    magRib: stdMat('ak-mag-rib', 0x3b3630, 0.54, 0.45, 'metal'),
    poly: stdMat('ak-poly', 0x262422, 0.88, 0.04, 'polymer'),
    cavity: stdMat('ak-cavity', 0x0c0d0f, 0.95, 0.0),
    glove: stdMat('ak-glove', 0x2d3034, 0.92, 0.02, 'polymer'),
    gloveDark: stdMat('ak-glove-dark', 0x1e2023, 0.94, 0.02, 'polymer'),
    glovePanel: stdMat('ak-glove-panel', 0x3a3f46, 0.86, 0.04, 'polymer'),
  };
}

// ---------------------------------------------------------------------------
// AK-47 builder. The barrel points to -Z, the grip sits near the origin.
// Sight line is at about y = 0.098, muzzle at z = -0.765.
// ---------------------------------------------------------------------------

interface AkParts {
  static: MergedPart[];
  mag: MergedPart[];
  bolt: MergedPart[];
}

let akPartsCache: AkParts | null = null;

function getAkParts(): AkParts {
  if (akPartsCache) return akPartsCache;
  const M = akMaterials();
  const staticSpecs: PartSpec[] = [];
  const magSpecs: PartSpec[] = [];
  const boltSpecs: PartSpec[] = [];

  const addTo = (
    list: PartSpec[],
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void => {
    list.push(spec(geometry, material, x, y, z, rx, ry, rz));
  };
  const add = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void => addTo(staticSpecs, geometry, material, x, y, z, rx, ry, rz);

  const rbox = (
    w: number,
    h: number,
    d: number,
    r: number,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void => add(roundedBoxGeo(w, h, d, r), material, x, y, z, rx, ry, rz);

  const cylZ = (r: number, len: number, material: THREE.Material, x: number, y: number, z: number, seg = 14): void =>
    add(roundCylGeo(r, len, seg), material, x, y, z, Math.PI / 2, 0, 0);

  const cylX = (r: number, len: number, material: THREE.Material, x: number, y: number, z: number, seg = 10): void =>
    add(roundCylGeo(r, len, seg), material, x, y, z, 0, 0, Math.PI / 2);

  // ----- Receiver -----------------------------------------------------------
  rbox(0.060, 0.082, 0.280, 0.006, M.steel, 0, 0.022, -0.075);
  rbox(0.052, 0.018, 0.150, 0.004, M.steelDark, 0, -0.020, 0.000);
  // Stamped side reinforcement above the magazine well.
  rbox(0.063, 0.012, 0.110, 0.004, M.steelDark, 0, -0.006, -0.120);

  // Dust cover (rounded top) with rear cap and top rib.
  cylZ(0.029, 0.225, M.steel, 0, 0.047, -0.060, 18);
  rbox(0.056, 0.058, 0.024, 0.008, M.steel, 0, 0.040, 0.054);
  rbox(0.012, 0.005, 0.200, 0.002, M.steelDark, 0, 0.076, -0.062);

  // Rear sight block, leaf and notch ears.
  rbox(0.050, 0.024, 0.072, 0.004, M.steelDark, 0, 0.078, -0.164);
  rbox(0.034, 0.007, 0.086, 0.002, M.steel, 0, 0.0935, -0.166, -0.045);
  rbox(0.038, 0.006, 0.014, 0.002, M.steelLight, 0, 0.091, -0.178);
  rbox(0.010, 0.010, 0.014, 0.002, M.steelDark, -0.012, 0.098, -0.130);
  rbox(0.010, 0.010, 0.014, 0.002, M.steelDark, 0.012, 0.098, -0.130);

  // Ejection port with bolt carrier visible inside.
  rbox(0.004, 0.024, 0.072, 0.0015, M.cavity, 0.0295, 0.048, -0.090);
  rbox(0.004, 0.011, 0.062, 0.0015, M.steelLight, 0.0310, 0.047, -0.090);

  // Selector lever on the right side.
  const selector = polyShape([
    [0.022, 0.032],
    [-0.104, 0.026],
    [-0.116, 0.008],
    [-0.102, 0.000],
    [-0.090, 0.014],
    [0.022, 0.021],
  ]);
  add(profileGeo('ak-selector', selector, 0.004, 0.001), M.steelDark, 0.032, 0, 0);
  cylX(0.0055, 0.016, M.steelLight, 0.039, 0.020, -0.100);

  // Rivets on both receiver sides.
  const rivets: Array<[number, number]> = [
    [0.032, 0.006],
    [-0.018, 0.006],
    [-0.062, 0.000],
    [-0.120, 0.006],
    [-0.172, 0.006],
    [-0.080, 0.036],
  ];
  for (const side of [-1, 1]) {
    for (const [z, y] of rivets) {
      cylX(0.0036, 0.004, M.steelLight, side * 0.0305, y, z, 8);
    }
  }

  // Magazine release paddle behind the magazine.
  rbox(0.014, 0.036, 0.010, 0.002, M.steelLight, 0, -0.030, -0.026, -0.22);

  // ----- Stock --------------------------------------------------------------
  const stockShape = polyShape([
    [0.055, 0.058],
    [0.250, 0.050],
    [0.452, 0.032],
    [0.470, 0.012],
    [0.472, -0.058],
    [0.462, -0.084],
    [0.436, -0.094],
    [0.240, -0.052],
    [0.090, -0.016],
    [0.055, -0.010],
  ]);
  add(profileGeo('ak-stock', stockShape, 0.040, 0.006), M.wood);
  // Butt plate.
  const buttShape = polyShape([
    [0.470, 0.026],
    [0.480, 0.018],
    [0.482, -0.060],
    [0.474, -0.082],
    [0.466, -0.082],
    [0.468, -0.058],
    [0.468, 0.014],
  ]);
  add(profileGeo('ak-buttplate', buttShape, 0.043, 0.003), M.steelDark);
  cylZ(0.004, 0.005, M.steelLight, 0, 0.010, 0.483, 8);
  cylZ(0.004, 0.005, M.steelLight, 0, -0.066, 0.483, 8);
  // Sling swivel under the stock.
  add(torusGeo(0.009, 0.0022), M.steelDark, 0, -0.104, 0.372, 0, Math.PI / 2, 0);

  // ----- Pistol grip --------------------------------------------------------
  const gripShape = polyShape([
    [0.040, 0.008],
    [0.098, 0.008],
    [0.126, -0.070],
    [0.152, -0.132],
    [0.104, -0.146],
    [0.076, -0.072],
  ]);
  add(profileGeo('ak-grip', gripShape, 0.036, 0.006), M.poly);
  rbox(0.040, 0.066, 0.056, 0.014, M.poly, 0, -0.066, 0.106, -0.31);
  // Grip grooves on the front strap.
  for (let i = 0; i < 3; i++) {
    rbox(0.038, 0.006, 0.014, 0.002, M.gloveDark, 0, -0.040 - i * 0.030, 0.088 + i * 0.010, -0.31);
  }

  // ----- Trigger group ------------------------------------------------------
  rbox(0.012, 0.036, 0.009, 0.002, M.steelDark, 0, -0.031, -0.004);
  rbox(0.012, 0.007, 0.108, 0.002, M.steelDark, 0, -0.057, 0.046);
  rbox(0.012, 0.022, 0.009, 0.002, M.steelDark, 0, -0.046, 0.097);
  rbox(0.007, 0.034, 0.007, 0.002, M.steelLight, 0, -0.030, 0.036, 0.28);

  // ----- Handguard ----------------------------------------------------------
  // Front trunnion / handguard ferrule.
  rbox(0.050, 0.058, 0.028, 0.006, M.steelDark, 0, 0.030, -0.214);
  // Wooden lower handguard with palm swell.
  const lowerShape = polyShape([
    [-0.212, 0.046],
    [-0.300, 0.050],
    [-0.392, 0.042],
    [-0.406, 0.024],
    [-0.400, 0.004],
    [-0.320, -0.008],
    [-0.235, -0.006],
    [-0.212, 0.010],
  ]);
  add(profileGeo('ak-handguard-lower', lowerShape, 0.050, 0.006), M.wood);
  rbox(0.052, 0.008, 0.120, 0.003, M.woodDark, 0, -0.005, -0.302);

  // Gas tube and wooden upper handguard.
  cylZ(0.015, 0.205, M.steelDark, 0, 0.062, -0.315);
  rbox(0.050, 0.038, 0.120, 0.014, M.wood, 0, 0.058, -0.262);
  rbox(0.056, 0.044, 0.010, 0.005, M.steelDark, 0, 0.060, -0.199);
  rbox(0.054, 0.040, 0.009, 0.004, M.woodDark, 0, 0.058, -0.322);
  // Handguard retainer band and its lever.
  rbox(0.050, 0.066, 0.014, 0.004, M.steelDark, 0, 0.026, -0.406);
  rbox(0.010, 0.024, 0.012, 0.002, M.steelLight, 0.022, 0.010, -0.406, 0, 0, 0.25);
  // Sling swivel under the barrel.
  add(torusGeo(0.008, 0.002), M.steelDark, 0, -0.022, -0.404, 0, Math.PI / 2, 0);

  // ----- Gas block, barrel, front sight, muzzle ------------------------------
  rbox(0.026, 0.050, 0.036, 0.004, M.steelDark, 0, 0.048, -0.424, 0.28);
  cylZ(0.0115, 0.300, M.steelDark, 0, 0.032, -0.556);
  cylZ(0.0135, 0.040, M.steelDark, 0, 0.032, -0.464);
  // Cleaning rod under the barrel.
  cylZ(0.0045, 0.220, M.steelLight, 0, 0.014, -0.506);
  rbox(0.012, 0.014, 0.014, 0.003, M.steelLight, 0, 0.014, -0.618);
  // Front sight base, tower, ears and post.
  rbox(0.030, 0.032, 0.044, 0.004, M.steelDark, 0, 0.040, -0.636);
  rbox(0.018, 0.048, 0.026, 0.003, M.steelDark, 0, 0.070, -0.636, 0.05);
  rbox(0.007, 0.024, 0.020, 0.002, M.steelDark, -0.010, 0.098, -0.636, 0.05);
  rbox(0.007, 0.024, 0.020, 0.002, M.steelDark, 0.010, 0.098, -0.636, 0.05);
  add(roundCylGeo(0.0022, 0.022, 8), M.steelLight, 0, 0.098, -0.636);
  // Bayonet lug.
  rbox(0.012, 0.014, 0.030, 0.003, M.steelDark, 0, 0.018, -0.652);
  // Muzzle brake with front ring.
  cylZ(0.016, 0.056, M.steelDark, 0, 0.032, -0.716, 16);
  cylZ(0.0172, 0.010, M.steel, 0, 0.032, -0.744, 16);
  rbox(0.010, 0.004, 0.034, 0.0015, M.cavity, 0, 0.049, -0.716);
  rbox(0.034, 0.004, 0.010, 0.0015, M.cavity, 0.016, 0.032, -0.716);

  // ----- Charging handle (bolt group) ---------------------------------------
  addTo(boltSpecs, roundCylGeo(0.005, 0.034, 10), M.steelLight, 0.043, 0.047, -0.074, 0, 0, Math.PI / 2);
  addTo(boltSpecs, roundCylGeo(0.0085, 0.016, 10), M.steel, 0.062, 0.047, -0.074, 0, 0, Math.PI / 2);
  addTo(boltSpecs, capsuleGeo(0.0085, 0.004, 10), M.steel, 0.071, 0.047, -0.074, 0, 0, Math.PI / 2);

  // ----- Magazine (separate object, own transform) ---------------------------
  // Curved 30-round style profile built from a smooth centre line.
  const magShape = new THREE.Shape();
  const segs = 14;
  const centre = (t: number): { y: number; z: number; half: number } => ({
    y: -0.004 - 0.284 * t,
    z: -0.114 - 0.018 * t - 0.056 * t * t,
    half: 0.043 - 0.010 * t,
  });
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = centre(t);
    if (i === 0) magShape.moveTo(c.z - c.half, c.y);
    else magShape.lineTo(c.z - c.half, c.y);
  }
  for (let i = segs; i >= 0; i--) {
    const t = i / segs;
    const c = centre(t);
    magShape.lineTo(c.z + c.half, c.y);
  }
  magShape.closePath();
  addTo(magSpecs, profileGeo('ak-magazine', magShape, 0.036, 0.004), M.mag);

  // Stamped cross ribs along the magazine body.
  for (const t of [0.28, 0.56, 0.82]) {
    const c = centre(t);
    const tilt = 0.24 + t * 0.34;
    addTo(magSpecs, roundedBoxGeo(0.041, 0.010, 0.064 - t * 0.012, 0.0035), M.magRib, 0, c.y, c.z, tilt);
  }
  const tip = centre(1);
  addTo(magSpecs, roundedBoxGeo(0.040, 0.011, 0.068, 0.003), M.steel, 0, tip.y - 0.003, tip.z + 0.001, 0.34);
  // Magazine top collar.
  addTo(magSpecs, roundedBoxGeo(0.039, 0.012, 0.088, 0.003), M.magRib, 0, -0.006, -0.114);

  akPartsCache = {
    static: mergeParts('ak-static', staticSpecs),
    mag: mergeParts('ak-mag', magSpecs),
    bolt: mergeParts('ak-bolt', boltSpecs),
  };
  return akPartsCache;
}

function buildAk47(g: THREE.Group, mag: THREE.Group, bolt: THREE.Group): void {
  const parts = getAkParts();
  for (const p of parts.static) g.add(new THREE.Mesh(p.geometry, p.material));
  for (const p of parts.mag) mag.add(new THREE.Mesh(p.geometry, p.material));
  for (const p of parts.bolt) bolt.add(new THREE.Mesh(p.geometry, p.material));
}

export interface GunModel {
  group: THREE.Group;
  muzzle: THREE.Object3D;
  /** Magazine group, animated during reloads by the character rig. */
  mag: THREE.Group;
  /** Bolt / slide group. */
  bolt: THREE.Object3D;
}

const STEEL = 0x2b2d2f;
const DARK = 0x1c1e20;
const WOOD = 0x53381a;
const WOOD_DARK = 0x3c2710;
const POLY = 0x34382f;
const METAL = 0x757a80;

/**
 * Low poly 3D weapon. The barrel points to -Z, the grip is at the origin.
 */
export function buildGun(id: WeaponId): GunModel {
  const g = new THREE.Group();
  const muzzle = new THREE.Object3D();
  const mag = new THREE.Group();
  const bolt = new THREE.Group();

  if (id === 'ak47') {
    buildAk47(g, mag, bolt);
    g.add(mag);
    g.add(bolt);
    muzzle.position.set(0, 0.032, -0.775);
  } else if (id === 'deagle') {
    box(g, 0.046, 0.058, 0.27, METAL, 0, 0.045, -0.1);
    box(g, 0.038, 0.052, 0.23, 0xc6c9cc, 0, 0.045, -0.08);
    cyl(g, 0.012, 0.16, 0x4a4e52, 0, 0.042, -0.2);
    cyl(g, 0.015, 0.03, 0x33363a, 0, 0.042, -0.29);
    box(g, 0.044, 0.024, 0.24, STEEL, 0, 0.006, -0.08);
    // grip
    box(g, 0.042, 0.115, 0.06, 0x2a2c2e, 0, -0.07, 0.045, 0.3);
    box(g, 0.044, 0.012, 0.05, 0x1b1c1d, 0, -0.125, 0.065, 0.3);
    // trigger guard
    box(g, 0.014, 0.012, 0.08, STEEL, 0, -0.03, -0.01);
    box(g, 0.014, 0.03, 0.012, STEEL, 0, -0.02, -0.045);
    // hammer + rear sight
    box(g, 0.02, 0.026, 0.024, 0x3e4245, 0, 0.06, 0.035);
    box(g, 0.026, 0.014, 0.02, 0x1b1c1d, 0, 0.076, 0.02);
    // slide serrations
    for (let i = 0; i < 3; i++) box(g, 0.048, 0.03, 0.004, 0x9aa0a6, 0, 0.045, 0.0 + i * 0.014);
    mag.position.set(0, -0.12, 0.045);
    g.add(mag);
    box(bolt, 0.05, 0.032, 0.015, 0x8f959b, 0, 0.045, 0.045);
    g.add(bolt);
    muzzle.position.set(0, 0.042, -0.3);
  } else if (id === 'awp') {
    // AWP: long green stock, scope, bolt action
    box(g, 0.062, 0.13, 0.42, 0x2f3a2c, 0, -0.01, 0.3);
    box(g, 0.07, 0.1, 0.12, 0x2a3326, 0, 0.02, 0.5);
    box(g, 0.075, 0.085, 0.42, 0x3a4433, 0, 0.03, -0.02);
    box(g, 0.08, 0.045, 0.3, 0x2a3326, 0, 0.095, 0.12);
    box(g, 0.055, 0.05, 0.12, 0x232b1f, 0, 0.06, 0.3);
    cyl(g, 0.014, 0.62, 0x1c1f1c, 0, 0.04, -0.55);
    cyl(g, 0.019, 0.08, 0x111311, 0, 0.04, -0.9);
    // scope
    cyl(g, 0.03, 0.3, 0x181a18, 0, 0.135, -0.05);
    cyl(g, 0.036, 0.06, 0x242824, 0, 0.135, -0.2);
    cyl(g, 0.034, 0.05, 0x242824, 0, 0.135, 0.1);
    const lens = cyl(g, 0.028, 0.01, 0x7fb0c8, 0, 0.135, -0.215);
    lens.rotation.x = Math.PI / 2;
    box(g, 0.02, 0.05, 0.03, 0x2a2c2a, 0, 0.1, -0.16);
    box(g, 0.02, 0.05, 0.03, 0x2a2c2a, 0, 0.1, 0.06);
    // bolt handle
    box(g, 0.1, 0.018, 0.018, 0x3a3d3a, 0.075, 0.045, 0.11, 0, 0, 0.35);
    ball(g, 0.018, 0x222528, 0.12, 0.06, 0.11);
    // magazine and grip
    box(g, 0.055, 0.1, 0.13, 0x242a20, 0, -0.09, -0.02);
    box(g, 0.05, 0.12, 0.06, 0x232a1f, 0, -0.06, 0.16, 0.22);
    box(g, 0.012, 0.045, 0.09, 0x1a1c1a, 0, -0.035, 0.22);
    mag.position.set(0, -0.14, -0.02);
    g.add(mag);
    box(bolt, 0.02, 0.02, 0.06, METAL, 0.06, 0.045, 0.09);
    g.add(bolt);
    muzzle.position.set(0, 0.04, -0.95);
  } else if (id === 'knife') {
    // knife: blade, guard, grip
    box(g, 0.018, 0.05, 0.34, 0xc8ced6, 0, 0.03, -0.28);
    box(g, 0.012, 0.04, 0.1, 0xdde3ea, 0, 0.045, -0.44, -0.06);
    box(g, 0.02, 0.075, 0.05, 0xb6bcc4, 0, 0.015, -0.34);
    box(g, 0.03, 0.05, 0.12, 0x23262a, 0, 0.01, 0.0);
    box(g, 0.075, 0.015, 0.03, 0x3a3f46, 0, 0.01, -0.09);
    box(g, 0.036, 0.055, 0.03, 0x2c3138, 0, 0.01, 0.08);
    box(g, 0.02, 0.03, 0.02, 0x1b1d20, 0, 0.01, 0.1);
    mag.position.set(0, -0.1, 0);
    g.add(mag);
    g.add(bolt);
    muzzle.position.set(0, 0.03, -0.48);
  } else {
    // M249 SAW
    box(g, 0.09, 0.1, 0.42, POLY, 0, 0.01, -0.1);
    box(g, 0.095, 0.035, 0.3, 0x2b2f26, 0, 0.07, -0.12);
    cyl(g, 0.017, 0.44, 0x1e2122, 0, 0.03, -0.52);
    cyl(g, 0.031, 0.3, 0x2a2e2a, 0, 0.03, -0.4);
    for (let i = 0; i < 4; i++) cyl(g, 0.034, 0.014, 0x1a1d1a, 0, 0.03, -0.28 - i * 0.075);
    cyl(g, 0.023, 0.09, 0x1a1c1c, 0, 0.03, -0.78);
    box(g, 0.03, 0.05, 0.06, DARK, 0, 0.075, -0.6);
    // ammo box
    box(g, 0.1, 0.13, 0.18, 0x3f4430, 0, -0.12, -0.03);
    box(g, 0.09, 0.02, 0.17, 0x565b40, 0, -0.055, -0.03);
    // grip and stock
    box(g, 0.045, 0.13, 0.06, 0x26291f, 0, -0.09, 0.12, 0.3);
    box(g, 0.05, 0.09, 0.28, POLY, 0, -0.005, 0.34, 0.05);
    box(g, 0.055, 0.12, 0.04, 0x2b2f26, 0, -0.02, 0.47);
    // carry handle
    box(g, 0.045, 0.028, 0.24, 0x2b2f26, 0, 0.13, -0.06);
    box(g, 0.02, 0.06, 0.03, 0x2b2f26, 0, 0.09, 0.04);
    box(g, 0.02, 0.06, 0.03, 0x2b2f26, 0, 0.09, -0.15);
    // bipod
    cyl(g, 0.008, 0.26, 0x1f1f1f, -0.06, -0.09, -0.55, 'y').rotation.z = 0.4;
    cyl(g, 0.008, 0.26, 0x1f1f1f, 0.06, -0.09, -0.55, 'y').rotation.z = -0.4;
    // feed tray
    box(g, 0.06, 0.04, 0.1, 0x2f3328, 0, 0.02, 0.02);
    mag.position.set(0, -0.19, -0.03);
    g.add(mag);
    box(bolt, 0.02, 0.02, 0.05, METAL, 0.055, 0.045, -0.02);
    g.add(bolt);
    muzzle.position.set(0, 0.03, -0.86);
  }

  g.add(muzzle);
  return { group: g, muzzle, mag, bolt };
}

// ---------------------------------------------------------------------------
// First person hands
// ---------------------------------------------------------------------------

function armSegment(
  specs: PartSpec[],
  material: THREE.Material,
  from: [number, number, number],
  to: [number, number, number],
  rFrom: number,
  rTo: number,
  seg = 10,
): void {
  const a = new THREE.Vector3(from[0], from[1], from[2]);
  const b = new THREE.Vector3(to[0], to[1], to[2]);
  const dir = b.clone().sub(a);
  const len = dir.length();
  dir.normalize();
  const center = a.clone().addScaledVector(dir, len / 2);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const matrix = new THREE.Matrix4().compose(center, quat, new THREE.Vector3(1, 1, 1));
  specs.push({ geometry: taperGeo(rTo, rFrom, r3(len), seg), material, matrix });
}

function sleeveMaterial(color: number, shade: number, texture: boolean): THREE.MeshStandardMaterial {
  // Keep the team colour difference, but mute it into a fabric tone.
  const c = new THREE.Color(color)
    .lerp(new THREE.Color(0x14161a), 0.22)
    .multiplyScalar(0.86 * shade);
  const key = `sleeve-${color.toString(16)}-${shade}`;
  return stdMat(key, c.getHex(), 0.96, 0.0, texture ? 'polymer' : undefined);
}

/** Left hand wrist pivot in gun space. The support hand arm rotates around this point. */
export const AK_LEFT_HAND_PIVOT: [number, number, number] = [-0.050, -0.046, -0.242];

interface HandParts {
  add: (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x?: number,
    y?: number,
    z?: number,
    rx?: number,
    ry?: number,
    rz?: number,
  ) => void;
  capsule: (
    r: number,
    len: number,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx?: number,
    ry?: number,
    rz?: number,
    radial?: number,
  ) => void;
}

function handParts(specs: PartSpec[]): HandParts {
  const add: HandParts['add'] = (geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    specs.push(spec(geometry, material, x, y, z, rx, ry, rz));
  };
  const capsule: HandParts['capsule'] = (r, len, material, x, y, z, rx = 0, ry = 0, rz = 0, radial = 8) =>
    add(capsuleGeo(r, len, radial), material, x, y, z, rx, ry, rz);
  return { add, capsule };
}

/** Detailed gloved arms and sleeves for the AK-47 (gun-space coordinates). */
function buildAkHands(hands: THREE.Group, sleeveColor: number): void {
  const M = akMaterials();
  const sleeve = sleeveMaterial(sleeveColor, 1.0, true);
  const sleeveShade = sleeveMaterial(sleeveColor, 0.78, true);

  // ----- Right hand on the pistol grip (fixed to the weapon) ----------------
  const rSpecs: PartSpec[] = [];
  const r = handParts(rSpecs);
  // Palm on the right side of the grip.
  r.add(roundedBoxGeo(0.040, 0.100, 0.076, 0.016), M.glove, 0.036, -0.070, 0.086, -0.28, 0, 0);
  // Back of hand pad and knuckle guard.
  r.add(roundedBoxGeo(0.014, 0.068, 0.056, 0.008), M.glovePanel, 0.053, -0.067, 0.092, -0.28, 0, 0);
  // Fingers wrapping around the front of the grip.
  const fingerY = [-0.031, -0.056, -0.081, -0.106];
  const fingerZ = [0.068, 0.074, 0.080, 0.086];
  for (let i = 0; i < 4; i++) {
    r.capsule(0.0105, 0.048, M.glove, 0.012, fingerY[i], fingerZ[i], 0, 0, 0, 8);
    // Knuckle bump at the right end.
    r.capsule(0.0115, 0.012, M.glovePanel, 0.040, fingerY[i] + 0.002, fingerZ[i] + 0.004, 0, 0, 0, 8);
  }
  // Thumb over the rear of the grip.
  r.capsule(0.0115, 0.040, M.glove, -0.002, -0.020, 0.120, 0, 0.25, 0.95, 8);
  // Glove cuff and forearm sleeve.
  const rWrist: [number, number, number] = [0.045, -0.132, 0.128];
  const rElbow: [number, number, number] = [0.190, -0.420, 0.455];
  armSegment(rSpecs, M.gloveDark, rWrist, [0.060, -0.160, 0.156], 0.029, 0.031, 10);
  armSegment(rSpecs, sleeveShade, [0.058, -0.156, 0.151], [0.078, -0.204, 0.202], 0.032, 0.034, 10);
  armSegment(rSpecs, sleeve, [0.074, -0.195, 0.191], rElbow, 0.031, 0.040, 10);

  const right = new THREE.Group();
  right.name = 'akHandRight';
  for (const p of mergeParts(`ak-hands-right-${sleeveColor}`, rSpecs)) {
    right.add(new THREE.Mesh(p.geometry, p.material));
  }
  hands.add(right);

  // ----- Left hand under the handguard (animated support hand) --------------
  const lSpecs: PartSpec[] = [];
  const l = handParts(lSpecs);
  // Palm under the left side of the handguard.
  l.add(roundedBoxGeo(0.042, 0.070, 0.094, 0.016), M.glove, -0.034, -0.012, -0.300, 0, 0, -0.18);
  l.add(roundedBoxGeo(0.012, 0.050, 0.068, 0.007), M.glovePanel, -0.055, -0.014, -0.300, 0, 0, -0.18);
  // Fingers wrapping under the handguard and up the right side.
  const lFingerZ = [-0.255, -0.282, -0.309, -0.336];
  for (let i = 0; i < 4; i++) {
    l.capsule(0.0105, 0.048, M.glove, -0.004, -0.020 - i * 0.001, lFingerZ[i], 0, 0, 0.18, 8);
    l.capsule(0.0115, 0.010, M.glovePanel, 0.031, -0.011 - i * 0.001, lFingerZ[i], 0, 0, 0.18, 8);
  }
  // Thumb along the left side of the handguard.
  l.capsule(0.0115, 0.040, M.glove, -0.032, 0.020, -0.278, Math.PI / 2, -0.12, 0, 8);
  // Glove cuff and forearm sleeve.
  const lWrist: [number, number, number] = [-0.050, -0.046, -0.242];
  // Long forearm so the sleeve always runs off the bottom edge, also while the hand holds the magazine down low.
  const lElbow: [number, number, number] = [-0.330, -0.600, 0.100];
  armSegment(lSpecs, M.gloveDark, lWrist, [-0.066, -0.077, -0.203], 0.029, 0.031, 10);
  armSegment(lSpecs, sleeveShade, [-0.064, -0.073, -0.208], [-0.087, -0.115, -0.150], 0.032, 0.034, 10);
  armSegment(lSpecs, sleeve, [-0.083, -0.108, -0.158], lElbow, 0.031, 0.040, 10);

  // The group sits on the wrist pivot, so rotations swing the hand around the
  // wrist and the baked gun-space geometry stays in place at rest.
  const left = new THREE.Group();
  left.name = 'akHandLeft';
  const pivot = AK_LEFT_HAND_PIVOT;
  left.position.set(pivot[0], pivot[1], pivot[2]);
  for (const p of mergeParts(`ak-hands-left-${sleeveColor}`, lSpecs)) {
    const m = new THREE.Mesh(p.geometry, p.material);
    m.position.set(-pivot[0], -pivot[1], -pivot[2]);
    left.add(m);
  }
  hands.add(left);
}

/** First person hands and sleeves, placed on the grip and the handguard. */
export function buildHands(sleeveColor = 0x2f3b4a, gloveColor = 0x23262a, weapon?: WeaponId): THREE.Group {
  const hands = new THREE.Group();
  if (weapon === 'ak47') {
    buildAkHands(hands, sleeveColor);
    return hands;
  }

  const skin = 0xb9825a;

  // right hand on the pistol grip
  const rHand = new THREE.Group();
  rHand.position.set(0.005, -0.045, 0.045);
  box(rHand, 0.075, 0.09, 0.1, gloveColor, 0, 0, 0);
  box(rHand, 0.022, 0.055, 0.035, skin, -0.04, 0.012, -0.03);
  box(rHand, 0.022, 0.05, 0.03, skin, 0.035, -0.005, -0.04);
  hands.add(rHand);

  // small dark cuff just behind the wrist so the arm is not cut off flat
  box(hands, 0.085, 0.05, 0.11, 0x2b2e33, 0.01, -0.115, 0.1, 0.5, 0, -0.2);

  // left hand on the handguard
  const lHand = new THREE.Group();
  lHand.position.set(-0.005, -0.04, -0.29);
  box(lHand, 0.075, 0.07, 0.12, gloveColor, 0, 0, 0);
  for (let i = 0; i < 3; i++) box(lHand, 0.05, 0.02, 0.028, skin, -0.018, 0.03, -0.045 + i * 0.033);
  hands.add(lHand);
  box(hands, 0.08, 0.05, 0.1, 0x2b2e33, -0.005, -0.11, -0.22, 0.5, 0, 0.2);

  return hands;
}
