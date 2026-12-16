import type * as THREE from 'three';

/**
 * AK-47 first-person reload controller.
 *
 * The controller owns only the animation state and a reusable pose record.
 * It never touches the scene graph. `applyAkReloadPose` writes the sampled
 * pose into the gun parts, so animation state stays separate from rendering.
 *
 * Timeline (normalised time p = 0..1 of the weapon reload time, 2.4 s for AK):
 *   0.00 - 0.13  preparation: weapon rolls inward, support hand leaves the handguard
 *   0.13 - 0.31  old magazine pulls out and drops with the support hand
 *   0.31 - 0.50  magazine held below the receiver (swap beat)
 *   0.50 - 0.68  magazine goes back up into the well
 *   0.68 - 0.74  magazine seats (small push and settle)
 *   0.72 - 0.87  charging handle is pulled to the rear and snaps forward
 *   0.86 - 1.00  weapon and support hand return to the firing pose
 */

export interface AkReloadRig {
  mag: THREE.Object3D;
  bolt: THREE.Object3D;
  leftHand: THREE.Object3D | null;
  magBasePos: THREE.Vector3;
  magBaseRot: THREE.Euler;
  handRestPos: THREE.Vector3;
  handRestRot: THREE.Euler;
}

export interface AkReloadPose {
  weaponX: number;
  weaponY: number;
  weaponZ: number;
  weaponRotX: number;
  weaponRotY: number;
  weaponRotZ: number;
  magX: number;
  magY: number;
  magZ: number;
  magRotX: number;
  magRotY: number;
  magRotZ: number;
  boltZ: number;
  handX: number;
  handY: number;
  handZ: number;
  handRotX: number;
  handRotY: number;
  handRotZ: number;
}

// Reload pose of the whole weapon, relative to the normal hip / ADS pose.
const WEAPON_POS_X = -0.07;
const WEAPON_POS_Y = 0.05;
const WEAPON_POS_Z = 0.065;
const WEAPON_ROT_X = 0.3;
const WEAPON_ROT_Y = 0.1;
const WEAPON_ROT_Z = 0.5;

// Support hand grip on the magazine, relative to its rest pose on the handguard.
const HAND_POS_X = 0.01;
const HAND_POS_Y = -0.088;
const HAND_POS_Z = 0.158;
const HAND_ROT_X = 0.05;
const HAND_ROT_Y = -0.25;
const HAND_ROT_Z = 0.12;

// Magazine travel when it leaves the well.
const MAG_DROP_Y = -0.3;
const MAG_DROP_Z = -0.045;
const MAG_ROT_X = 0.24;
const MAG_ROT_Z = -0.12;

