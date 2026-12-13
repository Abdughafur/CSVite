import { TILE_HEIGHT, type MapDef, type Vec2 } from './maps';
import type { ImpactMaterial } from './weapons';

export const PLAYER_RADIUS = 0.3;
export const PLAYER_EYE = 1.62;
export const PLAYER_EYE_CROUCH = 1.12;
export const STEP_HEIGHT = 0.35;

export function solidTile(map: MapDef, ix: number, iz: number): boolean {
  if (ix < 0 || iz < 0 || ix >= map.w || iz >= map.h) return true;
  return map.tiles[iz * map.w + ix] !== 0;
}

export function solidAt(map: MapDef, x: number, z: number): boolean {
  return solidTile(map, Math.floor(x), Math.floor(z));
}

/** True when a circle of radius r at (x,z) overlaps a solid tile. */
export function circleBlocked(map: MapDef, x: number, z: number, r: number): boolean {
  if (solidAt(map, x - r, z - r)) return true;
  if (solidAt(map, x + r, z - r)) return true;
  if (solidAt(map, x - r, z + r)) return true;
  if (solidAt(map, x + r, z + r)) return true;
  if (solidAt(map, x - r, z)) return true;
  if (solidAt(map, x + r, z)) return true;
  if (solidAt(map, x, z - r)) return true;
  if (solidAt(map, x, z + r)) return true;
  return false;
}

export interface MoveResult {
  x: number;
  z: number;
  bumped: boolean;
}

/**
 * Move a circle with sliding collision. Movement is split into small steps so
 * fast bots and the player can not tunnel through a wall.
 */
export function moveCircle(map: MapDef, x: number, z: number, dx: number, dz: number, r: number): MoveResult {
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(dist / 0.12));
  const sx = dx / steps;
  const sz = dz / steps;
  let cx = x;
  let cz = z;
  let bumped = false;

  for (let i = 0; i < steps; i++) {
    const nx = cx + sx;
    if (!circleBlocked(map, nx, cz, r)) cx = nx;
    else bumped = true;

    const nz = cz + sz;
    if (!circleBlocked(map, cx, nz, r)) cz = nz;
    else bumped = true;
  }
  return { x: cx, z: cz, bumped };
}

/** Nearest free standing spot, used when something starts inside geometry. */
export function resolveInside(map: MapDef, x: number, z: number, r: number): Vec2 {
  if (!circleBlocked(map, x, z, r)) return { x, z };
  for (let rad = 0.5; rad <= 8; rad += 0.5) {
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      const nx = x + Math.cos(ang) * rad;
      const nz = z + Math.sin(ang) * rad;
      if (!circleBlocked(map, nx, nz, r)) return { x: nx, z: nz };
    }
  }
  return { x: map.w / 2, z: map.h / 2 };
}

/** Clamp a vertical position against the floor and the ceiling. */
export function clampVertical(map: MapDef, y: number, height: number): { y: number; grounded: boolean } {
  if (y <= 0) return { y: 0, grounded: true };
  if (map.ceilingHeight > 0 && y + height > map.ceilingHeight) {
    return { y: Math.max(0, map.ceilingHeight - height), grounded: false };
  }
  return { y, grounded: false };
}

/**
 * Flood fill from a spawn tile. Returns walkable tile centers with enough
 * clearance for a body. This gives valid spawn spots for 1..99 bots.
 */
export function spawnArea(map: MapDef, cx: number, cz: number, count: number, radius = 9): Vec2[] {
  const out: Vec2[] = [];
  const startX = Math.floor(cx);
  const startZ = Math.floor(cz);
  const seen = new Uint8Array(map.w * map.h);
  const queue: number[] = [];
  if (startX < 0 || startZ < 0 || startX >= map.w || startZ >= map.h) return out;
  const startIdx = startZ * map.w + startX;
  seen[startIdx] = 1;
  queue.push(startIdx);
  let guard = 0;
  const maxR = radius * radius;

  while (queue.length && out.length < count && guard++ < map.w * map.h * 2) {
    const idx = queue.shift()!;
    const tx = idx % map.w;
    const tz = (idx / map.w) | 0;
    const wx = tx + 0.5;
    const wz = tz + 0.5;
    if (!circleBlocked(map, wx, wz, 0.36)) out.push({ x: wx, z: wz });

    for (const [dx, dz] of [
      [1, 0], [-1, 0], [0, 1], [0, -1],
    ]) {
      const nx = tx + dx;
      const nz = tz + dz;
      if (nx < 0 || nz < 0 || nx >= map.w || nz >= map.h) continue;
      const ni = nz * map.w + nx;
      if (seen[ni]) continue;
      seen[ni] = 1;
      if (solidTile(map, nx, nz)) continue;
      const ddx = nx - startX;
      const ddz = nz - startZ;
      if (ddx * ddx + ddz * ddz > maxR) continue;
      queue.push(ni);
    }
  }

  if (out.length < count && radius < 99) {
    // not enough free tiles near the spawn point, widen the search
    const wide = spawnArea(map, cx, cz, count, 99);
    for (const p of wide) {
      if (out.length >= count) break;
      if (!out.some((o) => o.x === p.x && o.z === p.z)) out.push(p);
    }
  }
  return out;
}

