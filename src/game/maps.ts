// Map data: tile grids. Tile ids:
// 1 concrete / adobe wall, 2 wood crate, 3 rock, 4 metal wall, 5 machine, 6 pillar.
// 0 = floor.

export type MapId = 'desert' | 'factory';
export type Vec2 = { x: number; z: number };
export type PropKind = 'barrel' | 'pipe' | 'pallet' | 'sandbag' | 'lamp' | 'tank';

export interface MapProp {
  kind: PropKind;
  x: number;
  z: number;
  rot?: number;
  scale?: number;
}

export interface MapDef {
  id: MapId;
  name: string;
  kind: string;
  desc: string;
  w: number;
  h: number;
  tiles: Uint8Array;
  /** Tile coordinates for each team spawn. */
  spawns: { ct: Vec2[]; t: Vec2[] };
  /** Team objective points (bots move here). */
  goals: { ct: Vec2; t: Vec2 };
  /** Patrol points spread over the map. */
  navPoints: Vec2[];
  props: MapProp[];
  outdoor: boolean;
  ceilingHeight: number;
  skyColor: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  sunColor: number;
  ambient: number;
}

export const TILE_HEIGHT: Record<number, number> = {
  1: 3.2,
  2: 1.1,
  3: 3.4,
  4: 2.9,
  5: 1.6,
  6: 4.2,
};

function makeGrid(w: number, h: number) {
  const tiles = new Uint8Array(w * h);
  const set = (x: number, z: number, v: number) => {
    if (x >= 0 && x < w && z >= 0 && z < h) tiles[z * w + x] = v;
  };
  const rect = (x0: number, z0: number, x1: number, z1: number, v: number) => {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) set(x, z, v);
  };
  const border = (v: number) => {
    rect(0, 0, w - 1, 0, v);
    rect(0, h - 1, w - 1, h - 1, v);
    rect(0, 0, 0, h - 1, v);
    rect(w - 1, 0, w - 1, h - 1, v);
  };
  /** Hollow building with door gaps. */
  const building = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    tex: number,
    doors: Array<{ side: 'n' | 's' | 'e' | 'w'; at: number }>,
  ) => {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        if (x === x0 || x === x1 || z === z0 || z === z1) set(x, z, tex);
      }
    }
    for (const d of doors) {
      if (d.side === 'n') set(d.at, z0, 0);
      if (d.side === 's') set(d.at, z1, 0);
      if (d.side === 'w') set(x0, d.at, 0);
      if (d.side === 'e') set(x1, d.at, 0);
    }
  };
  return { tiles, set, rect, border, building };
}

