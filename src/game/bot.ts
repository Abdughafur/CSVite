import * as THREE from 'three';
import { Character } from './character';
import { WEAPONS, type TeamId, type WeaponId, type SoundKind } from './weapons';
import type { MapDef, Vec2 } from './maps';
import type { NavGrid } from './nav';
import { losClear } from './nav';
import { circleBlocked, los3D, moveCircle, PLAYER_RADIUS, rayShoot, resolveInside, solidAt } from './physics';

export type BotPersonality = 'aggressive' | 'defensive' | 'balanced' | 'patrol';
export type BotState =
  | 'idle'
  | 'patrol'
  | 'investigate'
  | 'search'
  | 'navigate'
  | 'engage'
  | 'cover'
  | 'retreat'
  | 'reload'
  | 'defend'
  | 'dead';

export interface Alert {
  x: number;
  z: number;
  time: number;
  team: TeamId;
}

export interface BotContext {
  map: MapDef;
  nav: NavGrid;
  time: number;
  frame: number;
  goal: Vec2;
  playerPos: THREE.Vector3;
  playerAlive: boolean;
  playerTeam: TeamId;
  playerCrouching: boolean;
  playerMoving: boolean;
  playerEyeY: number;
  bots: Bot[];
  alerts: Alert[];
  damagePlayer: (amount: number, from: string) => void;
  playShot: (kind: SoundKind, x: number, z: number, volume: number, team: TeamId) => void;
  onBotDeath: (victim: Bot, killer: string, killerTeam: TeamId) => void;
}

interface TargetInfo {
  x: number;
  z: number;
  eyeY: number;
  chestY: number;
  dist: number;
  visible: boolean;
  kind: 'player' | 'bot';
  bot?: Bot;
  moving: boolean;
  crouching: boolean;
}

const EYE = 1.5;

export class Bot {
  readonly team: TeamId;
  readonly name: string;
  readonly character: Character;
  readonly pos = new THREE.Vector3();
  readonly personality: BotPersonality;
  yaw = 0;
  hp = 100;
  armor = 40;
  alive = true;
  kills = 0;
  deaths = 0;
  weapon: WeaponId = 'ak47';
  state: BotState = 'idle';
  speed = 3.4;
  moveSpeedNow = 0;

  private skill: number;
  private ammo: number;
  private reloadT = 0;
  private fireT = 0;
  private burst = 0;
  private aimDelay = 0;
  private target: TargetInfo | null = null;
  private targetVisible = false;
  private targetId = '';
  private lastSeen = { x: 0, z: 0 };
  private lastSeenT = -99;
  private hasSeen = false;
  private path: Vec2[] = [];
  private pathI = 0;
  private repathT = 0;
  private wishX = 0;
  private wishZ = 0;
  private strafe = Math.random() < 0.5 ? -1 : 1;
  private strafeT = 0.5 + Math.random();
  private aiT = 0;
  private aiOffset = Math.random() * 0.1;
  private patrolGoal: Vec2 | null = null;
  private patrolT = 0;
  private searchT = 0;
  private stuckT = 0;
  private lastX = 0;
  private lastZ = 0;
  private stuckCount = 0;
  private sidestepT = 0;
  private sidestepX = 0;
  private sidestepZ = 0;
  private cover: Vec2 | null = null;
  private coverT = 0;
  private aggression: number;
  private preferred: number;
  private heard: Vec2 | null = null;
  private heardT = -99;
  private lastHitDir = { x: 0, z: 1 };
  private retreatT = 0;
  private meleeWindup = -1;
  private combatSeen = false;

