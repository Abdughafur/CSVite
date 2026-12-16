import * as THREE from 'three';
import { MAPS, TILE_HEIGHT, type MapDef, type MapId, type Vec2 } from './maps';
import { NavGrid, losClear } from './nav';
import { Bot, type Alert, type BotContext, type BotPersonality } from './bot';
import {
  WEAPONS,
  WEAPON_ORDER,
  BOT_NAMES,
  TEAMS,
  type TeamId,
  type WeaponId,
  type SoundKind,
} from './weapons';
import { buildGun, buildHands, disposeGunAssets, type GunModel } from './gunModels';
import { AkReloadController, applyAkReloadPose, type AkReloadRig } from './akReload';
import { Sfx } from './sfx';
import { DEFAULT_MATCH, DIFFICULTY, clampBots, splitBots, type MatchConfig } from './match';
import { DEFAULT_SETTINGS, pixelRatioFor, type GameSettings } from './settings';
import {
  circleBlocked,
  los3D,
  moveCircle,
  PLAYER_EYE,
  PLAYER_EYE_CROUCH,
  PLAYER_RADIUS,
  rayShoot,
  resolveInside,
  spawnArea,
} from './physics';

export type Phase = 'menu' | 'playing' | 'paused' | 'dead' | 'matchEnd';

export interface PlayerScore {
  name: string;
  team: TeamId;
  kills: number;
  deaths: number;
  alive: boolean;
  isPlayer: boolean;
}

export interface HudState {
  phase: Phase;
  team: TeamId;
  mapName: string;
  health: number;
  armor: number;
  weapon: string;
  weaponId: WeaponId;
  ammo: number;
  reserve: number;
  reloading: boolean;
  aiming: boolean;
  round: number;
  scoreCT: number;
  scoreT: number;
  aliveCT: number;
  aliveT: number;
  roundTime: number;
  notice: string;
  noticeSub: string;
  feed: Array<{ id: number; text: string; team: TeamId }>;
  scores: PlayerScore[];
  showScores: boolean;
  touch: boolean;
  winner: string;
  fps: number;
  totalBots: number;
  roundLimit: number;
  spectating: string;
  spectateMode: 'first' | 'third';
  scoped: boolean;
}

export const EMPTY_HUD: HudState = {
  phase: 'menu',
  team: 'ct',
  mapName: MAPS.desert.name,
  health: 100,
  armor: 100,
  weapon: 'AK-47',
  weaponId: 'ak47',
  ammo: 30,
  reserve: 120,
  reloading: false,
  aiming: false,
  round: 1,
  scoreCT: 0,
  scoreT: 0,
  aliveCT: 3,
  aliveT: 3,
  roundTime: 120,
  notice: '',
  noticeSub: '',
  feed: [],
  scores: [],
  showScores: false,
  touch: false,
  winner: '',
  fps: 60,
  totalBots: 5,
  roundLimit: 5,
  spectating: '',
  spectateMode: 'first',
  scoped: false,
};

export type { MatchConfig };

const FREEZE_TIME = 1.8;
const ROUND_END_TIME = 4;

function rnd(a: number, b: number): number {
  return a + Math.random() * (b - a);
}

function shuffle<T>(arr: T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ------------------------------------------------------------------ textures

function canvasTexture(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void, rx = 1, ry = 1): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 1;
  return tex;
}