function buildDesert(): MapDef {
  const W = 40;
  const H = 40;
  const g = makeGrid(W, H);
  g.border(3);

  // Four adobe compounds, each with two doorways.
  g.building(4, 5, 12, 13, 1, [{ side: 's', at: 8 }, { side: 'e', at: 9 }]);
  g.building(27, 5, 35, 13, 1, [{ side: 's', at: 31 }, { side: 'w', at: 9 }]);
  g.building(4, 26, 12, 34, 1, [{ side: 'n', at: 8 }, { side: 'e', at: 30 }]);
  g.building(27, 26, 35, 34, 1, [{ side: 'n', at: 31 }, { side: 'w', at: 30 }]);

  // Interior details inside compounds.
  g.set(6, 7, 2);
  g.set(7, 7, 2);
  g.set(32, 7, 2);
  g.set(33, 7, 2);
  g.set(6, 31, 2);
  g.set(7, 31, 2);
  g.set(32, 31, 2);
  g.set(33, 31, 2);

  // Central building with four doorways.
  g.building(17, 16, 23, 22, 1, [
    { side: 'n', at: 20 },
    { side: 's', at: 20 },
    { side: 'w', at: 19 },
    { side: 'e', at: 19 },
  ]);
  g.set(19, 18, 2);
  g.set(21, 20, 2);
  g.set(18, 20, 6);
  g.set(22, 18, 6);

  // Mid walls that split the long sight lines.
  g.rect(13, 14, 13, 17, 1);
  g.rect(26, 22, 26, 25, 1);
  g.rect(14, 25, 17, 25, 1);
  g.rect(22, 14, 25, 14, 1);

  // Cover in the open lanes.
  g.rect(15, 9, 16, 9, 4);
  g.rect(23, 30, 24, 30, 4);
  g.rect(7, 18, 7, 21, 4);
  g.rect(32, 18, 32, 21, 4);

  g.rect(18, 25, 20, 26, 2);
  g.set(14, 15, 2);
  g.set(15, 15, 2);
  g.set(24, 24, 2);
  g.set(25, 24, 2);
  g.rect(12, 3, 13, 3, 2);
  g.rect(26, 3, 27, 3, 2);
  g.rect(12, 36, 13, 36, 2);
  g.rect(26, 36, 27, 36, 2);
  g.rect(9, 22, 10, 22, 2);
  g.rect(29, 17, 30, 17, 2);

  g.set(5, 20, 3);
  g.set(34, 20, 3);
  g.set(18, 6, 3);
  g.set(21, 33, 3);

  // Clear the spawn zones and the paths out of them.
  g.rect(14, 2, 22, 4, 0);
  g.rect(14, 35, 22, 37, 0);
  g.rect(17, 5, 20, 7, 0);
  g.rect(17, 32, 20, 34, 0);

  const props: MapProp[] = [
    { kind: 'barrel', x: 9.5, z: 16.5 },
    { kind: 'barrel', x: 10.5, z: 16.4, rot: 1 },
    { kind: 'barrel', x: 30.4, z: 24.5 },
    { kind: 'barrel', x: 31.2, z: 23.8 },
    { kind: 'pallet', x: 19.5, z: 12.4, rot: 0.4 },
    { kind: 'pallet', x: 20.5, z: 28.6, rot: -0.3 },
    { kind: 'sandbag', x: 14.5, z: 21.5, rot: 0 },
    { kind: 'sandbag', x: 25.5, z: 18.5, rot: 1.57 },
    { kind: 'sandbag', x: 9.5, z: 25.4 },
    { kind: 'sandbag', x: 30.5, z: 14.6, rot: 0.2 },
    { kind: 'barrel', x: 3.6, z: 22.5 },
    { kind: 'barrel', x: 35.4, z: 17.4 },
    { kind: 'tank', x: 12.5, z: 20.5, scale: 0.9 },
    { kind: 'tank', x: 27.5, z: 19.5, scale: 0.9 },
  ];

  return {
    id: 'desert',
    name: 'Desert Zone',
    kind: 'Outdoor compound',
    desc: 'Sun baked adobe, long sight lines, four compounds.',
    w: W,
    h: H,
    tiles: g.tiles,
    spawns: {
      t: [
        { x: 16, z: 3 },
        { x: 18, z: 3 },
        { x: 20, z: 3 },
        { x: 17, z: 4 },
      ],
      ct: [
        { x: 16, z: 36 },
        { x: 18, z: 36 },
        { x: 20, z: 36 },
        { x: 17, z: 35 },
      ],
    },
    goals: { ct: { x: 20, z: 28 }, t: { x: 20, z: 13 } },
    navPoints: [
      { x: 8, z: 19 },
      { x: 31, z: 19 },
      { x: 20, z: 8 },
      { x: 20, z: 31 },
      { x: 15, z: 20 },
      { x: 25, z: 20 },
      { x: 8, z: 8 },
      { x: 31, z: 8 },
      { x: 8, z: 31 },
      { x: 31, z: 31 },
      { x: 20, z: 20 },
      { x: 14, z: 24 },
      { x: 26, z: 15 },
    ],
    props,
    outdoor: true,
    ceilingHeight: 0,
    skyColor: 0xbdd6ef,
    fogColor: 0xe3cf9f,
    fogNear: 30,
    fogFar: 74,
    sunColor: 0xfff0cd,
    ambient: 1.0,
  };
}