export interface RayHit {
  dist: number;
  x: number;
  y: number;
  z: number;
  material: ImpactMaterial;
}

function materialOfTile(tile: number): ImpactMaterial {
  if (tile === 2) return 'wood';
  if (tile === 4 || tile === 5) return 'metal';
  return 'concrete';
}

/**
 * Height aware bullet ray. A crate only stops a bullet when the ray is below
 * the crate top, so shooting over low cover works. Floors and ceilings count.
 */
export function rayShoot(
  map: MapDef,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
): RayHit | null {
  const len = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const uz = dz / len;

  let mapX = Math.floor(ox);
  let mapZ = Math.floor(oz);
  const deltaX = ux === 0 ? Infinity : Math.abs(1 / ux);
  const deltaZ = uz === 0 ? Infinity : Math.abs(1 / uz);
  const stepX = ux < 0 ? -1 : 1;
  const stepZ = uz < 0 ? -1 : 1;
  let sideX = ux === 0 ? Infinity : ux < 0 ? (ox - mapX) * deltaX : (mapX + 1 - ox) * deltaX;
  let sideZ = uz === 0 ? Infinity : uz < 0 ? (oz - mapZ) * deltaZ : (mapZ + 1 - oz) * deltaZ;
  let dist = 0;

  for (let i = 0; i < 800; i++) {
    let next = Math.min(sideX, sideZ);
    if (!Number.isFinite(next)) next = maxDist;

    if (uy !== 0) {
      const tGround = uy < 0 ? -oy / uy : Infinity;
      const tCeil = uy > 0 && map.ceilingHeight > 0 ? (map.ceilingHeight - oy) / uy : Infinity;
      const vertical = Math.min(tGround, tCeil);
      if (vertical >= dist && vertical <= next && vertical <= maxDist) {
        return {
          dist: vertical,
          x: ox + ux * vertical,
          y: Math.max(0, oy + uy * vertical),
          z: oz + uz * vertical,
          material: vertical === tGround ? 'ground' : 'concrete',
        };
      }
    }

    dist = next;
    if (dist > maxDist) return null;

    if (sideX < sideZ) {
      sideX += deltaX;
      mapX += stepX;
    } else {
      sideZ += deltaZ;
      mapZ += stepZ;
    }
    if (mapX < 0 || mapZ < 0 || mapX >= map.w || mapZ >= map.h) {
      return { dist, x: ox + ux * dist, y: oy + uy * dist, z: oz + uz * dist, material: 'concrete' };
    }
    const tile = map.tiles[mapZ * map.w + mapX];
    if (!tile) continue;
    const h = TILE_HEIGHT[tile] ?? 3;
    const yAt = oy + uy * dist;
    if (yAt <= h) {
      return {
        dist,
        x: ox + ux * dist,
        y: Math.max(0, yAt),
        z: oz + uz * dist,
        material: materialOfTile(tile),
      };
    }
  }
  return null;
}

/** True when a straight 3D line is not blocked by map geometry. */
export function los3D(
  map: MapDef,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.001) return true;
  const hit = rayShoot(map, ax, ay, az, dx, dy, dz, dist - 0.05);
  return !hit;
}

/** Distance to the first solid tile along a direction, 2D. */
export function rayWall2D(map: MapDef, x0: number, z0: number, dx: number, dz: number, maxDist: number): number {
  let mapX = Math.floor(x0);
  let mapZ = Math.floor(z0);
  const deltaX = dx === 0 ? 1e30 : Math.abs(1 / dx);
  const deltaZ = dz === 0 ? 1e30 : Math.abs(1 / dz);
  const stepX = dx < 0 ? -1 : 1;
  const stepZ = dz < 0 ? -1 : 1;
  let sideX = dx < 0 ? (x0 - mapX) * deltaX : (mapX + 1 - x0) * deltaX;
  let sideZ = dz < 0 ? (z0 - mapZ) * deltaZ : (mapZ + 1 - z0) * deltaZ;
  let dist = 0;
  for (let i = 0; i < 400; i++) {
    if (sideX < sideZ) {
      dist = sideX;
      sideX += deltaX;
      mapX += stepX;
    } else {
      dist = sideZ;
      sideZ += deltaZ;
      mapZ += stepZ;
    }
    if (dist > maxDist) return maxDist;
    if (mapX < 0 || mapZ < 0 || mapX >= map.w || mapZ >= map.h) return dist;
    if (map.tiles[mapZ * map.w + mapX] !== 0) return dist;
  }
  return maxDist;
}
