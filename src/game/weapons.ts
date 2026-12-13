export type WeaponId = 'ak47' | 'deagle' | 'm249' | 'awp' | 'knife';
export type SoundKind = 'ak' | 'deagle' | 'm249' | 'awp' | 'knife';
export type HoldClass = 'rifle' | 'pistol' | 'sniper' | 'heavy' | 'knife';
export type ImpactMaterial = 'concrete' | 'metal' | 'wood' | 'ground';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  short: string;
  damage: number;
  /** Head shot multiplier. */
  headMul: number;
  rpm: number;
  auto: boolean;
  mag: number;
  reserveMax: number;
  spread: number;
  adsSpread: number;
  recoil: number;
  reloadTime: number;
  range: number;
  sound: SoundKind;
  accent: string;
  icon: string;
  /** First person weapon position. */
  view: [number, number, number];
  /** Aim down sights weapon position. */
  ads: [number, number, number];
  falloff: number;
  hold: HoldClass;
  /** Knife: no ammo, a short swing. */
  melee: boolean;
  /** AWP: right mouse uses the scope. */
  scoped: boolean;
  scopeFov?: number;
  /** Extra delay after a shot (bolt action). */
  boltTime: number;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  ak47: {
    id: 'ak47',
    name: 'AK-47',
    short: 'AK',
    damage: 36,
    headMul: 3.4,
    rpm: 600,
    auto: true,
    mag: 30,
    reserveMax: 120,
    spread: 0.013,
    adsSpread: 0.004,
    recoil: 0.012,
    reloadTime: 2.4,
    range: 55,
    sound: 'ak',
    accent: '#d79a45',
    icon: 'M2 15l2-5 12 1 5 2-4 1 2 5-3-1-2-3-8 1z',
    view: [0.45, -0.34, -1.0],
    ads: [0, -0.075, -0.72],
    falloff: 0.72,
    hold: 'rifle',
    melee: false,
    scoped: false,
    boltTime: 0,
  },
  deagle: {
    id: 'deagle',
    name: 'Desert Eagle',
    short: 'DEAGLE',
    damage: 64,
    headMul: 3,
    rpm: 240,
    auto: false,
    mag: 7,
    reserveMax: 49,
    spread: 0.008,
    adsSpread: 0.002,
    recoil: 0.03,
    reloadTime: 2.1,
    range: 50,
    sound: 'deagle',
    accent: '#e6d08a',
    icon: 'M4 13h13l3 2v3h-4l-2-1-8 1-2-2z',
    view: [0.36, -0.26, -0.72],
    ads: [0, -0.055, -0.5],
    falloff: 0.62,
    hold: 'pistol',
    melee: false,
    scoped: false,
    boltTime: 0,
  },
  m249: {
    id: 'm249',
    name: 'M249 SAW',
    short: 'M249',
    damage: 28,
    headMul: 2.6,
    rpm: 800,
    auto: true,
    mag: 100,
    reserveMax: 200,
    spread: 0.021,
    adsSpread: 0.008,
    recoil: 0.008,
    reloadTime: 5,
    range: 60,
    sound: 'm249',
    accent: '#a8b58c',
    icon: 'M3 14h11l4 2 3-1v3l-3 1-4-1-11-1-1-2z',
    view: [0.46, -0.35, -1.02],
    ads: [0, -0.085, -0.78],
    falloff: 0.8,
    hold: 'heavy',
    melee: false,
    scoped: false,
    boltTime: 0,
  },
  awp: {
    id: 'awp',
    name: 'AWP',
    short: 'AWP',
    damage: 118,
    headMul: 2.6,
    rpm: 42,
    auto: false,
    mag: 5,
    reserveMax: 30,
    spread: 0.055,
    adsSpread: 0.0006,
    recoil: 0.05,
    reloadTime: 3.6,
    range: 95,
    sound: 'awp',
    accent: '#7fb0d8',
    icon: 'M2 14h16l3 2v2h-5l-2-1-12-1z',
    view: [0.44, -0.33, -1.1],
    ads: [0, -0.07, -0.82],
    falloff: 0.95,
    hold: 'sniper',
    melee: false,
    scoped: true,
    scopeFov: 28,
    boltTime: 1.25,
  },
  knife: {
    id: 'knife',
    name: 'Knife',
    short: 'KNIFE',
    damage: 58,
    headMul: 2.2,
    rpm: 120,
    auto: false,
    mag: 0,
    reserveMax: 0,
    spread: 0,
    adsSpread: 0,
    recoil: 0.02,
    reloadTime: 0,
    range: 1.9,
    sound: 'knife',
    accent: '#c9ccd2',
    icon: 'M4 20l6-6 8-9 2 2-9 8-6 6z',
    view: [0.34, -0.3, -0.55],
    ads: [0.34, -0.3, -0.55],
    falloff: 0,
    hold: 'knife',
    melee: true,
    scoped: false,
    boltTime: 0.35,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['ak47', 'deagle', 'm249', 'awp', 'knife'];

export type TeamId = 'ct' | 't';

export const TEAMS: Record<TeamId, { name: string; short: string; color: string; colorHex: number; model: string }> = {
  ct: { name: 'Counter-Terrorists', short: 'CT', color: '#5b9bd5', colorHex: 0x3f6fa8, model: 'Navy' },
  t: { name: 'Terrorists', short: 'T', color: '#e0a23c', colorHex: 0x9c6b32, model: 'Tan' },
};

export const BOT_NAMES = [
  'Viper', 'Rex', 'Ghost', 'Hawk', 'Raven', 'Sarge', 'Nova', 'Blade',
  'Fang', 'Cobra', 'Duke', 'Wolf', 'Storm', 'Ace', 'Bishop',
  'Judge', 'Kilo', 'Onyx', 'Ranger', 'Talon', 'Slick', 'Bear',
  'Chrome', 'Dagger', 'Echo', 'Frost', 'Grit', 'Havoc', 'Ion',
  'Jinx', 'Kane', 'Lynx', 'Mace', 'Nomad', 'Orion', 'Pike',
  'Quill', 'Riot', 'Slate', 'Tusk', 'Umbra', 'Vandal', 'Wraith',
  'Xen', 'Yank', 'Zeal', 'Bolt', 'Crank', 'Dune', 'Ember',
];