function buildFactory(): MapDef {
  const W = 36;
  const H = 36;
  const g = makeGrid(W, H);
  g.border(4);

  // West wall line: a solid middle block leaves doorways at z15 and z21.
  g.rect(10, 3, 10, 14, 4);
  g.rect(10, 16, 10, 20, 4);
  g.rect(10, 22, 10, 32, 4);

  // East wall line: doorways at z15 and z21 too.
  g.rect(25, 3, 25, 14, 4);
  g.rect(25, 16, 25, 20, 4);
  g.rect(25, 22, 25, 32, 4);

  // Central cross wall with a wide door.
  g.rect(11, 17, 23, 17, 4);
  g.set(16, 17, 0);
  g.set(17, 17, 0);
  g.set(18, 17, 0);

  // North and south machine rooms.
  g.building(13, 3, 22, 8, 4, [{ side: 's', at: 17 }, { side: 'w', at: 5 }]);
  g.building(13, 28, 22, 33, 4, [{ side: 'n', at: 18 }, { side: 'e', at: 30 }]);

  // Machines in the main hall.
  g.rect(14, 10, 16, 12, 5);
  g.rect(20, 10, 22, 12, 5);
  g.rect(15, 22, 17, 24, 5);
  g.rect(20, 22, 22, 24, 5);
  g.rect(11, 12, 12, 13, 5);
  g.rect(23, 21, 24, 22, 5);

  // Long conveyor line.
  g.rect(12, 20, 13, 20, 2);
  g.rect(14, 20, 15, 20, 2);
  g.rect(21, 14, 22, 14, 2);
  g.rect(23, 14, 24, 14, 2);

  // Crates for cover.
  g.rect(12, 5, 13, 5, 2);
  g.rect(28, 6, 28, 7, 2);
  g.rect(12, 29, 13, 29, 2);
  g.rect(27, 30, 28, 30, 2);
  g.rect(19, 5, 20, 5, 2);
  g.rect(19, 30, 20, 30, 2);
  g.rect(4, 12, 4, 13, 2);
  g.rect(31, 22, 31, 23, 2);
  g.rect(6, 25, 7, 25, 2);
  g.rect(28, 12, 29, 12, 2);

  // Pillars.
  g.set(13, 14, 6);
  g.set(22, 14, 6);
  g.set(13, 27, 6);
  g.set(22, 27, 6);

  // Clear the spawn rooms.
  g.rect(2, 15, 9, 21, 0);
  g.rect(26, 15, 33, 21, 0);

  const props: MapProp[] = [
    { kind: 'pipe', x: 8.5, z: 4.5, scale: 1 },
    { kind: 'pipe', x: 27.5, z: 4.5, scale: 1 },
    { kind: 'pipe', x: 8.5, z: 31.5, scale: 1 },
    { kind: 'pipe', x: 27.5, z: 31.5, scale: 1 },
    { kind: 'barrel', x: 14.4, z: 15.5 },
    { kind: 'barrel', x: 21.5, z: 15.4 },
    { kind: 'barrel', x: 14.5, z: 27.5 },
    { kind: 'barrel', x: 21.4, z: 27.6 },
    { kind: 'pallet', x: 18.5, z: 10.5, rot: 0.2 },
    { kind: 'pallet', x: 18.5, z: 25.5, rot: -0.2 },
    { kind: 'tank', x: 8.5, z: 8.5, scale: 1.1 },
    { kind: 'tank', x: 27.5, z: 27.5, scale: 1.1 },
    { kind: 'sandbag', x: 16.5, z: 19.4 },
    { kind: 'sandbag', x: 19.5, z: 19.4 },
  ];

  return {
    id: 'factory',
    name: 'Factory',
    kind: 'Indoor plant',
    desc: 'Tight metal corridors, machines for cover, close fights.',
    w: W,
    h: H,
    tiles: g.tiles,
    spawns: {
      t: [
        { x: 3, z: 16 },
        { x: 3, z: 18 },
        { x: 3, z: 20 },
        { x: 2, z: 18 },
      ],
      ct: [
        { x: 32, z: 16 },
        { x: 32, z: 18 },
        { x: 32, z: 20 },
        { x: 33, z: 18 },
      ],
    },
    goals: { ct: { x: 22, z: 18 }, t: { x: 14, z: 18 } },
    navPoints: [
      { x: 6, z: 18 },
      { x: 29, z: 18 },
      { x: 17, z: 12 },
      { x: 18, z: 24 },
      { x: 17, z: 16 },
      { x: 18, z: 20 },
      { x: 6, z: 8 },
      { x: 30, z: 8 },
      { x: 6, z: 29 },
      { x: 30, z: 29 },
      { x: 14, z: 14 },
      { x: 23, z: 20 },
      { x: 13, z: 18 },
      { x: 22, z: 18 },
    ],
    props,
    outdoor: false,
    ceilingHeight: 5.2,
    skyColor: 0x0b0e13,
    fogColor: 0x1b2028,
    fogNear: 18,
    fogFar: 56,
    sunColor: 0xbcd0ff,
    ambient: 0.95,
  };
}

export const MAPS: Record<MapId, MapDef> = {
  desert: buildDesert(),
  factory: buildFactory(),
};

export const MAP_ORDER: MapId[] = ['desert', 'factory'];

export function tileAt(map: MapDef, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  if (ix < 0 || iz < 0 || ix >= map.w || iz >= map.h) return 4;
  return map.tiles[iz * map.w + ix];
}

export function isSolid(map: MapDef, x: number, z: number): boolean {
  return tileAt(map, x, z) !== 0;
}

export function spawnWorld(map: MapDef, p: Vec2): Vec2 {
  return { x: p.x + 0.5, z: p.z + 0.5 };
}
