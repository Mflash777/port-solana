// Road network graph built from the city layout: intersections, directed
// edges with lanes, traffic-light phases and A* path finding.

import {
  N_LINES, lineX, lineZ, roadWidthX, roadWidthZ, segExistsX, segExistsZ, nodeExists,
  lanesPerDir, laneOffset, speedLimit, GRID0, BLOCK,
} from './Layout.js';
import { clamp, hash2 } from '../engine/MathUtils.js';

export const LIGHT_PERIOD = 26;

export class RoadGraph {
  constructor() {
    this.nodes = [];
    this.nodeMap = new Map();
    this.edges = [];
    for (let i = 0; i < N_LINES; i++) {
      for (let j = 0; j < N_LINES; j++) {
        if (!nodeExists(i, j)) continue;
        const n = {
          id: this.nodes.length, i, j, x: lineX(i), z: lineZ(j),
          wx: roadWidthX(i), wz: roadWidthZ(j), out: [], signal: false,
          offset: hash2(i * 3.1, j * 1.7) * LIGHT_PERIOD,
        };
        this.nodes.push(n);
        this.nodeMap.set(i * 100 + j, n);
      }
    }
    const link = (a, b, width, axis) => {
      const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
      const e = {
        id: this.edges.length, a, b, dx: dx / len, dz: dz / len, len, width, axis,
        lanes: lanesPerDir(width), limit: speedLimit(width),
      };
      e.rx = -e.dz; e.rz = e.dx; // right-hand side vector (forward x up)
      // trim to intersection boxes
      e.startTrim = axis === 'NS' ? a.wz / 2 : a.wx / 2;
      e.endTrim = axis === 'NS' ? b.wz / 2 : b.wx / 2;
      e.laneLen = len - e.startTrim - e.endTrim;
      this.edges.push(e);
      a.out.push(e);
      return e;
    };
    for (let i = 0; i < N_LINES; i++) {
      for (let j = 0; j < N_LINES - 1; j++) {
        if (!segExistsX(i, j)) continue;
        const a = this.node(i, j), b = this.node(i, j + 1);
        if (!a || !b) continue;
        link(a, b, roadWidthX(i), 'NS');
        link(b, a, roadWidthX(i), 'NS');
      }
    }
    for (let j = 0; j < N_LINES; j++) {
      for (let i = 0; i < N_LINES - 1; i++) {
        if (!segExistsZ(j, i)) continue;
        const a = this.node(i, j), b = this.node(i + 1, j);
        if (!a || !b) continue;
        link(a, b, roadWidthZ(j), 'EW');
        link(b, a, roadWidthZ(j), 'EW');
      }
    }
    for (const n of this.nodes) n.signal = n.out.length >= 3;
  }

  node(i, j) { return this.nodeMap.get(i * 100 + j); }

  nearestNode(x, z) {
    const i0 = clamp(Math.round((x - GRID0) / BLOCK), 0, N_LINES - 1);
    const j0 = clamp(Math.round((z - GRID0) / BLOCK), 0, N_LINES - 1);
    let best = null, bd = Infinity;
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        const n = this.node(i0 + di, j0 + dj);
        if (!n) continue;
        const d = (n.x - x) ** 2 + (n.z - z) ** 2;
        if (d < bd) { bd = d; best = n; }
      }
    }
    return best || this.nodes[0];
  }

  // Edge (and position along it) closest to a point.
  nearestEdge(x, z) {
    const n = this.nearestNode(x, z);
    let best = null, bd = Infinity, bs = 0;
    const cand = [...n.out];
    for (const e of n.out) for (const e2 of e.b.out) cand.push(e2);
    for (const e of cand) {
      const px = x - e.a.x, pz = z - e.a.z;
      const s = clamp(px * e.dx + pz * e.dz, 0, e.len);
      const lx = px - e.dx * s, lz = pz - e.dz * s;
      const side = lx * e.rx + lz * e.rz; // prefer edge whose right side we are on
      const d = lx * lx + lz * lz + (side < 0 ? 20 : 0);
      if (d < bd) { bd = d; best = e; bs = s; }
    }
    return { edge: best, s: bs };
  }

  // Traffic light state for a travel axis: 'g' | 'y' | 'r'
  light(n, axis, t) {
    if (!n.signal) return 'g';
    const p = (t + n.offset) % LIGHT_PERIOD;
    if (axis === 'NS') return p < 11 ? 'g' : p < 13 ? 'y' : 'r';
    return p >= 13 && p < 24 ? 'g' : p >= 24 ? 'y' : 'r';
  }
  pedestrianCanCross(n, roadAxis, t) {
    // crossing a road that runs along `roadAxis` is safe when that axis is red
    return this.light(n, roadAxis, t) === 'r';
  }

  lanePos(e, lane, s, out) {
    const off = laneOffset(e.width, lane);
    out.x = e.a.x + e.dx * s + e.rx * off;
    out.z = e.a.z + e.dz * s + e.rz * off;
    return out;
  }

  // A* over intersections. Returns array of nodes.
  path(from, to) {
    if (!from || !to) return [];
    if (from === to) return [from];
    const open = [from];
    const came = new Map();
    const g = new Map([[from.id, 0]]);
    const f = new Map([[from.id, Math.hypot(from.x - to.x, from.z - to.z)]]);
    const closed = new Set();
    let iter = 0;
    while (open.length && iter++ < 3000) {
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (f.get(open[k].id) < f.get(open[bi].id)) bi = k;
      const cur = open.splice(bi, 1)[0];
      if (cur === to) {
        const out = [cur];
        let c = cur;
        while (came.has(c.id)) { c = came.get(c.id); out.unshift(c); }
        return out;
      }
      closed.add(cur.id);
      for (const e of cur.out) {
        const nb = e.b;
        if (closed.has(nb.id)) continue;
        const cost = g.get(cur.id) + e.len * (e.width >= 30 ? 0.7 : 1);
        if (cost < (g.has(nb.id) ? g.get(nb.id) : Infinity)) {
          came.set(nb.id, cur);
          g.set(nb.id, cost);
          f.set(nb.id, cost + Math.hypot(nb.x - to.x, nb.z - to.z) * 0.7);
          if (!open.includes(nb)) open.push(nb);
        }
      }
    }
    return [];
  }

  edgeBetween(a, b) { return a.out.find((e) => e.b === b) || null; }
}