function noiseFill(ctx: CanvasRenderingContext2D, s: number, base: [number, number, number], amount: number): void {
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const n = (Math.random() - 0.5) * amount;
      ctx.fillStyle = `rgb(${base[0] + n | 0},${base[1] + n | 0},${base[2] + n | 0})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

const matCache = new Map<MapId, Record<number, THREE.MeshLambertMaterial>>();

function buildMaterials(mapId: MapId): Record<number, THREE.MeshLambertMaterial> {
  const cached = matCache.get(mapId);
  if (cached) return cached;

  const mats: Record<number, THREE.MeshLambertMaterial> = {};
  const desert = mapId === 'desert';

  const wallTex = canvasTexture(64, (c, s) => {
    if (desert) {
      noiseFill(c, s, [206, 168, 112], 22);
      c.fillStyle = 'rgba(120,90,55,0.55)';
      for (let y = 0; y < s; y += 16) c.fillRect(0, y, s, 2);
      for (let row = 0; row < 4; row++) {
        const off = (row % 2) * 16;
        for (let x = 0; x < s; x += 32) c.fillRect((x + off) % s, row * 16, 2, 16);
      }
      c.fillStyle = 'rgba(255,240,210,0.25)';
      c.fillRect(0, 0, s, 3);
    } else {
      noiseFill(c, s, [118, 120, 124], 18);
      c.strokeStyle = 'rgba(60,62,66,0.6)';
      c.lineWidth = 2;
      for (let x = 0; x <= s; x += 32) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, s);
        c.stroke();
      }
      for (let y = 0; y <= s; y += 32) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(s, y);
        c.stroke();
      }
      c.fillStyle = 'rgba(200,120,60,0.35)';
      c.fillRect(30, 44, 12, 3);
    }
  });
  mats[1] = new THREE.MeshLambertMaterial({ map: wallTex });

  const crateTex = canvasTexture(64, (c, s) => {
    noiseFill(c, s, [150, 104, 56], 18);
    c.fillStyle = 'rgba(70,45,22,0.85)';
    c.fillRect(0, 0, s, 5);
    c.fillRect(0, s - 5, s, 5);
    c.fillRect(0, 0, 5, s);
    c.fillRect(s - 5, 0, 5, s);
    c.fillStyle = 'rgba(90,60,30,0.55)';
    for (let y = 14; y < s; y += 14) c.fillRect(0, y, s, 2);
    c.fillStyle = 'rgba(40,28,14,0.8)';
    c.fillRect(0, s / 2 - 2, s, 4);
  });
  mats[2] = new THREE.MeshLambertMaterial({ map: crateTex });

  const rockTex = canvasTexture(64, (c, s) => {
    noiseFill(c, s, [140, 124, 102], 34);
    c.fillStyle = 'rgba(90,78,62,0.5)';
    for (let i = 0; i < 40; i++) c.fillRect(Math.random() * s, Math.random() * s, 3, 2);
  });
  mats[3] = new THREE.MeshLambertMaterial({ map: rockTex });

  const metalTex = canvasTexture(64, (c, s) => {
    noiseFill(c, s, desert ? [150, 84, 52] : [96, 104, 112], 20);
    c.fillStyle = 'rgba(255,255,255,0.09)';
    for (let x = 0; x < s; x += 8) c.fillRect(x, 0, 2, s);
    c.fillStyle = 'rgba(0,0,0,0.25)';
    c.fillRect(0, 0, s, 4);
    c.fillRect(0, s - 4, s, 4);
  });
  mats[4] = new THREE.MeshLambertMaterial({ map: metalTex });

  const machineTex = canvasTexture(64, (c, s) => {
    noiseFill(c, s, desert ? [128, 120, 86] : [78, 96, 82], 16);
    c.fillStyle = 'rgba(20,24,20,0.35)';
    c.fillRect(10, 10, s - 20, 12);
    c.fillRect(10, s - 26, s - 20, 8);
    c.fillStyle = 'rgba(230,200,120,0.5)';
    c.fillRect(6, 6, 4, 4);
    c.fillRect(s - 10, 6, 4, 4);
    c.fillStyle = 'rgba(190,80,40,0.5)';
    c.fillRect(24, 30, 16, 5);
  });
  mats[5] = new THREE.MeshLambertMaterial({ map: machineTex });

  mats[6] = new THREE.MeshLambertMaterial({ color: desert ? 0xb5a486 : 0x7d858c });

  matCache.set(mapId, mats);
  return mats;
}

const floorMatCache = new Map<MapId, THREE.MeshLambertMaterial>();

function buildFloorMaterial(mapId: MapId, w: number, h: number): THREE.MeshLambertMaterial {
  const cached = floorMatCache.get(mapId);
  if (cached) return cached;
  const desert = mapId === 'desert';
  const tex = canvasTexture(
    128,
    (c, s) => {
      if (desert) {
        noiseFill(c, s, [210, 178, 128], 24);
        c.fillStyle = 'rgba(160,130,88,0.5)';
        for (let i = 0; i < 90; i++) c.fillRect(Math.random() * s, Math.random() * s, 2, 2);
        c.fillStyle = 'rgba(236,214,164,0.35)';
        for (let i = 0; i < 40; i++) c.fillRect(Math.random() * s, Math.random() * s, 3, 3);
        c.fillStyle = 'rgba(150,120,80,0.25)';
        for (let i = 0; i < 5; i++) c.fillRect(Math.random() * s, Math.random() * s, 20, 2);
      } else {
        noiseFill(c, s, [74, 76, 80], 20);
        c.strokeStyle = 'rgba(40,42,46,0.75)';
        c.lineWidth = 2;
        for (let x = 0; x <= s; x += 64) {
          c.beginPath();
          c.moveTo(x, 0);
          c.lineTo(x, s);
          c.stroke();
        }
        for (let y = 0; y <= s; y += 64) {
          c.beginPath();
          c.moveTo(0, y);
          c.lineTo(s, y);
          c.stroke();
        }
        c.fillStyle = 'rgba(220,200,120,0.35)';
        c.fillRect(40, 60, 30, 3);
      }
    },
    w / 4,
    h / 4,
  );
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  floorMatCache.set(mapId, mat);
  return mat;
}

// -------------------------------------------------------------------- engine

export class GameEngine {
  private viewCanvas: HTMLCanvasElement;
  private hudCanvas: HTMLCanvasElement;
  private hudCtx: CanvasRenderingContext2D;
  private onHud: (h: HudState) => void;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private sun: THREE.DirectionalLight | null = null;

  private map: MapDef = MAPS.desert;
  private nav = new NavGrid(MAPS.desert);
  private world = new THREE.Group();
  private lights = new THREE.Group();
  private bots: Bot[] = [];

  private phase: Phase = 'menu';
  private team: TeamId = 'ct';
  private cfg: MatchConfig = { ...DEFAULT_MATCH };
  private playerAlive = true;

  private pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private health = 100;
  private armor = 100;
  private crouch = false;
  private sprint = false;
  private onGround = true;
  private bobPhase = 0;
  private landDip = 0;
  private stepDist = 0;

  private weapon: WeaponId = 'ak47';
  private ammo: Record<WeaponId, number> = { ak47: 30, deagle: 7, m249: 100, awp: 5, knife: 0 };
  private reserve: Record<WeaponId, number> = { ak47: 120, deagle: 49, m249: 200, awp: 30, knife: 0 };
  private nextFire = 0;
  private switchT = 0;
  private scoped = false;
  private knifeTimer = -1;
  private knifeSwing = 0;
  private spectateTarget: Bot | null = null;
  private spectateMode: 'first' | 'third' = 'first';
  private alerts: Alert[] = [];
  private reloadEnd = 0;
  private reloadStart = 0;
  private gunKick = 0;
  private pitchKick = 0;
  private muzzleT = 0;
  private hitT = 0;
  private dmgT = 0;
  private aiming = false;

  private viewmodel = new THREE.Group();
  private gunHolder = new THREE.Group();
  private viewGun: GunModel | null = null;
  private magBasePos = new THREE.Vector3();
  private magBaseRot = new THREE.Euler();
  private akReload = new AkReloadController();
  private akRig: AkReloadRig | null = null;
  private muzzleLight!: THREE.PointLight;
  private muzzleGlow!: THREE.Mesh;
  private muzzlePlaneGeo = new THREE.PlaneGeometry(0.26, 0.26);
  private muzzleMat = new THREE.MeshBasicMaterial({
    color: 0xffe89a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  private keys = new Set<string>();
  private stickX = 0;
  private stickY = 0;
  private trigger = false;
  private triggerLatch = false;
  private adsHeld = false;
  private touchMode = false;
  private showScores = false;

  private round = 1;
  private scoreCT = 0;
  private scoreT = 0;
  private freezeT = 0;
  private roundEndT = 0;
  private roundOver = false;
  private roundTime = 120;
  private winner = '';

  private notice = '';
  private noticeSub = '';
  private noticeT = 0;
  private feed: Array<{ id: number; text: string; team: TeamId; t: number }> = [];
  private feedId = 1;

  private time = 0;
  private frame = 0;
  private hudT = 0;
  private raf = 0;
  private lastStep = 0;
  private playerKills = 0;
  private playerDeaths = 0;
  private fps = 60;

  private sparks: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; life: number }> = [];
  private sparkGeo = new THREE.PlaneGeometry(0.085, 0.085);
  private sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, depthWrite: false });

  private sfx = new Sfx();
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private mouseSens = 0.0022;
  private touchSens = 0.0042;
  private spawnCache = new Map<string, Vec2[]>();

  constructor(viewCanvas: HTMLCanvasElement, hudCanvas: HTMLCanvasElement, onHud: (h: HudState) => void) {
    this.viewCanvas = viewCanvas;
    this.hudCanvas = hudCanvas;
    this.onHud = onHud;
    const hctx = hudCanvas.getContext('2d');
    if (!hctx) throw new Error('no 2d context');
    this.hudCtx = hctx;

    this.renderer = new THREE.WebGLRenderer({ canvas: viewCanvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x0b0e13, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 16 / 9, 0.06, 150);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.scene.add(this.world);
    this.scene.add(this.lights);

    this.setupViewmodel();
    const viewLight = new THREE.PointLight(0xffffff, 7, 3.2, 2);
    viewLight.position.set(0.3, 0.25, 0.1);
    this.camera.add(viewLight);
    this.bind();
    this.resize();
    this.loadMap(MAPS.desert);
    this.emitHud();
    if (import.meta.env.DEV) {
      // dev hook: lets the developer step the engine while the tab is hidden
      (window as unknown as { __cs?: GameEngine }).__cs = this;
    }
  }

  // ---------------------------------------------------------------- viewmodel

  private setupViewmodel(): void {
    this.viewmodel.position.set(0.26, -0.2, -0.52);
    this.camera.add(this.viewmodel);
    this.viewmodel.add(this.gunHolder);

    this.muzzleLight = new THREE.PointLight(0xffcc77, 0, 5, 2);
    this.muzzleLight.position.set(0.1, -0.05, -0.55);
    this.camera.add(this.muzzleLight);

    this.rebuildGun();
  }

  private rebuildGun(): void {
    // A rebuilt gun always starts from a clean reload state.
    this.akReload.cancel();
    this.akRig = null;
    this.gunHolder.position.set(0, 0, 0);
    this.gunHolder.rotation.set(0, 0, 0);
    while (this.gunHolder.children.length) {
      const c = this.gunHolder.children.pop()!;
      c.removeFromParent();
    }
    this.viewGun = buildGun(this.weapon);
    this.magBasePos.copy(this.viewGun.mag.position);
    this.magBaseRot.copy(this.viewGun.mag.rotation);
    this.viewGun.group.scale.setScalar(0.78);
    const hands = buildHands(this.sleeveColor(), undefined, this.weapon);
    this.viewGun.group.add(hands);
    this.gunHolder.add(this.viewGun.group);
    if (this.weapon === 'ak47') {
      const leftHand = hands.getObjectByName('akHandLeft') ?? null;
      this.akRig = {
        mag: this.viewGun.mag,
        bolt: this.viewGun.bolt,
        leftHand,
        magBasePos: this.magBasePos,
        magBaseRot: this.magBaseRot,
        handRestPos: leftHand ? leftHand.position.clone() : new THREE.Vector3(),
        handRestRot: leftHand ? leftHand.rotation.clone() : new THREE.Euler(),
      };
    }
    this.muzzleGlow = new THREE.Mesh(this.muzzlePlaneGeo, this.muzzleMat);
    this.muzzleGlow.position.set(0, 0.02, -0.02);
    this.viewGun.muzzle.add(this.muzzleGlow);
    const [x, y, z] = WEAPONS[this.weapon].view;
    this.viewmodel.position.set(x, y, z);
  }

  private sleeveColor(): number {
    return this.team === 'ct' ? 0x2c4a78 : 0x8a5730;
  }

  // ------------------------------------------------------------------- setup

  private bind(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onLockChange);
    this.viewCanvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    this.viewCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private onResize = (): void => this.resize();
  private onBlur = (): void => {
    this.keys.clear();
    this.trigger = false;
    if (this.phase === 'playing') this.pause();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') {
      if (this.phase === 'playing' || this.phase === 'dead') this.pause();
      return;
    }
    if (e.code === 'Tab') {
      e.preventDefault();
      this.showScores = true;
      this.emitHud();
      return;
    }
    if (this.phase !== 'playing' && this.phase !== 'dead') return;

    // spectator controls take priority while dead
    if (this.phase === 'dead') {
      if (e.code === 'ArrowRight' || e.code === 'KeyE' || e.code === 'Space') {
        e.preventDefault();
        this.cycleSpectate(1);
        return;
      }
      if (e.code === 'ArrowLeft' || e.code === 'KeyQ') {
        e.preventDefault();
        this.cycleSpectate(-1);
        return;
      }
      if (e.code === 'KeyV') {
        this.toggleSpectateMode();
        return;
      }
    }

    if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    this.keys.add(e.code);
    if (e.code === 'Space') this.jump();
    if (e.code === 'KeyR') this.startReload();
    if (e.code === 'KeyC') this.toggleCrouch();
    if (e.code === 'Digit1') this.switchWeapon('ak47');
    if (e.code === 'Digit2') this.switchWeapon('deagle');
    if (e.code === 'Digit3') this.switchWeapon('m249');
    if (e.code === 'Digit4') this.switchWeapon('awp');
    if (e.code === 'Digit5') this.switchWeapon('knife');
    if (e.code === 'KeyQ') this.cycleWeapon();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Tab') {
      this.showScores = false;
      this.emitHud();
    }
    this.keys.delete(e.code);
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing' && this.phase !== 'dead') return;
    if (this.touchMode) return;
    if (document.pointerLockElement !== this.viewCanvas) {
      this.lockPointer();
      return;
    }
    if (this.phase === 'dead') {
      if (e.button === 0) this.cycleSpectate(1);
      else if (e.button === 2) this.toggleSpectateMode();
      return;
    }
    if (e.button === 0) this.setTrigger(true);
    else if (e.button === 2) this.setAim(true);
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.setTrigger(false);
    if (e.button === 2) this.setAim(false);
  };

  private onMouseMove = (e: MouseEvent): void => {
    if ((this.phase !== 'playing' && this.phase !== 'dead') || this.touchMode) return;
    if (document.pointerLockElement !== this.viewCanvas) return;
    const sens = this.mouseSens * (this.scoped ? 0.4 : 1);
    this.yaw -= e.movementX * sens;
    this.pitch -= e.movementY * sens * 0.82;
    this.clampPitch();
  };

  private onLockChange = (): void => {
    if (this.phase === 'playing' && !this.touchMode && document.pointerLockElement !== this.viewCanvas) {
      this.pause();
    }
  };

  private lockPointer(): void {
    if (this.touchMode) return;
    try {
      const res = this.viewCanvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (res && typeof res.catch === 'function') res.catch(() => undefined);
    } catch {
      /* ignore */
    }
  }

  private clampPitch(): void {
    const lim = 1.35;
    this.pitch = Math.max(-lim, Math.min(lim, this.pitch));
  }

  resize(): void {
    const w = Math.max(320, this.viewCanvas.clientWidth || window.innerWidth);
    const h = Math.max(240, this.viewCanvas.clientHeight || window.innerHeight);
    const dpr = pixelRatioFor(this.settings, this.touchMode);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.hudCanvas.width = Math.round(w * dpr);
    this.hudCanvas.height = Math.round(h * dpr);
    this.hudCanvas.style.width = w + 'px';
    this.hudCanvas.style.height = h + 'px';
    this.hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ------------------------------------------------------------------- maps

  private loadMap(def: MapDef): void {
    this.scene.remove(this.world);
    this.world.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose?.();
    });
    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.scene.remove(this.lights);
    this.lights = new THREE.Group();
    this.scene.add(this.lights);

    this.map = def;
    this.nav = new NavGrid(def);
    this.spawnCache.clear();

    const materials = buildMaterials(def.id);
    const geom = new THREE.BoxGeometry(1, 1, 1);
    const buckets = new Map<number, Array<{ x: number; z: number; h: number }>>();
    for (let z = 0; z < def.h; z++) {
      for (let x = 0; x < def.w; x++) {
        const t = def.tiles[z * def.w + x];
        if (!t) continue;
        let arr = buckets.get(t);
        if (!arr) {
          arr = [];
          buckets.set(t, arr);
        }
        const jitter = t === 3 ? 0.85 + Math.random() * 0.3 : 1;
        arr.push({ x, z, h: (TILE_HEIGHT[t] ?? 3) * jitter });
      }
    }

    const dummy = new THREE.Object3D();
    buckets.forEach((list, tileId) => {
      const mesh = new THREE.InstancedMesh(geom, materials[tileId] ?? materials[1], list.length);
      list.forEach((it, i) => {
        dummy.position.set(it.x + 0.5, it.h / 2, it.z + 0.5);
        dummy.rotation.set(0, tileId === 3 ? Math.random() * Math.PI : 0, 0);
        dummy.scale.set(1, it.h, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = true;
      this.world.add(mesh);
    });

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(def.w, def.h), buildFloorMaterial(def.id, def.w, def.h));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(def.w / 2, 0, def.h / 2);
    this.world.add(floor);

    if (def.ceilingHeight > 0) {
      const ceiling = new THREE.Mesh(
        new THREE.PlaneGeometry(def.w, def.h),
        new THREE.MeshLambertMaterial({ color: 0x3b424c }),
      );
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.set(def.w / 2, def.ceilingHeight, def.h / 2);
      this.world.add(ceiling);

      const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff0c8 });
      for (let i = 0; i < 4; i++) {
        const lx = 7 + i * 7;
        const lz = def.h / 2 + (i % 2 ? 6 : -6);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.16, 0.7), lampMat);
        lamp.position.set(lx, def.ceilingHeight - 0.4, lz);
        this.world.add(lamp);
        const pl = new THREE.PointLight(0xffe6b8, 26, 26, 2);
        pl.position.set(lx, def.ceilingHeight - 0.8, lz);
        this.lights.add(pl);
      }
    }

    this.addProps(def);

    const hemi = new THREE.HemisphereLight(def.outdoor ? 0xcfe3ff : 0x6a7c96, def.outdoor ? 0xcbb083 : 0x2b2f36, def.ambient);
    this.lights.add(hemi);
    const sun = new THREE.DirectionalLight(def.sunColor, def.outdoor ? 1.5 : 0.5);
    sun.position.set(def.w * 0.7, 42, def.h * 0.25);
    sun.castShadow = this.settings.shadows;
    sun.shadow.mapSize.set(1024, 1024);
    const span = Math.max(def.w, def.h) * 0.75;
    sun.shadow.camera.left = -span;
    sun.shadow.camera.right = span;
    sun.shadow.camera.top = span;
    sun.shadow.camera.bottom = -span;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 120;
    sun.shadow.bias = -0.0015;
    this.sun = sun;
    this.lights.add(sun);
    if (!def.outdoor) this.lights.add(new THREE.AmbientLight(0x9aa8b8, 1.05));

    this.scene.background = new THREE.Color(def.skyColor);
    this.scene.fog = new THREE.Fog(def.fogColor, def.fogNear, def.fogFar);

    this.world.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.castShadow = this.settings.shadows;
    });

    this.clearBots();
  }

  private addProps(def: MapDef): void {
    const dummy = new THREE.Object3D();
    const barrelBody = new THREE.CylinderGeometry(0.28, 0.28, 0.86, 10);
    const barrelRing = new THREE.CylinderGeometry(0.3, 0.3, 0.07, 10);
    const barrelMat = new THREE.MeshLambertMaterial({ color: def.outdoor ? 0x8d4426 : 0x38606b });
    const ringMat = new THREE.MeshLambertMaterial({ color: 0x2a2c2e });
    const bagGeo = new THREE.BoxGeometry(0.8, 0.24, 0.42);
    const bagMat = new THREE.MeshLambertMaterial({ color: def.outdoor ? 0x9a8a62 : 0x6b6a58 });
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x8a6236 });
    const pipeGeo = new THREE.CylinderGeometry(0.16, 0.16, 2.4, 8);
    const pipeMat = new THREE.MeshLambertMaterial({ color: def.outdoor ? 0x8a7a62 : 0x6e747a });
    const tankGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.7, 12);
    const tankMat = new THREE.MeshLambertMaterial({ color: def.outdoor ? 0xb0a792 : 0x59636b });

    for (const p of def.props) {
      const grp = new THREE.Group();
      grp.position.set(p.x, 0, p.z);
      grp.rotation.y = p.rot ?? 0;
      const s = p.scale ?? 1;
      grp.scale.setScalar(s);
      if (p.kind === 'barrel') {
        const body = new THREE.Mesh(barrelBody, barrelMat);
        body.position.y = 0.43;
        grp.add(body);
        for (const y of [0.24, 0.62]) {
          const r = new THREE.Mesh(barrelRing, ringMat);
          r.position.y = y;
          grp.add(r);
        }
      } else if (p.kind === 'sandbag') {
        for (let i = 0; i < 3; i++) {
          const b = new THREE.Mesh(bagGeo, bagMat);
          b.position.set((i % 2 ? 0.1 : -0.1), 0.12 + Math.floor(i / 2) * 0.24, 0);
          b.rotation.y = (i - 1) * 0.12;
          grp.add(b);
        }
        const top = new THREE.Mesh(bagGeo, bagMat);
        top.position.y = 0.6;
        grp.add(top);
      } else if (p.kind === 'pallet') {
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.1, 0.9), woodMat);
        base.position.y = 0.1;
        grp.add(base);
        for (let i = 0; i < 4; i++) {
          const slat = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 0.12), woodMat);
          slat.position.set(0, 0.18, -0.33 + i * 0.22);
          grp.add(slat);
        }
      } else if (p.kind === 'pipe') {
        const pipe = new THREE.Mesh(pipeGeo, pipeMat);
        pipe.rotation.z = Math.PI / 2;
        pipe.position.y = 1.5;
        grp.add(pipe);
        const vert = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.5, 8), pipeMat);
        vert.position.set(-1.0, 0.75, 0);
        grp.add(vert);
      } else if (p.kind === 'tank') {
        const tank = new THREE.Mesh(tankGeo, tankMat);
        tank.position.y = 0.85;
        grp.add(tank);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 0.2, 10), ringMat);
        cap.position.y = 1.78;
        grp.add(cap);
      } else {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 6), ringMat);
        pole.position.y = 1.7;
        grp.add(pole);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 0.3), new THREE.MeshBasicMaterial({ color: 0xfff0c0 }));
        lamp.position.y = 3.3;
        grp.add(lamp);
      }
      grp.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.castShadow = this.settings.shadows;
      });
      this.world.add(grp);
    }
    void dummy;
  }

  private clearBots(): void {
    for (const b of this.bots) b.character.dispose();
    this.bots = [];
  }

  // ------------------------------------------------------------------ match

  startMatch(cfg: MatchConfig): void {
    this.cfg = {
      ...cfg,
      botCount: clampBots(cfg.botCount),
      rounds: Math.max(1, Math.min(30, Math.round(cfg.rounds))),
      roundTime: Math.max(30, Math.min(600, Math.round(cfg.roundTime))),
    };
    this.team = cfg.team;
    this.round = 1;
    this.scoreCT = 0;
    this.scoreT = 0;
    this.playerKills = 0;
    this.playerDeaths = 0;
    this.winner = '';
    this.feed = [];
    this.showScores = false;
    this.roundOver = false;
    this.notice = '';
    this.spectateTarget = null;
    this.spectateMode = 'first';
    this.scoped = false;
    this.knifeTimer = -1;
    this.knifeSwing = 0;
    this.alerts = [];
    this.sfx.unlock();
    this.sfx.enabled = true;
    this.loadMap(MAPS[this.cfg.map]);
    this.rebuildGun();
    this.createBots();
    this.beginRound();
    this.phase = 'playing';
    if (!this.touchMode) this.lockPointer();
    this.sfx.startAmbient(!this.map.outdoor);
    this.sfx.roundStart();
    this.emitHud();
  }

  private createBots(): void {
    this.clearBots();
    const split = splitBots(this.cfg.botCount);
    const enemyTeam: TeamId = this.team === 'ct' ? 't' : 'ct';
    // explicit guard: never start with an empty opposing team
    let ctBots = split.ct;
    let tBots = split.t;
    if (enemyTeam === 'ct' && ctBots === 0) ctBots = 1;
    if (enemyTeam === 't' && tBots === 0) tBots = 1;

    const names = shuffle(BOT_NAMES);
    const weapons: WeaponId[] = ['ak47', 'ak47', 'm249', 'deagle', 'awp', 'knife', 'ak47', 'deagle', 'm249', 'awp'];
    const personalities: BotPersonality[] = ['aggressive', 'balanced', 'defensive', 'patrol'];
    const diff = DIFFICULTY[this.cfg.difficulty];

    const make = (team: TeamId, index: number) => {
      const base = names[index % names.length];
      const name = index >= names.length ? `${base}-${Math.floor(index / names.length) + 1}` : base;
      const skill = Math.max(0.16, Math.min(0.9, diff.skill + rnd(-0.08, 0.08)));
      const weapon = weapons[index % weapons.length];
      const personality = personalities[(index + (team === 'ct' ? 0 : 1)) % personalities.length];
      const bot = new Bot(team, name, weapon, skill, personality, index % 4);
      this.bots.push(bot);
    };

    for (let i = 0; i < ctBots; i++) make('ct', i);
    for (let i = 0; i < tBots; i++) make('t', ctBots + i);
    for (const b of this.bots) this.world.add(b.character.group);
  }

  private spawnSpots(team: TeamId, count: number): Vec2[] {
    const key = `${this.map.id}:${team}:${count}`;
    const cached = this.spawnCache.get(key);
    if (cached) return cached;
    const anchor = this.map.spawns[team][0];
    const area = spawnArea(this.map, anchor.x + 0.5, anchor.z + 0.5, count + 2, 10);
    this.spawnCache.set(key, area);
    return area;
  }

  private beginRound(): void {
    const mySpots = this.spawnSpots(this.team, this.bots.length + 1);
    const enemyTeam: TeamId = this.team === 'ct' ? 't' : 'ct';
    const enemySpots = this.spawnSpots(enemyTeam, this.bots.length + 1);

    const mySpawn = mySpots[0] ?? { x: this.map.spawns[this.team][0].x + 0.5, z: this.map.spawns[this.team][0].z + 0.5 };
    this.pos.set(mySpawn.x, 0, mySpawn.z);
    this.vel.set(0, 0, 0);
    this.health = 100;
    this.armor = 100;
    this.playerAlive = true;
    this.ammo = { ak47: 30, deagle: 7, m249: 100, awp: 5, knife: 0 };
    this.reserve = { ak47: 120, deagle: 49, m249: 200, awp: 30, knife: 0 };
    this.reloadEnd = 0;
    this.akReload.cancel();
    this.switchT = 0;
    this.scoped = false;
    this.knifeTimer = -1;
    this.knifeSwing = 0;
    this.spectateTarget = null;
    this.alerts = [];
    this.crouch = false;
    this.onGround = true;
    this.pitch = 0;
    this.landDip = 0;
    this.stepDist = 0;
    const enemyCenter = enemySpots[0] ?? { x: this.map.goals[enemyTeam].x, z: this.map.goals[enemyTeam].z };
    this.yaw = Math.atan2(this.pos.x - enemyCenter.x, this.pos.z - enemyCenter.z);

    // allies spawn from the far end of the spawn area, away from the player
    const allySpots = mySpots
      .slice(1)
      .sort((a, b) => Math.hypot(b.x - mySpawn.x, b.z - mySpawn.z) - Math.hypot(a.x - mySpawn.x, a.z - mySpawn.z));
    let ai = 0;
    let ei = 1;
    for (const b of this.bots) {
      const spots = b.team === this.team ? allySpots : enemySpots;
      const idx = b.team === this.team ? ai++ : ei++;
      const spot = spots[idx % Math.max(1, spots.length)] ?? spots[0] ?? { x: this.map.spawns[b.team][0].x + 0.5, z: this.map.spawns[b.team][0].z + 0.5 };
      const safe = this.reserveSpot(spot, idx);
      const face = b.team === this.team ? this.yaw : this.yaw + Math.PI;
      b.reset(safe.x, safe.z, face);
    }

    this.freezeT = FREEZE_TIME;
    this.roundOver = false;
    this.roundEndT = 0;
    this.roundTime = this.cfg.roundTime;
    this.phase = 'playing';
    this.setNotice(`ROUND ${this.round}`, `${TEAMS[this.team].name} vs ${TEAMS[enemyTeam].name}`);
    this.emitHud();
  }

  /** Keep bots apart on the spawn grid. */
  private reserveSpot(spot: Vec2, index: number): Vec2 {
    const ring = Math.floor(index / 6);
    const ang = (index % 6) * (Math.PI / 3) + ring * 0.4;
    const rad = 0.35 + ring * 0.42;
    const x = spot.x + Math.cos(ang) * rad;
    const z = spot.z + Math.sin(ang) * rad;
    const safe = resolveInside(this.map, x, z, PLAYER_RADIUS);
    return { x: safe.x, z: safe.z };
  }

  private endRound(winnerTeam: TeamId, reason = ''): void {
    if (this.roundOver) return;
    this.roundOver = true;
    this.roundEndT = ROUND_END_TIME;
    if (winnerTeam === 'ct') this.scoreCT += 1;
    else this.scoreT += 1;
    const sub = reason || `Score ${this.scoreCT} : ${this.scoreT}`;
    this.setNotice(`${TEAMS[winnerTeam].short} WIN THE ROUND`, sub);
    this.sfx.roundEnd();
    this.emitHud();
  }

  private nextRound(): void {
    if (this.scoreCT >= this.cfg.rounds || this.scoreT >= this.cfg.rounds) {
      this.winner = this.scoreCT >= this.cfg.rounds ? 'ct' : 't';
      this.phase = 'matchEnd';
      this.sfx.stopAmbient();
      if (document.pointerLockElement === this.viewCanvas) document.exitPointerLock();
      this.emitHud();
      return;
    }
    this.round += 1;
    this.beginRound();
    this.sfx.roundStart();
  }

  // -------------------------------------------------------------- public API

  start(): void {
    this.lastStep = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onLockChange);
    this.viewCanvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.sfx.stopAmbient();
    this.renderer.dispose();
    disposeGunAssets();
  }

  applySettings(s: GameSettings): void {
    this.settings = s;
    this.mouseSens = 0.0022 * s.sensitivity;
    this.sfx.setVolumes({ master: s.master, sfx: s.sfx, ambient: s.ambient });
    this.camera.fov = s.fov;
    this.camera.updateProjectionMatrix();
    this.renderer.shadowMap.enabled = true;
    if (this.sun) this.sun.castShadow = s.shadows;
    this.world.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.castShadow = s.shadows;
    });
    this.resize();
  }

  pause(): void {
    if (this.phase !== 'playing' && this.phase !== 'dead') return;
    this.phase = 'paused';
    this.trigger = false;
    this.keys.clear();
    this.scoped = false;
    this.sfx.stopAmbient();
    if (document.pointerLockElement === this.viewCanvas) document.exitPointerLock();
    this.emitHud();
  }

  resume(): void {
    if (this.phase !== 'paused') return;
    this.phase = this.playerAlive ? 'playing' : 'dead';
    if (!this.touchMode) this.lockPointer();
    this.sfx.startAmbient(!this.map.outdoor);
    this.emitHud();
  }

  restartMatch(): void {
    this.startMatch(this.cfg);
  }

  quitToMenu(): void {
    this.phase = 'menu';
    this.trigger = false;
    this.showScores = false;
    this.spectateTarget = null;
    this.scoped = false;
    this.clearBots();
    this.sfx.stopAmbient();
    if (document.pointerLockElement === this.viewCanvas) document.exitPointerLock();
    this.emitHud();
  }

  setTouchMode(v: boolean): void {
    this.touchMode = v;
    if (v && document.pointerLockElement === this.viewCanvas) document.exitPointerLock();
    this.resize();
    this.emitHud();
  }

  setTrigger(v: boolean): void {
    if (v) this.sfx.unlock();
    this.trigger = v;
    if (!v) this.triggerLatch = false;
  }

  setAim(v: boolean): void {
    this.adsHeld = v;
  }

  setStick(x: number, y: number): void {
    this.stickX = Math.max(-1, Math.min(1, x));
    this.stickY = Math.max(-1, Math.min(1, y));
  }

  look(dx: number, dy: number): void {
    this.yaw -= dx * this.touchSens;
    this.pitch -= dy * this.touchSens;
    this.clampPitch();
  }

  jump(): void {
    if (this.phase !== 'playing' || !this.playerAlive) return;
    if (this.freezeT > 0) return;
    if (this.onGround) {
      this.vel.y = 4.5;
      this.onGround = false;
      this.sfx.jump();
    }
  }

  toggleCrouch(): void {
    if (this.freezeT > 0) return;
    this.crouch = !this.crouch;
  }

  startReload(): void {
    if (this.phase !== 'playing' || !this.playerAlive) return;
    const spec = WEAPONS[this.weapon];
    if (spec.melee) return;
    if (this.time < this.reloadEnd) return;
    if (this.ammo[this.weapon] >= spec.mag || this.reserve[this.weapon] <= 0) return;
    this.reloadStart = this.time;
    this.reloadEnd = this.time + spec.reloadTime;
    if (this.weapon === 'ak47') this.akReload.start(spec.reloadTime);
    this.sfx.reload(0);
    window.setTimeout(() => this.sfx.reload(2), Math.round(spec.reloadTime * 600));
    this.emitHud();
  }

  switchWeapon(id: WeaponId): void {
    if (this.phase !== 'playing' || !this.playerAlive) return;
    if (this.weapon === id) return;
    // switching cancels a reload; no ammo is given before it finishes
    if (this.time < this.reloadEnd) {
      this.reloadEnd = 0;
      this.akReload.cancel();
      this.sfx.reload(0, WEAPONS[this.weapon].sound);
    }
    this.weapon = id;
    this.triggerLatch = true;
    this.switchT = 0.4;
    this.knifeTimer = -1;
    this.rebuildGun();
    this.sfx.click();
    this.emitHud();
  }

  cycleWeapon(): void {
    const i = WEAPON_ORDER.indexOf(this.weapon);
    this.switchWeapon(WEAPON_ORDER[(i + 1) % WEAPON_ORDER.length]);
  }

  // ------------------------------------------------------------------ loop

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    let dt = (now - this.lastStep) / 1000;
    this.lastStep = now;
    if (dt > 0.06) dt = 0.06;
    if (dt < 0) dt = 0;
    this.time += dt;
    this.frame += 1;
    this.fps = this.fps * 0.9 + (1 / Math.max(0.001, dt)) * 0.1;

    if (this.phase === 'playing' || this.phase === 'dead') this.update(dt);
    else if (this.phase === 'menu' || this.phase === 'matchEnd') {
      const t = this.time * 0.1;
      this.camera.position.set(this.map.w / 2 + Math.cos(t) * 16, 8, this.map.h / 2 + Math.sin(t) * 16);
      this.camera.lookAt(this.map.w / 2, 1, this.map.h / 2);
      this.camera.fov = this.settings.fov;
      this.camera.updateProjectionMatrix();
    }

    this.viewmodel.visible = this.phase === 'playing' && !this.scoped;
    if (this.viewmodel.visible) this.updateViewmodel(dt);
    this.renderer.render(this.scene, this.camera);
    this.drawHud();

    this.hudT += dt;
    if (this.hudT > 0.12) {
      this.hudT = 0;
      this.emitHud();
    }
  };

  private update(dt: number): void {
    const spec = WEAPONS[this.weapon];

    if (this.freezeT > 0) this.freezeT -= dt;
    if (this.roundOver) {
      this.roundEndT -= dt;
      if (this.roundEndT <= 0) this.nextRound();
    } else if (this.phase === 'playing' && this.freezeT <= 0) {
      this.roundTime -= dt;
      if (this.roundTime <= 0) {
        this.roundTime = 0;
        this.endRound('ct', 'Time ran out - defenders hold');
      }
    }

    if (this.reloadEnd > 0 && this.time >= this.reloadEnd) {
      const need = spec.mag - this.ammo[this.weapon];
      const take = Math.min(need, this.reserve[this.weapon]);
      this.ammo[this.weapon] += take;
      this.reserve[this.weapon] -= take;
      this.reloadEnd = 0;
    }
    if (this.weapon === 'ak47') this.akReload.update(dt);

    this.gunKick = Math.max(0, this.gunKick - dt * 7);
    this.muzzleT = Math.max(0, this.muzzleT - dt);
    this.hitT = Math.max(0, this.hitT - dt);
    this.dmgT = Math.max(0, this.dmgT - dt * 1.5);
    this.pitchKick -= this.pitchKick * Math.min(1, dt * 8);
    this.noticeT = Math.max(0, this.noticeT - dt);
    this.landDip = Math.max(0, this.landDip - dt * 3.2);
    if (this.switchT > 0) this.switchT -= dt;
    this.knifeSwing = Math.max(0, this.knifeSwing - dt * 4);

    if (this.knifeTimer >= 0) {
      this.knifeTimer -= dt;
      if (this.knifeTimer < 0) this.meleeStrike();
    }

    if (this.playerAlive) this.updatePlayer(dt);
    this.updateBots(dt);
    this.updateSparks(dt);
    this.updateCamera(dt);

    if (this.phase === 'dead' && this.spectateTarget && !this.spectateTarget.alive) {
      this.cycleSpectate(1);
    }

    if (!this.roundOver && this.freezeT <= 0) {
      const aliveCT = this.countAlive('ct');
      const aliveT = this.countAlive('t');
      if (aliveCT === 0) this.endRound('t', 'All defenders eliminated');
      else if (aliveT === 0) this.endRound('ct', 'All attackers eliminated');
    }
  }

  private countAlive(team: TeamId): number {
    let n = this.team === team && this.playerAlive ? 1 : 0;
    for (const b of this.bots) if (b.alive && b.team === team) n++;
    return n;
  }

  private updatePlayer(dt: number): void {
    const k = this.keys;
    if (this.phase !== 'playing' || this.freezeT > 0) {
      this.sprint = false;
      return;
    }

    let fwd = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) + this.stickY;
    let side = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + this.stickX;
    const len = Math.hypot(fwd, side);
    if (len > 1) {
      fwd /= len;
      side /= len;
    }

    this.sprint = (k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(this.stickX, this.stickY) > 0.9) && !this.crouch;
    let speed = this.crouch ? 1.9 : this.sprint ? 5.2 : 3.4;
    if (this.reloadEnd > 0) speed *= 0.9;
    if (this.aiming) speed *= 0.55;

    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);

    const moveX = (fx * fwd + rx * side) * speed * dt;
    const moveZ = (fz * fwd + rz * side) * speed * dt;

    const res = moveCircle(this.map, this.pos.x, this.pos.z, moveX, moveZ, PLAYER_RADIUS);
    const moved = Math.hypot(res.x - this.pos.x, res.z - this.pos.z);
    this.pos.x = res.x;
    this.pos.z = res.z;

    // push out of bots so the player can not stand inside a character
    for (const b of this.bots) {
      if (!b.alive) continue;
      const ex = this.pos.x - b.pos.x;
      const ez = this.pos.z - b.pos.z;
      const d = Math.hypot(ex, ez);
      if (d < 0.62 && d > 0.001) {
        const push = (0.62 - d) * 0.5;
        const safe = moveCircle(this.map, this.pos.x, this.pos.z, (ex / d) * push, (ez / d) * push, PLAYER_RADIUS);
        this.pos.x = safe.x;
        this.pos.z = safe.z;
      }
    }

    // footsteps
    if (this.onGround && moved > 0.0005) {
      this.stepDist += moved;
      const stepLen = this.sprint ? 1.55 : this.crouch ? 2.4 : 1.95;
      if (this.stepDist > stepLen) {
        this.stepDist = 0;
        this.sfx.footstep(this.sprint);
      }
    }

    // vertical movement
    if (!this.onGround || this.vel.y !== 0) {
      this.vel.y -= 15 * dt;
      let y = this.pos.y + this.vel.y * dt;
      if (y <= 0) {
        y = 0;
        if (!this.onGround && this.vel.y < -2) {
          this.landDip = 1;
          this.sfx.land();
        }
        this.vel.y = 0;
        this.onGround = true;
      } else if (this.map.ceilingHeight > 0 && y + 1.75 > this.map.ceilingHeight) {
        y = Math.max(0, this.map.ceilingHeight - 1.75);
        this.vel.y = Math.min(0, this.vel.y);
        this.onGround = false;
      } else {
        this.onGround = false;
      }
      this.pos.y = y;
    }

    if (this.pos.y > 0) this.onGround = false;

    const moving = len > 0.05;
    const spec = WEAPONS[this.weapon];
    this.aiming = this.adsHeld && this.freezeT <= 0 && this.switchT <= 0;
    this.scoped = this.aiming && spec.scoped && this.phase === 'playing';
    if (moving && this.onGround) this.bobPhase += dt * (this.sprint ? 13 : this.crouch ? 6 : 9);

    if (this.trigger && this.freezeT <= 0 && this.phase === 'playing' && this.switchT <= 0) {
      if (spec.auto) this.tryFire(moving);
      else if (!this.triggerLatch) {
        this.triggerLatch = true;
        this.tryFire(moving);
      }
    }
  }

  private tryFire(moving: boolean): void {
    if (this.time < this.nextFire || !this.playerAlive || this.switchT > 0) return;
    const spec = WEAPONS[this.weapon];

    if (spec.melee) {
      // knife: a windup, then a short range strike
      this.nextFire = this.time + 60 / spec.rpm;
      this.knifeTimer = 0.12;
      this.knifeSwing = 1;
      this.gunKick = 1;
      this.sfx.shot('knife');
      this.alertBots(this.pos.x, this.pos.z, this.team);
      this.emitHud();
      return;
    }

    if (this.reloadEnd > 0) return;
    if (this.ammo[this.weapon] <= 0) {
      this.nextFire = this.time + 0.35;
      this.sfx.dry();
      this.startReload();
      return;
    }
    this.ammo[this.weapon] -= 1;
    this.nextFire = this.time + 60 / spec.rpm + spec.boltTime;
    this.gunKick = 1;
    this.muzzleT = 0.06;
    this.sfx.shot(spec.sound);
    if (spec.boltTime > 0.3) window.setTimeout(() => this.sfx.bolt(), 220);

    const spreadBase = this.aiming ? spec.adsSpread : spec.spread;
    const moveMul = moving ? (this.sprint ? 2.4 : 1.6) : 1;
    const airMul = this.onGround ? 1 : 1.8;
    const spread = spreadBase * moveMul * airMul * (this.crouch ? 0.7 : 1);

    this.castShot3D(spread, spec.damage, spec.headMul, spec.range, spec.falloff);
    this.pitchKick = Math.min(spec.scoped ? 0.15 : 0.09, this.pitchKick + spec.recoil * (this.crouch ? 0.8 : 1));
    this.alertBots(this.pos.x, this.pos.z, this.team);

    if (this.ammo[this.weapon] === 0 && this.reserve[this.weapon] > 0) this.startReload();
    this.emitHud();
  }

  private meleeStrike(): void {
    this.castShot3D(0, WEAPONS.knife.damage, WEAPONS.knife.headMul, WEAPONS.knife.range, 0, true);
  }

  /** Height aware hitscan: walls and crates block, bots have real hitboxes. */
  private castShot3D(spread: number, damage: number, headMul: number, range: number, falloff: number, melee = false): void {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    if (spread > 0) {
      dir.x += (Math.random() - 0.5) * spread * 2;
      dir.y += (Math.random() - 0.5) * spread * 2;
      dir.z += (Math.random() - 0.5) * spread * 2;
      dir.normalize();
    }

    const origin = this.camera.position;
    const wall = rayShoot(this.map, origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, range);
    let bestDist = wall ? wall.dist : range;
    let bestBot: Bot | null = null;
    let bestHead = false;
    let bestPoint = { x: 0, y: 0, z: 0 };

    const a = dir.x * dir.x + dir.z * dir.z;
    if (a > 0.00001) {
      for (const b of this.bots) {
        if (!b.alive || b.team === this.team) continue;
        const cx = b.pos.x - origin.x;
        const cz = b.pos.z - origin.z;
        const half = 0.36;
        const bq = 2 * (cx * dir.x + cz * dir.z);
        const c = cx * cx + cz * cz - half * half;
        let t: number;
        if (c <= 0) {
          t = 0.05;
        } else {
          const disc = bq * bq - 4 * a * c;
          if (disc < 0) continue;
          // near intersection of the ray and the body cylinder
          t = (bq - Math.sqrt(disc)) / (2 * a);
          if (t < 0.05 || t > bestDist) continue;
        }
        const y = origin.y + dir.y * t;
        if (y < 0.12 || y > 1.85) continue;
        bestBot = b;
        bestDist = t;
        bestHead = y > 1.45;
        bestPoint = { x: origin.x + dir.x * t, y, z: origin.z + dir.z * t };
      }
    }

    if (bestBot) {
      let dmg = damage * (bestHead ? headMul : 1);
      dmg *= 1 - falloff * Math.min(1, bestDist / range);
      const died = bestBot.hit(dmg, this.pos.x, this.pos.z);
      this.hitT = 0.14;
      this.spawnSparks(bestPoint.x, Math.max(0.3, bestPoint.y), bestPoint.z);
      if (died) {
        this.playerKills += 1;
        this.addFeed(`You -> ${bestBot.name}`, this.team);
        this.sfx.death();
      }
      if (bestHead) this.sfx.headshot();
      else this.sfx.hit();
      if (died) this.hitT = 0.3;
    } else if (wall) {
      this.impact(wall);
    } else if (melee) {
      // air swing, no impact
    }
  }

  private impact(hit: { x: number; y: number; z: number; material: 'concrete' | 'metal' | 'wood' | 'ground' }): void {
    this.spawnSparks(hit.x, Math.max(0.05, hit.y), hit.z);
    const dx = hit.x - this.pos.x;
    const dz = hit.z - this.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const pan = Math.max(-1, Math.min(1, (dx * rx + dz * rz) / d));
    const vol = Math.max(0.15, 1 - d / 45);
    this.sfx.impact(hit.material, vol, pan);
  }

  private spawnSparks(x: number, y: number, z: number): void {
    if (this.sparks.length > 24) return;
    const m = new THREE.Mesh(this.sparkGeo, this.sparkMat);
    m.position.set(x, y, z);
    m.lookAt(this.camera.position);
    this.world.add(m);
    this.sparks.push({
      mesh: m,
      vel: new THREE.Vector3((Math.random() - 0.5) * 2.6, Math.random() * 2.2, (Math.random() - 0.5) * 2.6),
      life: 0.3,
    });
  }

  private updateSparks(dt: number): void {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        s.mesh.removeFromParent();
        this.sparks.splice(i, 1);
        continue;
      }
      s.vel.y -= 9 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      const k = Math.max(0.2, s.life / 0.3);
      s.mesh.scale.setScalar(k);
    }
  }

  private updateBots(dt: number): void {
    if (this.freezeT > 0) return;
    const ctx: BotContext = {
      map: this.map,
      nav: this.nav,
      time: this.time,
      frame: this.frame,
      goal: this.map.goals[this.team === 'ct' ? 't' : 'ct'],
      playerPos: this.pos,
      playerAlive: this.playerAlive && this.phase !== 'dead',
      playerTeam: this.team,
      playerCrouching: this.crouch,
      playerMoving: this.keys.size > 0 || Math.abs(this.stickX) + Math.abs(this.stickY) > 0.1,
      playerEyeY: this.camera.position.y,
      bots: this.bots,
      alerts: this.alerts,
      damagePlayer: (amount, from) => this.damagePlayer(amount, from),
      playShot: (kind: SoundKind, x: number, z: number, volume: number, team: TeamId) =>
        this.playBotShot(kind, x, z, volume, team),
      onBotDeath: (victim, killer, killerTeam) => {
        const killerBot = this.bots.find((b) => b.name === killer);
        if (killerBot) killerBot.kills += 1;
        this.addFeed(`${killer} -> ${victim.name}`, killerTeam);
        this.emitHud();
      },
    };

    ctx.goal = this.map.goals[this.team === 'ct' ? 'ct' : 't'];
    for (const b of this.bots) {
      const dx = b.pos.x - this.pos.x;
      const dz = b.pos.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      b.character.setDetailed(dist < 34);
      if (dist > 58 && (this.frame & 3) !== 0 && b.alive) continue;
      ctx.goal = this.map.goals[b.team];
      b.update(dt, ctx);
    }
  }

  private playBotShot(kind: SoundKind, x: number, z: number, volume: number, team: TeamId): void {
    const d = Math.hypot(x - this.pos.x, z - this.pos.z);
    const dx = x - this.pos.x;
    const dz = z - this.pos.z;
    const dd = d || 1;
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const pan = Math.max(-1, Math.min(1, (dx * rx + dz * rz) / dd));
    if (d < 55) this.sfx.shot(kind, volume * 0.9, pan);
    this.alertBots(x, z, team);
  }

  /** Bots of the other team investigate nearby gunfire. */
  private alertBots(x: number, z: number, team: TeamId): void {
    this.alerts.push({ x, z, time: this.time, team });
    if (this.alerts.length > 16) this.alerts.shift();
    for (const b of this.bots) {
      if (!b.alive || b.team === team) continue;
      b.hear(x, z, this.time);
    }
  }

  private damagePlayer(amount: number, from: string): void {
    if (!this.playerAlive || this.phase !== 'playing') return;
    this.dmgT = Math.min(1, this.dmgT + 0.6);
    let dmg = amount;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, dmg * 0.5);
      this.armor -= absorbed;
      dmg -= absorbed;
    }
    this.health -= dmg;
    if (this.health <= 0) {
      this.health = 0;
      this.playerAlive = false;
      this.playerDeaths += 1;
      this.phase = 'dead';
      this.trigger = false;
      this.crouch = false;
      this.addFeed(`${from} -> You`, this.team === 'ct' ? 't' : 'ct');
      this.sfx.death();
      this.scoped = false;
      this.enterSpectator();
      this.emitHud();
    }
  }

  // --------------------------------------------------------------- spectator

  private livingBots(): Bot[] {
    return this.bots.filter((b) => b.alive);
  }

  private enterSpectator(): void {
    const alive = this.livingBots();
    if (alive.length === 0) {
      this.spectateTarget = null;
      return;
    }
    const mate = alive.find((b) => b.team === this.team);
    this.spectateTarget = mate ?? alive[0];
    this.spectateMode = 'first';
  }

  cycleSpectate(dir: number): void {
    const alive = this.livingBots();
    if (alive.length === 0) return;
    const current = this.spectateTarget ? alive.indexOf(this.spectateTarget) : -1;
    const next = current < 0 ? 0 : (current + dir + alive.length) % alive.length;
    this.spectateTarget = alive[next];
    this.emitHud();
  }

  toggleSpectateMode(): void {
    this.spectateMode = this.spectateMode === 'first' ? 'third' : 'first';
    this.emitHud();
  }

  private updateCamera(dt: number): void {
    const camera = this.spectateTarget;
    if (this.phase === 'dead' && camera && camera.alive) {
      if (this.spectateMode === 'third') {
        const back = 3.0;
        const px = camera.pos.x + Math.sin(camera.yaw) * back;
        const pz = camera.pos.z + Math.cos(camera.yaw) * back;
        const k = Math.min(1, dt * 9);
        this.camera.position.lerp(new THREE.Vector3(px, 1.95, pz), k);
        this.camera.lookAt(camera.pos.x, 1.25, camera.pos.z);
        const fov = this.settings.fov;
        if (Math.abs(this.camera.fov - fov) > 0.2) {
          this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 10);
          this.camera.updateProjectionMatrix();
        }
        return;
      }
      const eye = 1.5 + camera.pos.y;
      this.camera.position.lerp(new THREE.Vector3(camera.pos.x, eye, camera.pos.z), Math.min(1, dt * 11));
      this.yaw += shortestAngle(camera.yaw - this.yaw) * Math.min(1, dt * 9);
      this.pitch += (0 - this.pitch) * Math.min(1, dt * 8);
    } else if (this.phase === 'dead') {
      const eye = 0.45 + this.pos.y;
      this.camera.position.set(this.pos.x, eye, this.pos.z);
      this.pitch += (-0.3 - this.pitch) * Math.min(1, dt * 2);
    } else {
      const eye = (this.crouch ? PLAYER_EYE_CROUCH : PLAYER_EYE) + this.pos.y - this.landDip * 0.1;
      const bob = this.onGround ? Math.sin(this.bobPhase) * 0.012 : 0;
      this.camera.position.set(this.pos.x, eye + bob, this.pos.z);
    }
    this.camera.rotation.set(this.pitch + this.pitchKick, this.yaw, 0);

    const scopedFov = WEAPONS[this.weapon].scopeFov;
    const fovTarget = this.scoped && scopedFov ? scopedFov : this.aiming ? this.settings.fov * 0.7 : this.settings.fov;
    if (Math.abs(this.camera.fov - fovTarget) > 0.2) {
      this.camera.fov += (fovTarget - this.camera.fov) * Math.min(1, dt * 14);
      this.camera.updateProjectionMatrix();
    }
  }

  private updateViewmodel(dt: number): void {
    const spec = WEAPONS[this.weapon];
    const moving = this.keys.has('KeyW') || this.keys.has('KeyS') || Math.abs(this.stickY) > 0.1;
    const bob = Math.sin(this.bobPhase) * 0.012 * (this.onGround ? 1 : 0.2);
    const sway = Math.cos(this.bobPhase * 0.5) * 0.01 * (moving ? 1 : 0);

    const target = this.aiming ? spec.ads : spec.view;
    let baseX = target[0];
    let baseY = target[1];
    let baseZ = target[2];
    if (this.weapon === 'ak47' && !this.aiming) {
      // Portrait screens: pull the rifle toward the centre so it stays in frame.
      const narrow = Math.max(0, Math.min(1, (0.9 - this.camera.aspect) / 0.5));
      baseX -= narrow * 0.17;
      baseY += narrow * 0.03;
      baseZ += narrow * 0.08;
    }
    const targetX = baseX + (this.aiming ? 0 : sway * 0.4);
    const targetY = baseY + bob;
    const targetZ = baseZ + this.gunKick * 0.04;

    const k = Math.min(1, dt * 12);
    this.viewmodel.position.x += (targetX - this.viewmodel.position.x) * k;
    this.viewmodel.position.y += (targetY + sway - this.viewmodel.position.y) * k;
    this.viewmodel.position.z += (targetZ - this.viewmodel.position.z) * k;

    const isAk = this.weapon === 'ak47';
    const reloading = this.reloadEnd > 0;
    // The AK uses the dedicated reload timeline. Other weapons keep the old dip.
    const reloadT = !isAk && reloading ? (this.time - this.reloadStart) / Math.max(0.1, this.reloadEnd - this.reloadStart) : 0;
    const dip = reloading && !isAk ? Math.sin(Math.min(1, reloadT) * Math.PI) : 0;

    const swing = this.knifeSwing;
    const cant = this.aiming && isAk ? 0 : spec.melee ? -0.22 : spec.hold === 'pistol' ? -0.015 : -0.03;
    const baseYaw = this.aiming ? 0 : spec.melee ? 0.1 : spec.hold === 'pistol' ? 0.18 : 0.3;
    this.viewmodel.rotation.x = this.gunKick * 0.12 + dip * 0.7 - swing * 0.45;
    this.viewmodel.rotation.z = cant + this.gunKick * 0.03 + dip * 0.45 + swing * 0.7;
    this.viewmodel.rotation.y = dip * 0.25 + swing * 0.3 + baseYaw;
    this.viewmodel.position.y -= dip * 0.16 - swing * 0.06;

    if (isAk) {
      // If the reload ended without the controller finishing (for example a pause),
      // clear the animation so the gun never stays in a reload pose.
      if (this.akReload.active && !reloading) this.akReload.cancel();
      // The reload pose moves the gun holder, not the viewmodel, so the base
      // hip / ADS position smoothing stays unchanged.
      const pose = this.akReload.pose;
      this.gunHolder.position.set(pose.weaponX, pose.weaponY, pose.weaponZ);
      this.gunHolder.rotation.set(pose.weaponRotX, pose.weaponRotY, pose.weaponRotZ);
    }

    if (this.viewGun) {
      if (spec.melee) {
        this.viewGun.mag.visible = false;
        this.viewGun.bolt.position.z = 0;
      } else if (isAk) {
        if (this.akRig) applyAkReloadPose(this.akRig, this.akReload.pose, this.gunKick * 0.05);
      } else {
        // the magazine slides out then back; it never vanishes instantly
        const out = dip > 0.12 ? Math.min(1, (dip - 0.1) * 1.6) : 0;
        this.viewGun.mag.position.y = -out * 0.14;
        this.viewGun.mag.visible = !(reloading && reloadT > 0.06 && reloadT < 0.5) ? true : out < 0.8;
        this.viewGun.bolt.position.z = this.knifeSwing > 0 ? 0 : this.gunKick * 0.05;
      }
    }

    const flashing = this.muzzleT > 0;
    this.muzzleLight.intensity = flashing ? 9 : 0;
    this.muzzleMat.opacity = flashing ? 0.95 : 0;
    this.muzzleGlow.rotation.z += dt * 12;
    this.muzzleGlow.scale.setScalar(flashing ? 1 + Math.random() * 0.4 : 1);
  }

  // ------------------------------------------------------------------ render

  private drawHud(): void {
    const ctx = this.hudCtx;
    const dpr = this.hudCanvas.width / Math.max(1, parseFloat(this.hudCanvas.style.width || '1'));
    const cssW = this.hudCanvas.width / dpr;
    const cssH = this.hudCanvas.height / dpr;

    ctx.clearRect(0, 0, cssW, cssH);
    if (this.phase !== 'playing' && this.phase !== 'dead') return;

    const spec = WEAPONS[this.weapon];
    const gap = 4 + (this.aiming ? spec.adsSpread : spec.spread) * 950 + this.gunKick * 5;
    const cx = cssW / 2;
    const cy = cssH / 2;

    ctx.save();
    ctx.strokeStyle = 'rgba(150,255,170,0.9)';
    ctx.lineWidth = 1.4;
    ctx.fillStyle = 'rgba(190,255,200,0.95)';

    if (this.scoped) {
      const r = Math.min(cssW, cssH) * 0.44;
      ctx.fillStyle = 'rgba(0,0,0,0.985)';
      ctx.beginPath();
      ctx.rect(0, 0, cssW, cssH);
      ctx.arc(cx, cy, r, 0, Math.PI * 2, true);
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,10,10,1)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(15,18,15,0.95)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - r, cy);
      ctx.lineTo(cx + r, cy);
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx, cy + r);
      ctx.stroke();
      ctx.fillStyle = 'rgba(20,22,20,0.9)';
      ctx.fillRect(cx - 1, cy - 1, 2, 2);
    }

    const style = this.scoped ? 'none' : this.settings.crosshair;
    if (style === 'classic') {
      ctx.beginPath();
      ctx.moveTo(cx - gap, cy);
      ctx.lineTo(cx - gap * 0.35, cy);
      ctx.moveTo(cx + gap * 0.35, cy);
      ctx.lineTo(cx + gap, cy);
      ctx.moveTo(cx, cy - gap);
      ctx.lineTo(cx, cy - gap * 0.35);
      ctx.moveTo(cx, cy + gap * 0.35);
      ctx.lineTo(cx, cy + gap);
      ctx.stroke();
      ctx.fillRect(cx - 0.8, cy - 0.8, 1.6, 1.6);
    } else if (style === 'cross') {
      ctx.beginPath();
      ctx.moveTo(cx - gap * 1.6, cy);
      ctx.lineTo(cx + gap * 1.6, cy);
      ctx.moveTo(cx, cy - gap * 1.6);
      ctx.lineTo(cx, cy + gap * 1.6);
      ctx.stroke();
    } else if (style === 'dot') {
      ctx.beginPath();
      ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.hitT > 0) {
      ctx.strokeStyle = `rgba(255,90,70,${Math.min(1, this.hitT * 7)})`;
      ctx.lineWidth = 2;
      const h = gap + 4;
      ctx.beginPath();
      ctx.moveTo(cx - h, cy - h);
      ctx.lineTo(cx - h * 0.5, cy - h * 0.5);
      ctx.moveTo(cx + h, cy - h);
      ctx.lineTo(cx + h * 0.5, cy - h * 0.5);
      ctx.moveTo(cx - h, cy + h);
      ctx.lineTo(cx - h * 0.5, cy + h * 0.5);
      ctx.moveTo(cx + h, cy + h);
      ctx.lineTo(cx + h * 0.5, cy + h * 0.5);
      ctx.stroke();
    }

    if (this.dmgT > 0.01) {
      const g = ctx.createRadialGradient(cx, cssH / 2, cssH * 0.15, cx, cssH / 2, cssH * 0.8);
      g.addColorStop(0, 'rgba(160,0,0,0)');
      g.addColorStop(1, `rgba(200,10,10,${Math.min(0.55, this.dmgT * 0.55)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cssW, cssH);
    }
    ctx.restore();
  }

  // --------------------------------------------------------------------- hud

  private setNotice(text: string, sub: string): void {
    this.notice = text;
    this.noticeSub = sub;
    this.noticeT = 3;
  }

  private addFeed(text: string, team: TeamId): void {
    this.feed.unshift({ id: this.feedId++, text, team, t: this.time });
    if (this.feed.length > 6) this.feed.pop();
  }

  private emitHud(): void {
    const spec = WEAPONS[this.weapon];
    const scores: PlayerScore[] = [
      {
        name: 'You',
        team: this.team,
        kills: this.playerKills,
        deaths: this.playerDeaths,
        alive: this.playerAlive,
        isPlayer: true,
      },
      ...this.bots.map((b) => ({
        name: b.name,
        team: b.team,
        kills: b.kills,
        deaths: b.deaths,
        alive: b.alive,
        isPlayer: false,
      })),
    ];
    scores.sort((a, b) => {
      if (a.team !== b.team) return a.team === 'ct' ? -1 : 1;
      return b.kills - a.kills || a.deaths - b.deaths;
    });
    this.onHud({
      phase: this.phase,
      team: this.team,
      mapName: this.map.name,
      health: Math.round(this.health),
      armor: Math.round(this.armor),
      weapon: spec.name,
      weaponId: this.weapon,
      ammo: this.ammo[this.weapon],
      reserve: this.reserve[this.weapon],
      reloading: this.time < this.reloadEnd,
      aiming: this.aiming,
      round: this.round,
      scoreCT: this.scoreCT,
      scoreT: this.scoreT,
      aliveCT: this.countAlive('ct'),
      aliveT: this.countAlive('t'),
      roundTime: Math.max(0, Math.ceil(this.roundTime)),
      notice: this.noticeT > 0 ? this.notice : '',
      noticeSub: this.noticeT > 0 ? this.noticeSub : '',
      feed: this.feed.filter((f) => this.time - f.t < 6).map((f) => ({ id: f.id, text: f.text, team: f.team })),
      scores,
      showScores: this.showScores,
      touch: this.touchMode,
      winner: this.winner,
      fps: Math.round(this.fps),
      totalBots: this.bots.length,
      roundLimit: this.cfg.rounds,
      spectating: this.phase === 'dead' && this.spectateTarget ? this.spectateTarget.name : '',
      spectateMode: this.spectateMode,
      scoped: this.scoped,
    });
  }
}

function shortestAngle(a: number): number {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// keep tree shaking honest about helpers used only in dev checks
void losClear;
void circleBlocked;
void los3D;
