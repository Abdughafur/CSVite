import type { MapDef, Vec2 } from './maps';
import { isSolid } from './maps';

interface CachedPath {
  pts: Vec2[];
  time: number;
}

export class NavGrid {
  readonly w: number;
  readonly h: number;
  readonly walk: Uint8Array;
  private cache = new Map<string, CachedPath>();
  private cacheTick = 0;

  constructor(map: MapDef) {
    this.w = map.w;
    this.h = map.h;
    this.walk = new Uint8Array(map.w * map.h);
    for (let z = 0; z < map.h; z++) {
      for (let x = 0; x < map.w; x++) {
        this.walk[z * map.w + x] = map.tiles[z * map.w + x] === 0 ? 1 : 0;
      }
    }
  }

  walkable(x: number, z: number): boolean {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    if (ix < 0 || iz < 0 || ix >= this.w || iz >= this.h) return false;
    return this.walk[iz * this.w + ix] === 1;
  }

  /** Grid ray: true when the straight segment is clear of walls. */
  lineClear(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax;
    const dz = bz - az;
    const dist = Math.hypot(dx, dz);
    const steps = Math.ceil(dist / 0.25);
    if (steps === 0) return true;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (!this.walkable(ax + dx * t, az + dz * t)) return false;
    }
    return true;
  }

  /**
   * Cached A*. Many bots head to the same goals, so the tile-to-tile paths are
   * shared. Entries expire after 6 seconds.
   */
  findPathCached(sx: number, sz: number, tx: number, tz: number, time: number): Vec2[] {
    const key = `${Math.floor(sx)},${Math.floor(sz)}>${Math.floor(tx)},${Math.floor(tz)}`;
    const hit = this.cache.get(key);
    if (hit && time - hit.time < 6) return hit.pts;

    const pts = this.findPath(sx, sz, tx, tz);
    if (this.cache.size > 600) {
      this.cacheTick++;
      if (this.cacheTick % 3 === 0) this.cache.clear();
    }
    this.cache.set(key, { pts, time });
    return pts;
  }

  /** A* on the tile grid, returns smoothed waypoints (tile centers). */
  findPath(sx: number, sz: number, tx: number, tz: number): Vec2[] {
    const startX = Math.floor(sx);
    const startZ = Math.floor(sz);
    let goalX = Math.floor(tx);
    let goalZ = Math.floor(tz);
    if (!this.walkable(tx, tz)) {
      const alt = this.nearestWalkable(goalX, goalZ);
      if (!alt) return [];
      goalX = alt.x;
      goalZ = alt.z;
    }
    if (!this.walkable(sx, sz)) return [];
    if (startX === goalX && startZ === goalZ) return [{ x: tx, z: tz }];

    const w = this.w;
    const total = w * this.h;
    const open: number[] = [];
    const inOpen = new Uint8Array(total);
    const closed = new Uint8Array(total);
    const gScore = new Float32Array(total);
    const fScore = new Float32Array(total);
    const came = new Int32Array(total).fill(-1);
    gScore.fill(Infinity);
    fScore.fill(Infinity);

    const startIdx = startZ * w + startX;
    const goalIdx = goalZ * w + goalX;
    gScore[startIdx] = 0;
    fScore[startIdx] = this.heuristic(startX, startZ, goalX, goalZ);
    open.push(startIdx);
    inOpen[startIdx] = 1;

    const dirs = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
      [1, 1], [1, -1], [-1, 1], [-1, -1],
    ];

    let guard = 0;
    while (open.length && guard++ < 6000) {
      let bestI = 0;
      for (let i = 1; i < open.length; i++) if (fScore[open[i]] < fScore[open[bestI]]) bestI = i;
      const cur = open.splice(bestI, 1)[0];
      inOpen[cur] = 0;
      if (cur === goalIdx) return this.rebuild(came, cur, tx, tz);
      closed[cur] = 1;
      const cx = cur % w;
      const cz = (cur / w) | 0;

      for (const [dx, dz] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= w || nz >= this.h) continue;
        const ni = nz * w + nx;
        if (!this.walk[ni] || closed[ni]) continue;
        if (dx !== 0 && dz !== 0) {
          if (!this.walk[cz * w + nx] || !this.walk[nz * w + cx]) continue;
        }
        const step = dx !== 0 && dz !== 0 ? 1.4142 : 1;
        const tentative = gScore[cur] + step;
        if (tentative >= gScore[ni]) continue;
        came[ni] = cur;
        gScore[ni] = tentative;
        fScore[ni] = tentative + this.heuristic(nx, nz, goalX, goalZ);
        if (!inOpen[ni]) {
          open.push(ni);
          inOpen[ni] = 1;
        }
      }
    }
    return [];
  }

  private heuristic(ax: number, az: number, bx: number, bz: number): number {
    const dx = Math.abs(ax - bx);
    const dz = Math.abs(az - bz);
    return dx + dz + (1.4142 - 2) * Math.min(dx, dz);
  }

  private rebuild(came: Int32Array, cur: number, tx: number, tz: number): Vec2[] {
    const pts: Vec2[] = [];
    let node = cur;
    while (node !== -1) {
      pts.push({ x: (node % this.w) + 0.5, z: ((node / this.w) | 0) + 0.5 });
      node = came[node];
    }
    pts.reverse();
    pts.shift();
    if (pts.length) {
      pts[pts.length - 1] = { x: tx, z: tz };
    }
    // smooth: drop waypoints we can walk straight to
    const out: Vec2[] = [];
    let anchor = pts.length ? { x: pts[0].x, z: pts[0].z } : null;
    let i = 0;
    while (i < pts.length) {
      let far = i;
      for (let j = pts.length - 1; j > i; j--) {
        if (this.lineClear(anchor!.x, anchor!.z, pts[j].x, pts[j].z)) {
          far = j;
          break;
        }
      }
      out.push(pts[far]);
      anchor = pts[far];
      i = far + 1;
      if (far === pts.length - 1) break;
    }
    return out;
  }

  private nearestWalkable(x: number, z: number): { x: number; z: number } | null {
    for (let r = 1; r < 9; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (this.walkable(x + dx + 0.5, z + dz + 0.5)) return { x: x + dx, z: z + dz };
        }
      }
    }
    return null;
  }
}

export function losClear(map: MapDef, ax: number, az: number, bx: number, bz: number): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const dist = Math.hypot(dx, dz);
  const steps = Math.ceil(dist / 0.3);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (isSolid(map, ax + dx * t, az + dz * t)) return false;
  }
  return true;
}

/** Distance to the first wall along a direction (2D DDA). */
export function rayWall(map: MapDef, x0: number, z0: number, dx: number, dz: number, maxDist: number): number {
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
