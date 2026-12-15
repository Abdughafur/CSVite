import * as THREE from 'three';
import { buildGun, isGunAssetGeometry, type GunModel } from './gunModels';
import { WEAPONS, type HoldClass, type TeamId, type WeaponId } from './weapons';

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const sphereGeo = new THREE.SphereGeometry(0.5, 10, 8);
const planeGeo = new THREE.PlaneGeometry(0.34, 0.34);

const materialCache = new Map<number, THREE.MeshLambertMaterial>();

function mat(color: number): THREE.MeshLambertMaterial {
  let m = materialCache.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    materialCache.set(color, m);
  }
  return m;
}

const flashMat = new THREE.MeshBasicMaterial({
  color: 0xffd27a,
  transparent: true,
  opacity: 0.9,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  color: number,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const m = new THREE.Mesh(boxGeo, mat(color));
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function cyl(parent: THREE.Object3D, r: number, len: number, color: number, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(cylGeo, mat(color));
  m.scale.set(r * 2, len, r * 2);
  m.position.set(x, y, z);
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

type Headgear = 'helmet' | 'visor' | 'cap' | 'boonie' | 'beanie' | 'wrapped';

interface Look {
  skin: number;
  shirt: number;
  vest: number;
  pants: number;
  boots: number;
  gear: number;
  headgear: Headgear;
  helmet: number;
  backpack: boolean;
  scarf: boolean;
  kneepads: boolean;
  rolledSleeves: boolean;
  /** Extra body bulk, T models read wider. */
  bulk: number;
}

// CT: helmets, visors, blue-grey palette, heavy vests, backpacks.
// T: head wraps, caps, boonies, tan-brown palette, scarves, rolled sleeves.
const LOOKS: Record<TeamId, Look[]> = {
  ct: [
    {
      skin: 0xc08a5e, shirt: 0x33404e, vest: 0x24384f, pants: 0x212a34, boots: 0x1a1c1f,
      gear: 0x3f6fa8, headgear: 'visor', helmet: 0x2c3b4a, backpack: true, scarf: false, kneepads: true,
      rolledSleeves: false, bulk: 0.95,
    },
    {
      skin: 0x8d5f3f, shirt: 0x46525f, vest: 0x36414d, pants: 0x282f37, boots: 0x191b1e,
      gear: 0x5b7288, headgear: 'helmet', helmet: 0x232b33, backpack: false, scarf: false, kneepads: true,
      rolledSleeves: false, bulk: 0.98,
    },
    {
      skin: 0xd0a077, shirt: 0x76808a, vest: 0x5b6672, pants: 0x3f4750, boots: 0x272a2d,
      gear: 0x8494a3, headgear: 'visor', helmet: 0x4b5863, backpack: true, scarf: false, kneepads: false,
      rolledSleeves: false, bulk: 1.02,
    },
    {
      skin: 0x7a5236, shirt: 0x2c3540, vest: 0x2b425c, pants: 0x1e242b, boots: 0x141617,
      gear: 0x4d7aa5, headgear: 'helmet', helmet: 0x1f2933, backpack: true, scarf: false, kneepads: true,
      rolledSleeves: false, bulk: 0.94,
    },
  ],
  t: [
    {
      skin: 0xb9825a, shirt: 0x7a5230, vest: 0x6d4a28, pants: 0x3c3428, boots: 0x241f1a,
      gear: 0xa8763b, headgear: 'wrapped', helmet: 0x9c6a3c, backpack: false, scarf: true, kneepads: false,
      rolledSleeves: true, bulk: 1.03,
    },
    {
      skin: 0x8a5c3a, shirt: 0x5a4534, vest: 0x453626, pants: 0x2e2822, boots: 0x1d1a17,
      gear: 0x6b5238, headgear: 'cap', helmet: 0x2c2823, backpack: false, scarf: false, kneepads: false,
      rolledSleeves: true, bulk: 1.0,
    },
    {
      skin: 0xc49668, shirt: 0x6d6b4b, vest: 0x515236, pants: 0x3a3929, boots: 0x232219,
      gear: 0x7b7a55, headgear: 'boonie', helmet: 0x4a4933, backpack: true, scarf: true, kneepads: false,
      rolledSleeves: false, bulk: 1.05,
    },
    {
      skin: 0x6f4a2f, shirt: 0x4b3b2b, vest: 0x5c3f22, pants: 0x2b2620, boots: 0x181512,
      gear: 0x8f6432, headgear: 'beanie', helmet: 0x2a231c, backpack: false, scarf: true, kneepads: true,
      rolledSleeves: true, bulk: 0.98,
    },
  ],
};

export interface CharacterPose {
  speed: number;
  aiming: boolean;
  dead: boolean;
  crouch: boolean;
  airborne: boolean;
  reloading: boolean;
  reloadTime?: number;
  /** While dead: direction from the body to the shooter. */
  deathDir?: { x: number; z: number };
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

interface HoldPose {
  pos: [number, number, number];
  rotX: number;
  armLX: number;
  armRX: number;
  armLZ: number;
  armRZ: number;
  foreLX: number;
  foreRX: number;
}

const HOLDS: Record<HoldClass, HoldPose> = {
  rifle: { pos: [0.1, 0.3, -0.24], rotX: 0, armLX: 1.15, armRX: 1.0, armLZ: 0.5, armRZ: -0.1, foreLX: 0.15, foreRX: -0.45 },
  heavy: { pos: [0.12, 0.29, -0.26], rotX: -0.06, armLX: 1.2, armRX: 1.0, armLZ: 0.52, armRZ: -0.12, foreLX: 0.1, foreRX: -0.5 },
  sniper: { pos: [0.08, 0.31, -0.3], rotX: 0.02, armLX: 1.25, armRX: 1.05, armLZ: 0.42, armRZ: -0.08, foreLX: 0.12, foreRX: -0.4 },
  pistol: { pos: [0.16, 0.3, -0.22], rotX: 0.06, armLX: 0.95, armRX: 1.35, armLZ: 0.55, armRZ: -0.05, foreLX: 0.75, foreRX: -0.05 },
  knife: { pos: [0.18, 0.28, -0.16], rotX: 0.45, armLX: 0.25, armRX: 0.95, armLZ: 0.2, armRZ: -0.15, foreLX: 0.5, foreRX: -0.25 },
};

export class Character {
  readonly group: THREE.Group;
  readonly body: THREE.Group;
  private torso: THREE.Group;
  private head: THREE.Group;
  private armL: THREE.Group;
  private armR: THREE.Group;
  private foreL: THREE.Group;
  private foreR: THREE.Group;
  private legL: THREE.Group;
  private legR: THREE.Group;
  private kneeL: THREE.Group;
  private kneeR: THREE.Group;
  private weaponPivot: THREE.Group;
  private muzzleFlash: THREE.Mesh;
  private gun: GunModel | null = null;
  private detail: THREE.Object3D[] = [];
  private hold: HoldClass = 'rifle';
  private pistol = false;
  private phase = 0;
  private deadT = 0;
  private dead = false;
  private flashT = 0;
  private kick = 0;
  private landT = 0;
  private wasAir = false;
  private reloadT = -1;
  private reloadTotal = 2.4;
  private magRest = new THREE.Vector3(0, -0.13, 0);
  private magRestRotX = 0;
  private fallX = 1;
  private fallZ = 0;
  private lastDir = { x: 0, z: 1 };

  constructor(team: TeamId, weapon: WeaponId, variant = 0) {
    const looks = LOOKS[team];
    const look = looks[Math.abs(variant) % looks.length];
    const bulk = look.bulk;

    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);
    this.group.scale.setScalar(1.03);

    box(this.body, 0.34 * bulk, 0.2, 0.22, look.pants, 0, 0.95, 0);
    box(this.body, 0.37 * bulk, 0.09, 0.24, look.pants, 0, 0.87, 0);

    this.torso = new THREE.Group();
    this.torso.position.y = 0.99;
    this.body.add(this.torso);

    box(this.torso, 0.35 * bulk, 0.24, 0.22, look.shirt, 0, 0.12, 0);
    box(this.torso, 0.42 * bulk, 0.3, 0.24, look.shirt, 0, 0.34, 0);
    box(this.torso, 0.44 * bulk, 0.33, 0.27, look.vest, 0, 0.33, 0);
    box(this.torso, 0.35 * bulk, 0.06, 0.28, look.gear, 0, 0.45, 0);
    // chest pouches
    box(this.torso, 0.1, 0.09, 0.06, look.gear, -0.1, 0.25, -0.15);
    box(this.torso, 0.1, 0.09, 0.06, look.gear, 0.05, 0.25, -0.15);
    // shoulder pads
    ball(this.torso, 0.1 * bulk, look.vest, -0.255 * bulk, 0.44, 0);
    ball(this.torso, 0.1 * bulk, look.vest, 0.255 * bulk, 0.44, 0);

    if (team === 'ct') {
      // radio and antenna: CT signature
      box(this.torso, 0.09, 0.16, 0.07, 0x22262b, -0.16, 0.34, 0.15);
      box(this.torso, 0.012, 0.26, 0.012, 0x3a4147, -0.16, 0.53, 0.15);
      // gas mask pouch
      box(this.torso, 0.13, 0.1, 0.06, look.gear, 0.15, 0.2, 0.16);
    } else {
      // bandolier across the chest: T signature
      const strap = box(this.torso, 0.44 * bulk, 0.07, 0.29, look.gear, 0, 0.36, 0);
      strap.rotation.z = 0.42;
      for (let i = 0; i < 4; i++) {
        box(this.torso, 0.04, 0.055, 0.05, 0x8a6a3a, -0.16 + i * 0.1, 0.33 - i * 0.035, -0.15);
      }
    }

    if (look.backpack) {
      box(this.torso, 0.3, 0.3, 0.15, look.gear, 0, 0.34, 0.17);
      box(this.torso, 0.24, 0.08, 0.16, look.vest, 0, 0.5, 0.16);
    }
    if (look.scarf) {
      box(this.torso, 0.3 * bulk, 0.1, 0.25, look.gear, 0, 0.5, 0.01);
      const scarf = box(this.torso, 0.08, 0.24, 0.05, look.gear, 0.07, 0.4, -0.14);
      scarf.rotation.x = 0.1;
      this.detail.push(scarf);
    }

    cyl(this.torso, 0.055, 0.1, look.skin, 0, 0.54, 0);
    this.head = new THREE.Group();
    this.head.position.y = 0.59;
    this.torso.add(this.head);
    const skull = ball(this.head, 0.108, look.skin, 0, 0.06, 0);
    skull.scale.set(0.216, 0.24, 0.216);
    box(this.head, 0.15, 0.05, 0.02, 0x2a2018, 0, 0.03, -0.1);
    box(this.head, 0.05, 0.04, 0.03, look.skin, 0, -0.01, -0.11);
    ball(this.head, 0.026, look.skin, -0.108, 0.06, 0);
    ball(this.head, 0.026, look.skin, 0.108, 0.06, 0);

    const hg = look.headgear;
    if (hg === 'helmet' || hg === 'visor') {
      const dome = ball(this.head, 0.122, look.helmet, 0, 0.1, 0);
      dome.scale.set(0.255, 0.2, 0.255);
      box(this.head, 0.265, 0.04, 0.23, look.helmet, 0, 0.11, 0.02);
      box(this.head, 0.03, 0.03, 0.21, look.helmet, 0, 0.15, -0.02);
      if (hg === 'visor') {
        const visor = box(this.head, 0.22, 0.075, 0.05, 0x232a31, 0, 0.08, -0.1);
        this.detail.push(visor);
        box(visor, 0.08, 0.05, 0.02, 0x56707e, -0.055, 0.01, -0.03);
        box(visor, 0.08, 0.05, 0.02, 0x56707e, 0.055, 0.01, -0.03);
        // face mask covers the lower face
        box(this.head, 0.16, 0.075, 0.05, 0x2b3138, 0, -0.01, -0.09);
      } else {
        const goggles = box(this.head, 0.2, 0.05, 0.03, 0x23262a, 0, 0.135, -0.09);
        this.detail.push(goggles);
        box(goggles, 0.06, 0.05, 0.012, 0x5c6b74, -0.05, 0, -0.014);
        box(goggles, 0.06, 0.05, 0.012, 0x5c6b74, 0.05, 0, -0.014);
      }
    } else if (hg === 'cap') {
      const cap = ball(this.head, 0.115, look.helmet, 0, 0.1, 0);
      cap.scale.set(0.24, 0.14, 0.24);
      box(this.head, 0.19, 0.025, 0.1, look.helmet, 0, 0.088, -0.13);
      this.detail.push(box(this.head, 0.03, 0.05, 0.03, 0x1c1c1c, 0, 0.14, -0.04));
    } else if (hg === 'boonie') {
      const top = ball(this.head, 0.115, look.helmet, 0, 0.11, 0);
      top.scale.set(0.24, 0.14, 0.24);
      const brim = cyl(this.head, 0.17, 0.02, look.helmet, 0, 0.075, 0);
      this.detail.push(brim);
      box(this.head, 0.03, 0.03, 0.24, look.helmet, 0, 0.1, 0.01);
    } else if (hg === 'beanie') {
      const beanie = ball(this.head, 0.115, look.helmet, 0, 0.1, 0);
      beanie.scale.set(0.24, 0.19, 0.24);
      const roll = cyl(this.head, 0.12, 0.045, look.helmet, 0, 0.07, 0);
      this.detail.push(roll);
    } else {
      // wrapped bandana and face cloth
      const wrap = ball(this.head, 0.116, look.helmet, 0, 0.1, 0);
      wrap.scale.set(0.245, 0.17, 0.245);
      box(this.head, 0.22, 0.07, 0.24, look.helmet, 0, 0.12, 0.01);
      const tail = box(this.head, 0.05, 0.16, 0.03, look.helmet, 0.08, 0.02, 0.11);
      this.detail.push(tail);
      box(this.head, 0.15, 0.09, 0.03, look.gear, 0, 0.0, -0.1);
    }

    // arms
    this.armL = new THREE.Group();
    this.armL.position.set(-0.255 * bulk, 0.42, 0);
    this.torso.add(this.armL);
    cyl(this.armL, 0.055, 0.28, look.shirt, 0, -0.14, 0);
    box(this.armL, 0.13, 0.1, 0.135, look.vest, 0, -0.05, 0);
    // team armband
    box(this.armL, 0.115, 0.035, 0.12, look.gear, 0, -0.17, 0);
    this.foreL = new THREE.Group();
    this.foreL.position.y = -0.29;
    this.armL.add(this.foreL);
    cyl(this.foreL, 0.047, 0.26, look.rolledSleeves ? look.skin : look.shirt, 0, -0.13, 0);
    box(this.foreL, 0.085, 0.085, 0.09, look.skin, 0, -0.28, 0);

    this.armR = new THREE.Group();
    this.armR.position.set(0.255 * bulk, 0.42, 0);
    this.torso.add(this.armR);
    cyl(this.armR, 0.055, 0.28, look.shirt, 0, -0.14, 0);
    box(this.armR, 0.13, 0.1, 0.135, look.vest, 0, -0.05, 0);
    this.foreR = new THREE.Group();
    this.foreR.position.y = -0.29;
    this.armR.add(this.foreR);
    cyl(this.foreR, 0.047, 0.26, look.rolledSleeves ? look.skin : look.shirt, 0, -0.13, 0);
    box(this.foreR, 0.085, 0.085, 0.09, look.skin, 0, -0.28, 0);

    // legs
    this.legL = new THREE.Group();
    this.legL.position.set(-0.105, 0.94, 0);
    this.body.add(this.legL);
    box(this.legL, 0.15, 0.42, 0.17, look.pants, 0, -0.21, 0);
    this.kneeL = new THREE.Group();
    this.kneeL.position.y = -0.42;
    this.legL.add(this.kneeL);
    box(this.kneeL, 0.13, 0.4, 0.15, look.pants, 0, -0.2, 0);
    box(this.kneeL, 0.14, 0.1, 0.26, look.boots, 0, -0.44, -0.04);
    box(this.kneeL, 0.145, 0.035, 0.26, 0x101112, 0, -0.485, -0.04);
    if (look.kneepads) {
      const pad = box(this.kneeL, 0.13, 0.11, 0.06, look.gear, 0, -0.04, -0.075);
      this.detail.push(pad);
    }

    this.legR = new THREE.Group();
    this.legR.position.set(0.105, 0.94, 0);
    this.body.add(this.legR);
    box(this.legR, 0.15, 0.42, 0.17, look.pants, 0, -0.21, 0);
    this.kneeR = new THREE.Group();
    this.kneeR.position.y = -0.42;
    this.legR.add(this.kneeR);
    box(this.kneeR, 0.13, 0.4, 0.15, look.pants, 0, -0.2, 0);
    box(this.kneeR, 0.14, 0.1, 0.26, look.boots, 0, -0.44, -0.04);
    box(this.kneeR, 0.145, 0.035, 0.26, 0x101112, 0, -0.485, -0.04);
    if (look.kneepads) {
      const pad = box(this.kneeR, 0.13, 0.11, 0.06, look.gear, 0, -0.04, -0.075);
      this.detail.push(pad);
    }

    this.weaponPivot = new THREE.Group();
    this.torso.add(this.weaponPivot);
    this.setWeapon(weapon);

    this.muzzleFlash = new THREE.Mesh(planeGeo, flashMat);
    this.muzzleFlash.visible = false;
    this.weaponPivot.add(this.muzzleFlash);
    this.updateMuzzlePos();
  }

  setWeapon(weapon: WeaponId): void {
    const spec = WEAPONS[weapon];
    this.hold = spec.hold;
    this.pistol = spec.hold === 'pistol';
    if (this.gun) this.gun.group.removeFromParent();
    this.gun = buildGun(weapon);
    const scale = weapon === 'knife' ? 1.15 : weapon === 'awp' ? 1.0 : 1.02;
    this.gun.group.scale.setScalar(scale);
    this.magRest.copy(this.gun.mag.position);
    this.magRestRotX = this.gun.mag.rotation.x;
    this.weaponPivot.add(this.gun.group);
    this.updateMuzzlePos();
  }

  private updateMuzzlePos(): void {
    if (this.gun && this.muzzleFlash) this.muzzleFlash.position.copy(this.gun.muzzle.position);
  }

  fire(): void {
    this.flashT = 0.06;
    this.kick = 1;
  }

  /** Body falls away from the shooter. */
  die(dirX: number, dirZ: number): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    this.lastDir = { x: dirX / len, z: dirZ / len };
  }

  reset(x: number, z: number, yaw: number): void {
    this.group.position.set(x, 0, z);
    this.group.rotation.set(0, yaw, 0);
    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.torso.rotation.set(0, 0, 0);
    this.dead = false;
    this.deadT = 0;
    this.phase = 0;
    this.flashT = 0;
    this.kick = 0;
    this.landT = 0;
    this.wasAir = false;
    this.reloadT = -1;
    this.fallX = 1;
    this.fallZ = 0;
    this.group.visible = true;
    this.body.visible = true;
    if (this.gun) {
      this.gun.group.visible = true;
      this.gun.mag.visible = true;
      this.gun.mag.position.copy(this.magRest);
      this.gun.mag.rotation.x = this.magRestRotX;
    }
  }

  setDetailed(near: boolean): void {
    for (const d of this.detail) d.visible = near;
  }

  update(dt: number, pose: CharacterPose): void {
    this.flashT = Math.max(0, this.flashT - dt);
    this.muzzleFlash.visible = this.flashT > 0;

    if (pose.dead) {
      if (!this.dead) {
        this.dead = true;
        this.deadT = 0;
        this.muzzleFlash.visible = false;
        const yaw = this.group.rotation.y;
        const fx = -Math.sin(yaw);
        const fz = -Math.cos(yaw);
        const rx = Math.cos(yaw);
        const rz = -Math.sin(yaw);
        const front = this.lastDir.x * fx + this.lastDir.z * fz;
        const right = this.lastDir.x * rx + this.lastDir.z * rz;
        this.fallX = front > 0 ? 1 : -1;
        this.fallZ = right > 0 ? -0.55 : 0.55;
      }
      this.deadT = Math.min(1, this.deadT + dt * 2.2);
      const ease = 1 - Math.pow(1 - this.deadT, 3);
      // rotate around the feet, keep the torso just above the floor
      this.body.rotation.x = this.fallX * (Math.PI / 2) * 0.97 * ease;
      this.body.rotation.z = this.fallZ * ease;
      this.body.position.y = 0.1 * ease;
      this.body.position.z = 0;
      this.torso.rotation.x = 0.05 * ease;
      this.armL.rotation.set(-0.5 * ease, 0, 0.75 * ease);
      this.armR.rotation.set(-0.25 * ease, 0, -0.6 * ease);
      this.foreL.rotation.x = 0.35 * ease;
      this.foreR.rotation.x = 0.2 * ease;
      this.weaponPivot.rotation.set(0.5, 0.1, 0.5 * ease);
      this.weaponPivot.position.set(0.1, 0.22, -0.1);
      this.legL.rotation.x = 0.12 * ease;
      this.legR.rotation.x = -0.08 * ease;
      this.kneeL.rotation.x = 0.35 * ease;
      this.kneeR.rotation.x = 0.18 * ease;
      return;
    }

    if (pose.airborne && !this.wasAir) this.landT = 0;
    if (!pose.airborne && this.wasAir) this.landT = 1;
    this.wasAir = pose.airborne;
    if (this.landT > 0) this.landT = Math.max(0, this.landT - dt * 4);

    const run = Math.min(1, pose.speed / 5);
    const moving = pose.speed > 0.15;
    if (moving) this.phase += dt * (2.4 + pose.speed * 2.9);
    else this.phase += dt * 1.2;

    const swing = Math.sin(this.phase);
    const cos = Math.cos(this.phase);
    const legAmp = pose.crouch ? 0.28 : 0.2 + run * 0.6;

    let hipL = swing * legAmp;
    let hipR = -swing * legAmp;
    let kneeL = Math.max(0, -swing) * (0.35 + run * 1.0);
    let kneeR = Math.max(0, swing) * (0.35 + run * 1.0);
    let bodyY = moving ? Math.abs(cos) * 0.035 * run - this.landT * 0.13 : 0;
    let torsoLean = 0.04 + run * 0.12;

    let armLX = -swing * (0.25 + run * 0.5);
    let armRX = swing * (0.25 + run * 0.5);
    let armLZ = 0.06;
    let armRZ = -0.06;
    let foreLX = 0.25;
    let foreRX = 0.3;

    const hold = HOLDS[this.hold];
    const idleRotX = this.hold === 'knife' ? 0.7 : -0.55;
    let gunX = idleRotX - run * 0.08;
    let gunZ = 0;
    let gunY = -0.05;
    let gunPosX = 0.1;
    let gunPosZ = -0.2;

    if (pose.aiming) {
      torsoLean = 0.07;
      armLX = hold.armLX;
      armRX = hold.armRX;
      armLZ = hold.armLZ;
      armRZ = hold.armRZ;
      foreLX = hold.foreLX;
      foreRX = hold.foreRX;
      gunX = hold.rotX;
      gunY = hold.pos[1] - 0.3;
      gunPosX = hold.pos[0];
      gunPosZ = hold.pos[2];
      hipL = Math.min(hipL, 0.22);
      hipR = Math.min(hipR, 0.22);
    }

    if (pose.crouch) {
      bodyY -= 0.36;
      hipL = -1.0 + swing * 0.15;
      hipR = -1.0 - swing * 0.15;
      kneeL = 1.85;
      kneeR = 1.85;
      torsoLean = 0.2;
      if (!pose.aiming) {
        armLX = -0.4;
        armRX = -0.35;
      }
    }

    if (pose.airborne) {
      hipL = -0.5;
      hipR = -0.28;
      kneeL = 1.1;
      kneeR = 0.7;
      armLZ = 0.4;
      armRZ = -0.4;
      armLX = 0.3;
      armRX = 0.3;
      torsoLean = -0.05;
      gunX = idleRotX + 0.2;
    }

    if (pose.reloading && this.hold !== 'knife') {
      if (this.reloadT < 0) this.reloadT = 0;
      this.reloadTotal = Math.max(0.5, pose.reloadTime ?? 2.4);
      this.reloadT += dt;
      const p = Math.min(1, this.reloadT / this.reloadTotal);
      const dip = Math.sin(p * Math.PI);
      const heavy = this.hold === 'heavy';
      armLX = 0.4 + dip * (heavy ? 0.7 : 0.6);
      armLZ = 0.6 + dip * 0.3;
      foreLX = 0.4 + dip * 0.8;
      gunZ = dip * (heavy ? 0.4 : 0.55);
      gunX = idleRotX + dip * 0.35;
      gunY = -dip * 0.08;
      if (this.gun) {
        // Magazine glides out and returns with easing; it never pops or vanishes.
        const raw = p < 0.12 ? 0 : p < 0.5 ? (p - 0.12) / 0.38 : p < 0.88 ? 1 - (p - 0.5) / 0.38 : 0;
        const out = Math.min(1, Math.max(0, raw));
        const e = out * out * (3 - 2 * out);
        this.gun.mag.position.set(this.magRest.x, this.magRest.y - e * 0.24, this.magRest.z - e * 0.035);
        this.gun.mag.rotation.x = this.magRestRotX + e * 0.32;
        this.gun.mag.visible = true;
        if (this.hold === 'sniper' && p > 0.5) this.gun.bolt.position.z = 0.03 + Math.sin(p * Math.PI) * 0.04;
      }
    } else {
      if (this.reloadT >= 0) {
        this.reloadT = -1;
        if (this.gun) {
          this.gun.mag.position.copy(this.magRest);
          this.gun.mag.rotation.x = this.magRestRotX;
          this.gun.mag.visible = true;
          this.gun.bolt.position.z = 0;
        }
      }
    }

    this.kick = Math.max(0, this.kick - dt * 9);
    gunY -= this.kick * (this.hold === 'heavy' ? 0.015 : 0.03);
    gunX += this.kick * 0.1;
    armRX -= this.kick * 0.08;
    armLX -= this.kick * 0.06;

    this.legL.rotation.x = damp(this.legL.rotation.x, hipL, 14, dt);
    this.legR.rotation.x = damp(this.legR.rotation.x, hipR, 14, dt);
    this.kneeL.rotation.x = damp(this.kneeL.rotation.x, kneeL, 14, dt);
    this.kneeR.rotation.x = damp(this.kneeR.rotation.x, kneeR, 14, dt);

    this.armL.rotation.x = damp(this.armL.rotation.x, armLX, 12, dt);
    this.armR.rotation.x = damp(this.armR.rotation.x, armRX, 12, dt);
    this.armL.rotation.z = damp(this.armL.rotation.z, armLZ, 12, dt);
    this.armR.rotation.z = damp(this.armR.rotation.z, armRZ, 12, dt);
    this.foreL.rotation.x = damp(this.foreL.rotation.x, foreLX, 12, dt);
    this.foreR.rotation.x = damp(this.foreR.rotation.x, foreRX, 12, dt);

    this.weaponPivot.rotation.x = damp(this.weaponPivot.rotation.x, gunX, 14, dt);
    this.weaponPivot.rotation.z = damp(this.weaponPivot.rotation.z, gunZ, 14, dt);
    this.weaponPivot.position.x = damp(this.weaponPivot.position.x, gunPosX, 14, dt);
    this.weaponPivot.position.y = damp(this.weaponPivot.position.y, 0.3 + gunY, 14, dt);
    this.weaponPivot.position.z = damp(this.weaponPivot.position.z, gunPosZ, 14, dt);

    this.torso.rotation.x = damp(this.torso.rotation.x, torsoLean, 8, dt);
    this.body.position.y = damp(this.body.position.y, bodyY, 16, dt);
    this.head.rotation.x = damp(this.head.rotation.x, pose.aiming ? -0.06 : 0.02, 6, dt);
    this.head.rotation.y = damp(this.head.rotation.y, moving ? Math.sin(this.phase * 0.5) * 0.05 : 0, 5, dt);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (
        m.isMesh &&
        m.geometry &&
        !isGunAssetGeometry(m.geometry) &&
        m.geometry !== boxGeo &&
        m.geometry !== cylGeo &&
        m.geometry !== sphereGeo &&
        m.geometry !== planeGeo
      ) {
        m.geometry.dispose();
      }
    });
  }
}