  constructor(team: TeamId, name: string, weapon: WeaponId, skill: number, personality: BotPersonality, variant = 0) {
    this.team = team;
    this.name = name;
    this.weapon = weapon;
    this.skill = skill;
    this.personality = personality;
    this.character = new Character(team, weapon, variant);
    this.ammo = WEAPONS[weapon].mag;
    this.aggression =
      personality === 'aggressive' ? 0.95 : personality === 'defensive' ? 0.35 : personality === 'patrol' ? 0.6 : 0.7;
    const spec = WEAPONS[weapon];
    this.preferred =
      weapon === 'knife' ? 1.2 : weapon === 'awp' ? 26 : weapon === 'deagle' ? 14 : weapon === 'm249' ? 9 : 11;
    this.speed =
      (weapon === 'knife' ? 4.5 : weapon === 'awp' ? 2.9 : personality === 'aggressive' ? 3.7 : personality === 'defensive' ? 2.95 : 3.35) +
      Math.random() * 0.25;
    void spec;
  }

  reset(x: number, z: number, yaw: number): void {
    this.pos.set(x, 0, z);
    this.yaw = yaw;
    this.hp = 100;
    this.armor = 40;
    this.alive = true;
    this.ammo = WEAPONS[this.weapon].mag;
    this.reloadT = 0;
    this.fireT = 0.2 + Math.random() * 0.5;
    this.burst = 0;
    this.path = [];
    this.pathI = 0;
    this.repathT = 0;
    this.target = null;
    this.targetVisible = false;
    this.targetId = '';
    this.hasSeen = false;
    this.lastSeenT = -99;
    this.aimDelay = 0.2 + Math.random() * 0.5;
    this.wishX = 0;
    this.wishZ = 0;
    this.patrolGoal = null;
    this.patrolT = 0;
    this.searchT = 0;
    this.stuckT = 0;
    this.stuckCount = 0;
    this.cover = null;
    this.retreatT = 0;
    this.meleeWindup = -1;
    this.combatSeen = false;
    this.heard = null;
    this.heardT = -99;
    this.state = 'navigate' as BotState;
    this.character.reset(x, z, yaw);
  }

  get magazine(): number {
    return this.ammo;
  }

  /** A gunshot nearby can draw a bot to investigate. */
  hear(x: number, z: number, time: number): void {
    if (!this.alive) return;
    if (this.targetVisible) return;
    const d = Math.hypot(x - this.pos.x, z - this.pos.z);
    if (d > 30 || d < 2) return;
    this.heard = { x, z };
    this.heardT = time;
  }