// Charging handle travel toward the rear of the receiver (gun space, +Z).
const BOLT_TRAVEL = 0.075;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function seg(p: number, a: number, b: number): number {
  return clamp01((p - a) / (b - a));
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInCubic(t: number): number {
  return t * t * t;
}

/** Short smooth impulse that is zero outside [c - w, c + w]. */
function pulse(p: number, c: number, w: number): number {
  const d = (p - c) / w;
  if (d <= -1 || d >= 1) return 0;
  const v = Math.cos(d * (Math.PI / 2));
  return v * v;
}

export class AkReloadController {
  readonly pose: AkReloadPose = {
    weaponX: 0,
    weaponY: 0,
    weaponZ: 0,
    weaponRotX: 0,
    weaponRotY: 0,
    weaponRotZ: 0,
    magX: 0,
    magY: 0,
    magZ: 0,
    magRotX: 0,
    magRotY: 0,
    magRotZ: 0,
    boltZ: 0,
    handX: 0,
    handY: 0,
    handZ: 0,
    handRotX: 0,
    handRotY: 0,
    handRotZ: 0,
  };

  active = false;
  private elapsed = 0;
  private duration = 0;

  /** Starts a reload. Returns false when a reload is already running. */
  start(duration: number): boolean {
    if (this.active) return false;
    this.duration = Math.max(0.2, duration);
    this.elapsed = 0;
    this.active = true;
    this.sample(0);
    return true;
  }

  /** Stops the reload at once and clears the pose. Used on weapon switch and round reset. */
  cancel(): void {
    this.active = false;
    this.elapsed = 0;
    this.zeroPose();
  }

  /** Advances by real elapsed time in seconds. Safe for any frame rate. */
  update(dt: number): void {
    if (!this.active) {
      this.zeroPose();
      return;
    }
    if (dt > 0) this.elapsed += dt;
    if (this.elapsed >= this.duration) {
      this.active = false;
      this.elapsed = 0;
      this.zeroPose();
      return;
    }
    this.sample(this.elapsed / this.duration);
  }

  private zeroPose(): void {
    const p = this.pose;
    p.weaponX = 0;
    p.weaponY = 0;
    p.weaponZ = 0;
    p.weaponRotX = 0;
    p.weaponRotY = 0;
    p.weaponRotZ = 0;
    p.magX = 0;
    p.magY = 0;
    p.magZ = 0;
    p.magRotX = 0;
    p.magRotY = 0;
    p.magRotZ = 0;
    p.boltZ = 0;
    p.handX = 0;
    p.handY = 0;
    p.handZ = 0;
    p.handRotX = 0;
    p.handRotY = 0;
    p.handRotZ = 0;
  }

  private sample(p: number): void {
    const pose = this.pose;

    // 1. Preparation and recovery: the weapon leaves and returns to the firing pose.
    const wIn = easeInOutCubic(seg(p, 0.0, 0.13));
    const wOut = easeInOutCubic(seg(p, 0.86, 1.0));
    const w = wIn * (1 - wOut);

    // Small impulses give weight: magazine release, seating, bolt slam.
    const release = pulse(p, 0.31, 0.06);
    const seat = pulse(p, 0.7, 0.055);
    const slam = pulse(p, 0.865, 0.035);

    pose.weaponX = w * WEAPON_POS_X;
    pose.weaponY = w * WEAPON_POS_Y - w * 0.008 * release;
    pose.weaponZ = w * WEAPON_POS_Z + w * 0.01 * seat;
    pose.weaponRotX = w * WEAPON_ROT_X - w * 0.04 * release + w * 0.05 * seat + w * 0.028 * slam;
    pose.weaponRotY = w * WEAPON_ROT_Y;
    pose.weaponRotZ = w * WEAPON_ROT_Z + w * 0.03 * seat - w * 0.02 * slam;

    // 2. Magazine: out, held below the receiver, back in, then seated.
    const out = easeInOutCubic(seg(p, 0.13, 0.31));
    const back = easeInOutCubic(seg(p, 0.5, 0.68));
    const k = out * (1 - back);
    const tap = Math.sin(Math.PI * seg(p, 0.68, 0.74));

    pose.magX = 0;
    pose.magY = k * MAG_DROP_Y + 0.006 * tap;
    pose.magZ = k * MAG_DROP_Z;
    pose.magRotX = k * MAG_ROT_X;
    pose.magRotY = 0;
    pose.magRotZ = k * MAG_ROT_Z;

    // 3. Support hand: to the magazine, rides with it, back to the handguard.
    const hIn = easeInOutCubic(seg(p, 0.015, 0.13));
    const hOut = easeInOutCubic(seg(p, 0.73, 0.94));
    const hw = hIn * (1 - hOut);

    pose.handX = hw * HAND_POS_X;
    pose.handY = hw * HAND_POS_Y + k * MAG_DROP_Y + 0.006 * tap;
    pose.handZ = hw * HAND_POS_Z + k * MAG_DROP_Z;
    pose.handRotX = hw * HAND_ROT_X + k * MAG_ROT_X;
    pose.handRotY = hw * HAND_ROT_Y;
    pose.handRotZ = hw * HAND_ROT_Z + k * MAG_ROT_Z;

    // 4. Charging handle: steady pull to the rear, short hold, fast return.
    const pull = easeOutCubic(seg(p, 0.72, 0.8));
    const forward = easeInCubic(seg(p, 0.81, 0.87));
    pose.boltZ = pull * (1 - forward) * BOLT_TRAVEL;
  }
}

/** Writes the sampled reload pose into the AK parts. Allocates nothing. */
export function applyAkReloadPose(rig: AkReloadRig, pose: AkReloadPose, boltKickZ: number): void {
  rig.mag.position.set(rig.magBasePos.x + pose.magX, rig.magBasePos.y + pose.magY, rig.magBasePos.z + pose.magZ);
  rig.mag.rotation.set(
    rig.magBaseRot.x + pose.magRotX,
    rig.magBaseRot.y + pose.magRotY,
    rig.magBaseRot.z + pose.magRotZ,
  );
  rig.mag.visible = true;

  rig.bolt.position.z = boltKickZ + pose.boltZ;

  const hand = rig.leftHand;
  if (hand) {
    hand.position.set(rig.handRestPos.x + pose.handX, rig.handRestPos.y + pose.handY, rig.handRestPos.z + pose.handZ);
    hand.rotation.set(
      rig.handRestRot.x + pose.handRotX,
      rig.handRestRot.y + pose.handRotY,
      rig.handRestRot.z + pose.handRotZ,
    );
  }
}
