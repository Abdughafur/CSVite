import * as THREE from 'three';
import type { WeaponId } from './weapons';

const materials = new Map<number, THREE.MeshLambertMaterial>();

function mat(color: number): THREE.MeshLambertMaterial {
  let m = materials.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    materials.set(color, m);
  }
  return m;
}

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
const sphereGeo = new THREE.SphereGeometry(0.5, 10, 8);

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
    box(g, 0.072, 0.095, 0.34, STEEL, 0, 0.02, -0.14);
    cyl(g, 0.036, 0.32, DARK, 0, 0.065, -0.15);
    box(g, 0.06, 0.02, 0.16, DARK, 0, 0.085, -0.2);
    cyl(g, 0.016, 0.36, 0x191b1c, 0, 0.03, -0.48);
    cyl(g, 0.019, 0.07, 0x212325, 0, 0.03, -0.66);
    box(g, 0.032, 0.05, 0.07, DARK, 0, 0.045, -0.38);
    box(g, 0.055, 0.055, 0.23, WOOD, 0, 0.025, -0.34);
    box(g, 0.045, 0.04, 0.2, WOOD_DARK, 0, 0.07, -0.33);
    // front sight and gas block
    box(g, 0.014, 0.075, 0.02, DARK, 0, 0.085, -0.47);
    box(g, 0.03, 0.03, 0.05, DARK, 0, 0.055, -0.42);
    // receiver top rail + rear sight
    box(g, 0.05, 0.014, 0.12, DARK, 0, 0.078, -0.05);
    box(g, 0.04, 0.026, 0.03, STEEL, 0, 0.086, 0.01);
    // stock
    box(g, 0.048, 0.075, 0.3, WOOD, 0, -0.005, 0.24, 0.06);
    box(g, 0.052, 0.095, 0.035, WOOD_DARK, 0, -0.02, 0.39);
    // pistol grip
    box(g, 0.042, 0.14, 0.062, WOOD_DARK, 0, -0.09, 0.06, 0.32);
    // trigger guard
    box(g, 0.012, 0.05, 0.11, DARK, 0, -0.06, 0.0);
    box(g, 0.03, 0.012, 0.1, DARK, 0, -0.085, -0.02);
    // curved magazine
    box(mag, 0.055, 0.15, 0.085, WOOD_DARK, 0, -0.06, 0, -0.12);
    box(mag, 0.05, 0.13, 0.08, WOOD_DARK, 0, -0.19, 0.02, -0.35);
    box(mag, 0.045, 0.1, 0.075, 0x53310f, 0, -0.3, 0.06, -0.6);
    mag.position.set(0, -0.13, -0.15);
    g.add(mag);
    // charging handle
    box(bolt, 0.02, 0.02, 0.05, METAL, 0, 0.045, 0.04);
    g.add(bolt);
    muzzle.position.set(0, 0.03, -0.7);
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

/** First person hands and sleeves, placed on the grip and the handguard. */
export function buildHands(sleeveColor = 0x2f3b4a, gloveColor = 0x23262a): THREE.Group {
  const hands = new THREE.Group();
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