  hit(damage: number, fromX = 0, fromZ = 0): boolean {
    if (!this.alive) return false;
    const dx = this.pos.x - fromX;
    const dz = this.pos.z - fromZ;
    if (Math.hypot(dx, dz) > 0.01) this.lastHitDir = { x: dx, z: dz };
    const absorbed = this.armor > 0 ? Math.min(this.armor, damage * 0.4) : 0;
    this.armor -= absorbed;
    this.hp -= damage - absorbed;
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.deaths += 1;
      this.state = 'dead';
      this.target = null;
      this.targetVisible = false;
      this.character.die(this.lastHitDir.x, this.lastHitDir.z);
      return true;
    }
    return false;
  }

  update(dt: number, ctx: BotContext): void {
    if (!this.alive) {
      this.character.group.position.copy(this.pos);
      this.character.update(dt, {
        speed: 0,
        aiming: false,
        dead: true,
        crouch: false,
        airborne: false,
        reloading: false,
        deathDir: this.lastHitDir,
      });
      return;
    }

    const spec = WEAPONS[this.weapon];
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        this.ammo = spec.mag;
        if (this.state === 'reload') this.state = this.targetVisible ? 'engage' : 'navigate';
      }
    }
    if (this.fireT > 0) this.fireT -= dt;
    if (this.aimDelay > 0) this.aimDelay -= dt;
    if (this.retreatT > 0) this.retreatT -= dt;
    if (this.meleeWindup >= 0) {
      this.meleeWindup -= dt;
      if (this.meleeWindup < 0) this.strike(ctx);
    }

    this.aiT += dt;
    const dxp = ctx.playerPos.x - this.pos.x;
    const dzp = ctx.playerPos.z - this.pos.z;
    const distPlayer = Math.hypot(dxp, dzp);
    const base = distPlayer < 18 ? 0.07 : distPlayer < 34 ? 0.13 : 0.28;
    if (this.aiT >= base + this.aiOffset) {
      this.aiT = 0;
      this.aiOffset = Math.random() * 0.04;
      this.think(ctx);
    }

    this.moveStep(dt, ctx);
    this.combat(dt, ctx);
    this.animate(dt, ctx);
  }

  // ------------------------------------------------------------------- think

  private think(ctx: BotContext): void {
    this.pickTarget(ctx);
    this.chooseState(ctx);

    this.wishX = 0;
    this.wishZ = 0;

    if (this.state === 'engage' && this.target) this.engageWish(ctx);
    else if (this.state === 'retreat' || this.state === 'cover') {
      if (this.cover) this.followTo(ctx, this.cover.x, this.cover.z, 1.15);
      else if (this.target) this.backAwayFrom(ctx, this.target);
    } else if (this.state === 'reload') {
      const d = this.target ? Math.hypot(this.target.x - this.pos.x, this.target.z - this.pos.z) : 999;
      if (this.target && d < 9) {
        this.backAwayFrom(ctx, this.target);
      } else {
        this.defendWish(ctx);
      }
    } else if (this.state === 'search') {
      this.followTo(ctx, this.lastSeen.x, this.lastSeen.z, 0.85);
      this.searchT -= 0.12;
      if (this.searchT <= 0) this.hasSeen = false;
    } else if (this.state === 'investigate' && this.heard) {
      this.followTo(ctx, this.heard.x, this.heard.z, 0.9);
      if (Math.hypot(this.heard.x - this.pos.x, this.heard.z - this.pos.z) < 1.6) {
        this.heard = null;
        this.state = 'patrol';
      }
    } else if (this.state === 'patrol') {
      this.patrol(ctx);
    } else if (this.state === 'defend') {
      this.defendWish(ctx);
    } else {
      const off = this.spreadOffset();
      this.followTo(ctx, ctx.goal.x + off.x, ctx.goal.z + off.z, 0.85);
    }

    for (const b of ctx.bots) {
      if (b === this || !b.alive) continue;
      const ex = this.pos.x - b.pos.x;
      const ez = this.pos.z - b.pos.z;
      const d2 = ex * ex + ez * ez;
      if (d2 < 0.42 && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        this.wishX += (ex / d) * 0.6;
        this.wishZ += (ez / d) * 0.6;
      }
    }

    this.stuckT += 0.14;
    if (this.stuckT >= 0.7) {
      const moved = Math.hypot(this.pos.x - this.lastX, this.pos.z - this.lastZ);
      const wantsMove = Math.hypot(this.wishX, this.wishZ) > 0.2;
      if (wantsMove && moved < 0.12) {
        this.stuckCount += 1;
        this.path = [];
        this.pathI = 0;
        this.repathT = 0;
        const ang = Math.random() * Math.PI * 2;
        this.sidestepT = 0.65;
        this.sidestepX = Math.cos(ang);
        this.sidestepZ = Math.sin(ang);
        if (this.stuckCount > 3) {
          this.stuckCount = 0;
          this.patrolGoal = ctx.map.navPoints[Math.floor(Math.random() * ctx.map.navPoints.length)];
          this.state = 'patrol';
          const safe = resolveInside(ctx.map, this.pos.x, this.pos.z, PLAYER_RADIUS);
          this.pos.x = safe.x;
          this.pos.z = safe.z;
        }
      } else if (moved > 0.35) {
        this.stuckCount = 0;
      }
      this.lastX = this.pos.x;
      this.lastZ = this.pos.z;
      this.stuckT = 0;
    }
  }

  private spreadOffset(): Vec2 {
    let h = 0;
    for (let i = 0; i < this.name.length; i++) h = (h * 31 + this.name.charCodeAt(i)) >>> 0;
    const ang = ((h % 100) / 100) * Math.PI * 2;
    const rad = 2.2 + (h % 45) / 10;
    return { x: Math.cos(ang) * rad, z: Math.sin(ang) * rad };
  }

  private chooseState(ctx: BotContext): void {
    const hpRatio = this.hp / 100;
    const enemyDist = this.target ? this.target.dist : 999;

    if (this.reloadT > 0) {
      this.state = 'reload';
      return;
    }
    if (this.targetVisible && this.target) {
      if (this.weapon === 'knife') {
        this.state = 'engage';
        return;
      }
      if (hpRatio < 0.3 && this.retreatT <= 0 && this.personality !== 'aggressive') {
        this.retreatT = 2.4;
      }
      if (this.retreatT > 0 || (this.targetVisible && this.target && this.target.dist < 4 && hpRatio < 0.45)) {
        this.coverT -= 0.12;
        if (!this.cover || this.coverT <= 0) {
          this.coverT = 1.2;
          this.cover = this.findCover(ctx, this.target.x, this.target.z);
        }
        if (this.cover) {
          this.state = 'retreat';
          return;
        }
      }
      this.state = 'engage';
      return;
    }

    if (this.hasSeen && ctx.time - this.lastSeenT < 6) {
      this.state = 'search';
      this.searchT = Math.max(this.searchT, 1.2);
      return;
    }
    if (this.heard && ctx.time - this.heardT < 5) {
      this.state = 'investigate';
      return;
    }
    const dGoal = Math.hypot(ctx.goal.x - this.pos.x, ctx.goal.z - this.pos.z);
    if (dGoal > 4.5) {
      this.state = 'navigate';
      return;
    }
    if (this.personality === 'patrol' || this.personality === 'aggressive') {
      this.state = 'patrol';
      return;
    }
    this.state = 'defend';
    void enemyDist;
  }

  private pickTarget(ctx: BotContext): void {
    let bestVisible: TargetInfo | null = null;
    let bestAny: TargetInfo | null = null;

    const consider = (
      x: number,
      z: number,
      eyeY: number,
      kind: 'player' | 'bot',
      bot: Bot | undefined,
      moving: boolean,
      crouching: boolean,
    ) => {
      const dist = Math.hypot(x - this.pos.x, z - this.pos.z);
      if (dist > 48) return;
      // eye to chest ray: low boxes block, low boxes do not hide a standing enemy
      const visible = los3D(ctx.map, this.pos.x, EYE, this.pos.z, x, eyeY - 0.35, z);
      const info: TargetInfo = { x, z, eyeY, chestY: eyeY - 0.35, dist, visible, kind, bot, moving, crouching };
      if (visible && (!bestVisible || dist < bestVisible.dist)) bestVisible = info;
      if (!bestAny || dist < bestAny.dist) bestAny = info;
    };

    if (ctx.playerAlive && ctx.playerTeam !== this.team) {
      consider(ctx.playerPos.x, ctx.playerPos.z, ctx.playerEyeY, 'player', undefined, ctx.playerMoving, ctx.playerCrouching);
    }
    for (const b of ctx.bots) {
      if (b === this || !b.alive || b.team === this.team) continue;
      consider(b.pos.x, b.pos.z, EYE, 'bot', b, b.moveSpeedNow > 0.4, false);
    }

    const target = (bestVisible ?? bestAny) as TargetInfo | null;
    this.target = target;
    this.targetVisible = !!bestVisible;
    this.combatSeen = this.targetVisible;

    const id = target ? (target.kind === 'player' ? 'player' : target.bot!.name) : '';
    if (id !== this.targetId) {
      this.targetId = id;
      this.aimDelay = 0.18 + Math.random() * 0.3;
      this.repathT = 0;
    }

    if (this.targetVisible && this.target) {
      this.lastSeen.x = this.target.x;
      this.lastSeen.z = this.target.z;
      this.lastSeenT = ctx.time;
      this.hasSeen = true;
      this.searchT = 4;
    }
  }

  private engageWish(ctx: BotContext): void {
    const t = this.target!;
    const dx = t.x - this.pos.x;
    const dz = t.z - this.pos.z;
    const dist = Math.max(0.001, Math.hypot(dx, dz));
    const ux = dx / dist;
    const uz = dz / dist;

    if (this.weapon === 'knife') {
      if (dist > 1.1) {
        this.wishX += ux;
        this.wishZ += uz;
      }
      return;
    }

    const range = this.preferred * (this.aggression > 0.8 ? 0.82 : 1);
    if (dist > range + 2.5) {
      this.wishX += ux;
      this.wishZ += uz;
    } else if (dist < range - 3) {
      this.wishX -= ux * 0.9;
      this.wishZ -= uz * 0.9;
    }
    this.strafeT -= 0.12;
    if (this.strafeT <= 0) {
      this.strafeT = 0.8 + Math.random() * 1.2;
      this.strafe = Math.random() < 0.5 ? -1 : 1;
    }
    if (dist < range + 8) {
      this.wishX += -uz * this.strafe * 0.85;
      this.wishZ += ux * this.strafe * 0.85;
    }
    void ctx;
  }

  private backAwayFrom(ctx: BotContext, t: TargetInfo): void {
    const dx = this.pos.x - t.x;
    const dz = this.pos.z - t.z;
    const d = Math.hypot(dx, dz) || 1;
    this.wishX += (dx / d) * 1.2;
    this.wishZ += (dz / d) * 1.2;
    // slide sideways toward the nearest cover tile
    if (!this.cover || this.coverT <= 0) {
      this.coverT = 1.2;
      this.cover = this.findCover(ctx, t.x, t.z);
    }
  }

  private defendWish(ctx: BotContext): void {
    this.patrolT -= 0.12;
    if (this.patrolT <= 0) {
      this.patrolT = 1.5 + Math.random() * 2;
      this.strafe = Math.random() < 0.5 ? -1 : 1;
    }
    this.wishX += Math.cos(ctx.time * 0.6 + this.pos.x) * 0.18;
    this.wishZ += Math.sin(ctx.time * 0.55 + this.pos.z) * 0.18;
  }

  private patrol(ctx: BotContext): void {
    this.patrolT -= 0.12;
    if (
      !this.patrolGoal ||
      this.patrolT <= 0 ||
      Math.hypot(this.patrolGoal.x - this.pos.x, this.patrolGoal.z - this.pos.z) < 1.5
    ) {
      this.patrolT = 6 + Math.random() * 5;
      const pts = ctx.map.navPoints;
      this.patrolGoal = pts[Math.floor(Math.random() * pts.length)];
      this.path = [];
      this.pathI = 0;
    }
    this.followTo(ctx, this.patrolGoal.x, this.patrolGoal.z, 0.8);
  }

  private findCover(ctx: BotContext, ex: number, ez: number): Vec2 | null {
    let best: Vec2 | null = null;
    let bestDist = 1e9;
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      const dist = 1.6 + (a % 3) * 1.5;
      const cx = this.pos.x + Math.cos(ang) * dist;
      const cz = this.pos.z + Math.sin(ang) * dist;
      if (circleBlocked(ctx.map, cx, cz, PLAYER_RADIUS)) continue;
      if (los3D(ctx.map, cx, EYE, cz, ex, EYE - 0.35, ez)) continue;
      const d = Math.hypot(cx - this.pos.x, cz - this.pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = { x: cx, z: cz };
      }
    }
    return best;
  }

  // -------------------------------------------------------------------- move

  private followTo(ctx: BotContext, tx: number, tz: number, speedMul: number): void {
    this.repathT -= 0.12;
    if (this.repathT <= 0 || this.path.length === 0) {
      this.repathT = 0.9 + Math.random() * 0.7;
      this.path = ctx.nav.findPathCached(this.pos.x, this.pos.z, tx, tz, ctx.time);
      this.pathI = 0;
    }
    if (this.path.length === 0) {
      const dx = tx - this.pos.x;
      const dz = tz - this.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > 1.2) {
        this.wishX += (dx / d) * speedMul;
        this.wishZ += (dz / d) * speedMul;
      }
      return;
    }
    if (this.pathI >= this.path.length) this.pathI = this.path.length - 1;
    let wp = this.path[this.pathI];
    let d = Math.hypot(wp.x - this.pos.x, wp.z - this.pos.z);
    if (d < 0.55 && this.pathI < this.path.length - 1) {
      this.pathI += 1;
      wp = this.path[this.pathI];
      d = Math.hypot(wp.x - this.pos.x, wp.z - this.pos.z);
    }
    if (d < 0.001) return;
    this.wishX += ((wp.x - this.pos.x) / d) * speedMul;
    this.wishZ += ((wp.z - this.pos.z) / d) * speedMul;
  }

  private moveStep(dt: number, ctx: BotContext): void {
    let wx = this.wishX;
    let wz = this.wishZ;
    if (this.sidestepT > 0) {
      this.sidestepT -= dt;
      wx += this.sidestepX * 1.4;
      wz += this.sidestepZ * 1.4;
    }
    const len = Math.hypot(wx, wz);
    const aiming = this.state === 'engage' || this.state === 'cover';

    if (len > 0.001) {
      wx /= len;
      wz /= len;
      let mul = this.state === 'retreat' ? 1.2 : this.state === 'search' ? 1 : 0.92;
      if (aiming) mul *= 0.62;
      if (this.weapon === 'knife') mul = 1.25;
      const step = this.speed * mul * dt;
      const res = moveCircle(ctx.map, this.pos.x, this.pos.z, wx * step, wz * step, PLAYER_RADIUS);
      this.pos.x = res.x;
      this.pos.z = res.z;
      this.moveSpeedNow = this.speed * mul;
      if (!aiming) this.yaw = turnTo(this.yaw, Math.atan2(-wx, -wz), dt * 7);
    } else {
      this.moveSpeedNow = 0;
    }

    if (this.target && (this.targetVisible || this.state === 'engage')) {
      const dx = this.target.x - this.pos.x;
      const dz = this.target.z - this.pos.z;
      this.yaw = turnTo(this.yaw, Math.atan2(-dx, -dz), dt * (this.targetVisible ? 8 : 5));
    }

    if (circleBlocked(ctx.map, this.pos.x, this.pos.z, PLAYER_RADIUS)) {
      const safe = resolveInside(ctx.map, this.pos.x, this.pos.z, PLAYER_RADIUS);
      this.pos.x = safe.x;
      this.pos.z = safe.z;
    }
  }

  // ------------------------------------------------------------------ combat

  private combat(dt: number, ctx: BotContext): void {
    const spec = WEAPONS[this.weapon];
    const t = this.target;
    if (!t || !this.targetVisible || this.aimDelay > 0 || this.reloadT > 0 || this.meleeWindup >= 0) return;

    if (spec.melee) {
      if (t.dist > spec.range) return;
      if (this.fireT > 0) return;
      this.fireT = 60 / spec.rpm + Math.random() * 0.15;
      this.character.fire();
      ctx.playShot('knife', this.pos.x, this.pos.z, this.volume(ctx), this.team);
      this.meleeWindup = 0.14;
      return;
    }

    if (this.fireT > 0) return;
    if (this.ammo <= 0) {
      this.beginReload();
      return;
    }
    if (t.dist > spec.range * 0.9) return;

    this.ammo -= 1;
    this.fireT = (60 / spec.rpm) * (1.25 + Math.random() * 0.5);
    this.burst -= 1;
    if (this.burst <= 0) {
      this.burst = spec.auto ? 3 + Math.floor(Math.random() * 4) : 1;
      this.fireT += spec.auto ? 0.4 + Math.random() * 0.8 : 0.3 + Math.random() * 0.6;
    }

    this.character.fire();
    ctx.playShot(spec.sound, this.pos.x, this.pos.z, this.volume(ctx), this.team);

    // The shot is a real ray. Cover blocks it, and the spark lands on the wall.
    const eyeY = 1.5;
    const aimY = t.chestY + (Math.random() - 0.5) * 0.14;
    const dx = t.x - this.pos.x;
    const dz = t.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const dy = aimY - eyeY;
    const hit = rayShoot(ctx.map, this.pos.x, eyeY, this.pos.z, dx, dy, dz, Math.min(spec.range, dist) + 0.5);
    if (hit && hit.dist < dist - 0.2) {
      return;
    }

    let chance = this.skill * (1 - Math.min(0.82, dist / 44));
    if (t.moving) chance *= 0.8;
    if (t.crouching) chance *= 0.9;
    if (this.moveSpeedNow > 0.5) chance *= 0.85;
    chance = Math.max(0.06, Math.min(0.8, chance));

    if (Math.random() < chance) {
      const head = Math.random() < 0.03 + this.skill * 0.06;
      let dmg = spec.damage * (head ? spec.headMul : 1);
      dmg *= 1 - spec.falloff * Math.min(1, dist / spec.range);
      dmg *= 0.9 + Math.random() * 0.2;
      if (t.kind === 'player') {
        ctx.damagePlayer(dmg, this.name);
      } else if (t.bot && t.bot.alive) {
        const died = t.bot.hit(dmg, this.pos.x, this.pos.z);
        if (died) ctx.onBotDeath(t.bot, this.name, this.team);
      }
    }
    void dt;
  }

  private strike(ctx: BotContext): void {
    const t = this.target;
    if (!t) return;
    const dx = t.x - this.pos.x;
    const dz = t.z - this.pos.z;
    if (Math.hypot(dx, dz) > 2.0) return;
    if (!losClear(ctx.map, this.pos.x, this.pos.z, t.x, t.z)) return;
    const dmg = WEAPONS.knife.damage * (0.85 + Math.random() * 0.3);
    if (t.kind === 'player') ctx.damagePlayer(dmg, this.name);
    else if (t.bot && t.bot.alive) {
      const died = t.bot.hit(dmg, this.pos.x, this.pos.z);
      if (died) ctx.onBotDeath(t.bot, this.name, this.team);
    }
  }

  private beginReload(): void {
    if (this.reloadT > 0) return;
    const spec = WEAPONS[this.weapon];
    if (this.ammo >= spec.mag) return;
    this.reloadT = spec.reloadTime + 0.25;
    this.state = 'reload';
  }

  private volume(ctx: BotContext): number {
    const d = Math.hypot(this.pos.x - ctx.playerPos.x, this.pos.z - ctx.playerPos.z);
    return Math.max(0.08, Math.min(1, 1 - d / 42));
  }

  private animate(dt: number, ctx: BotContext): void {
    this.character.group.position.copy(this.pos);
    this.character.group.rotation.y = this.yaw;
    this.character.update(dt, {
      speed: this.moveSpeedNow,
      aiming: (this.state === 'engage' || this.state === 'cover' || this.state === 'retreat') && this.targetVisible,
      dead: false,
      crouch: false,
      airborne: false,
      reloading: this.reloadT > 0,
      reloadTime: WEAPONS[this.weapon].reloadTime,
    });
    void ctx;
    void solidAt;
  }

  setDetailed(near: boolean): void {
    this.character.setDetailed(near);
  }
}

function turnTo(current: number, target: number, maxStep: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const step = Math.max(-maxStep, Math.min(maxStep, diff));
  return current + step;
}
