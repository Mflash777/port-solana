// Static world collision: axis-aligned boxes in a spatial hash, walkable
// surfaces (ramps, decks, piers), ground height queries and ray/segment casts.
// Dynamic bodies (vehicles, characters) do their own integration and use this
// module for contact resolution.

import { StaticBoxGrid } from './SpatialHash.js';
import { baseGround } from '../world/Layout.js';
import { clamp } from './MathUtils.js';

export class WorldPhysics {
  constructor() {
    this.grid = new StaticBoxGrid(24);
    this.surfaces = [];
    this.surfGrid = new StaticBoxGrid(48);
    this._q = [];
    this._q2 = [];
  }

  addBox(minX, minY, minZ, maxX, maxY, maxZ, tag = 'building') {
    return this.grid.add({ minX, minY, minZ, maxX, maxY, maxZ, tag });
  }
  removeBox(b) { this.grid.remove(b); }

  // height: (x, z) => y  inside [minX,maxX]x[minZ,maxZ]
  addSurface(minX, minZ, maxX, maxZ, height, tag = 'deck') {
    const s = { minX, minZ, maxX, maxZ, height, tag };
    this.surfaces.push(s);
    this.surfGrid.add(s);
    return s;
  }

  // Highest walkable height at (x,z) not higher than y + step.
  groundHeight(x, z, y = 1e9, step = 0.7) {
    let best = baseGround(x, z);
    const limit = y + step;
    const surf = this.surfGrid.query(x, z, x, z, this._q2);
    for (let i = 0; i < surf.length; i++) {
      const s = surf[i];
      const h = s.height(x, z);
      if (h <= limit && h > best) best = h;
    }
    const boxes = this.grid.query(x, z, x, z, this._q);
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.maxY <= limit && b.maxY > best) best = b.maxY;
    }
    return best;
  }

  // Push a vertical cylinder (x,z,radius, y..y+height) out of boxes.
  // pos: {x,y,z} mutated. Returns accumulated normal (or null).
  resolveCircle(pos, radius, height, out) {
    const boxes = this.grid.query(pos.x - radius, pos.z - radius, pos.x + radius, pos.z + radius, this._q);
    let hit = false;
    let nx = 0, nz = 0, depth = 0;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (pos.y >= b.maxY - 0.08 || pos.y + height <= b.minY) continue;
      const cx = clamp(pos.x, b.minX, b.maxX);
      const cz = clamp(pos.z, b.minZ, b.maxZ);
      let dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      let px, pz, pen;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        px = dx / d; pz = dz / d; pen = radius - d;
      } else {
        // centre inside the box: push out through the nearest face
        const l = pos.x - b.minX, r = b.maxX - pos.x, n = pos.z - b.minZ, s = b.maxZ - pos.z;
        const m = Math.min(l, r, n, s);
        if (m === l) { px = -1; pz = 0; pen = l + radius; }
        else if (m === r) { px = 1; pz = 0; pen = r + radius; }
        else if (m === n) { px = 0; pz = -1; pen = n + radius; }
        else { px = 0; pz = 1; pen = s + radius; }
      }
      pos.x += px * pen;
      pos.z += pz * pen;
      nx += px; nz += pz; depth = Math.max(depth, pen);
      hit = true;
    }
    if (!hit) return null;
    const l = Math.hypot(nx, nz) || 1;
    out = out || {};
    out.nx = nx / l; out.nz = nz / l; out.depth = depth;
    return out;
  }

  // First intersection of segment a->b with any box. Returns t in [0,1] or -1.
  segmentHit(ax, ay, az, bx, by, bz, ignoreTag) {
    const boxes = this.grid.query(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), this._q);
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    let best = 2;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (ignoreTag && b.tag === ignoreTag) continue;
      let t0 = 0, t1 = 1;
      // slab test on each axis
      if (Math.abs(dx) < 1e-9) { if (ax < b.minX || ax > b.maxX) continue; }
      else {
        let u0 = (b.minX - ax) / dx, u1 = (b.maxX - ax) / dx;
        if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
        t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) continue;
      }
      if (Math.abs(dy) < 1e-9) { if (ay < b.minY || ay > b.maxY) continue; }
      else {
        let u0 = (b.minY - ay) / dy, u1 = (b.maxY - ay) / dy;
        if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
        t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) continue;
      }
      if (Math.abs(dz) < 1e-9) { if (az < b.minZ || az > b.maxZ) continue; }
      else {
        let u0 = (b.minZ - az) / dz, u1 = (b.maxZ - az) / dz;
        if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
        t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) continue;
      }
      if (t0 < best) best = t0;
    }
    return best <= 1 ? best : -1;
  }

  // Ray march against terrain and boxes. Returns distance or maxDist.
  raycast(ox, oy, oz, dx, dy, dz, maxDist) {
    const t = this.segmentHit(ox, oy, oz, ox + dx * maxDist, oy + dy * maxDist, oz + dz * maxDist);
    let dist = t >= 0 ? t * maxDist : maxDist;
    // terrain / ground march
    const step = 2;
    for (let s = step; s < dist; s += step) {
      const x = ox + dx * s, y = oy + dy * s, z = oz + dz * s;
      if (y < baseGround(x, z)) {
        // refine
        let lo = s - step, hi = s;
        for (let k = 0; k < 6; k++) {
          const m = (lo + hi) / 2;
          if (oy + dy * m < baseGround(ox + dx * m, oz + dz * m)) hi = m; else lo = m;
        }
        dist = hi;
        break;
      }
    }
    return dist;
  }

  lineOfSight(ax, ay, az, bx, by, bz) {
    return this.segmentHit(ax, ay, az, bx, by, bz) < 0;
  }
}
