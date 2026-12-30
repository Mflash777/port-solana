// Procedural city generator. Builds streets, sidewalks, every block's
// buildings (by district), landmarks and street furniture into chunked,
// merged meshes; registers colliders, parking spots, POIs and map data.

import * as THREE from 'three';
import {
  N_LINES, N_CELLS, lineX, lineZ, roadWidthX, roadWidthZ, segExistsX, segExistsZ, nodeExists,
  RIVER, cellType, cellDistrict, lotRect, LOT_Y, isAirportCell, AIRPORT, SPECIAL, cellCenter,
} from './Layout.js';
import { RNG, clamp } from '../engine/MathUtils.js';
import { MeshBatch } from './MeshBatch.js';
import { PropSet, buildPropProtos } from './Props.js';
import { FACADE_STYLES, AD_COPY } from './Textures.js';

const CHUNK = 4; // cells per chunk side
const WHITE = new THREE.Color(1, 1, 1);
const C = (h) => new THREE.Color(h);
const tint = (rng, base, v = 0.12) => {
  const c = C(base);
  const k = 1 - v / 2 + rng.next() * v;
  return c.multiplyScalar(k);
};
const PASTELS = [0xf4e1c1, 0xf2d0c4, 0xd9e7f0, 0xe8eccd, 0xf6e7a8, 0xe0d4f0, 0xffffff, 0xd8cbb5, 0xbfe0d6];
const GLASS_STYLES = ['glassBlue', 'glassTeal', 'glassDark', 'glassGold'];

export class City {
  constructor(game) {
    this.game = game;
    this.lib = game.lib;
    this.physics = game.physics;
    this.roads = game.roads;
    this.chunks = [];
    this.footprints = [];   // [x0,z0,x1,z1,kind]
    this.pois = [];         // {type,x,z,label}
    this.parking = [];      // {x,y,z,heading,kind}
    this.aircraftSpots = []; // {type,x,z,heading,y}
    this.spots = {};        // named mission locations
    this.signals = [];      // {node, axis, mesh, index, color}
    this.animated = [];     // objects with update(dt,t)
    this.signMats = {};
    this.protos = buildPropProtos(this.lib);
    this.root = new THREE.Group();
    this.root.name = 'city';
    game.scene.add(this.root);
  }

  mat(key) {
    return this.lib.m[key] || this.signMats[key];
  }
  sign(key, text, opts, emissive = 0.9) {
    if (!this.signMats[key]) this.signMats[key] = this.lib.makeSign(text, opts, emissive);
    return key;
  }

  async build(progress) {
    const nch = Math.ceil(N_CELLS / CHUNK);
    const total = nch * nch;
    let k = 0;
    for (let cz = 0; cz < nch; cz++) {
      for (let cx = 0; cx < nch; cx++) {
        this.buildChunk(cx, cz);
        k++;
        progress && progress(k / total);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    // flyable aircraft parked around the city
    const A = this.aircraftSpots, s = this.spots;
    A.push({ type: 'heli', ...s.airportHeli }, { type: 'plane', ...s.airportPlane }, { type: 'jet', ...s.airportJet });
    A.push({ type: 'heli', x: s.airportHeli.x, z: s.airportHeli.z + 30, heading: Math.PI / 2 });
    if (s.hospitalRoof) A.push({ type: 'heli', x: s.hospitalRoof.x, z: s.hospitalRoof.z, y: s.hospitalRoof.y, heading: 0 });
    if (s.lenaRoof) A.push({ type: 'heli', x: s.lenaRoof.x, z: s.lenaRoof.z, y: s.lenaRoof.y, heading: 0 });
    for (const a of A) this.poi('aircraft', a.x, a.z, 'Aircraft');
  }

  // ----------------------------------------------------------- chunks
  buildChunk(cx, cz) {
    const B = { batch: new MeshBatch(), detail: new MeshBatch(), props: new PropSet(), signalRefs: [] };
    const ci0 = cx * CHUNK, cj0 = cz * CHUNK;
    const ci1 = Math.min(N_CELLS, ci0 + CHUNK), cj1 = Math.min(N_CELLS, cj0 + CHUNK);
    for (let ci = ci0; ci < ci1; ci++) for (let cj = cj0; cj < cj1; cj++) this.buildCell(B, ci, cj);
    // roads owned by this chunk
    const li1 = cx === Math.ceil(N_CELLS / CHUNK) - 1 ? N_LINES : ci1;
    const lj1 = cz === Math.ceil(N_CELLS / CHUNK) - 1 ? N_LINES : cj1;
    for (let i = ci0; i < li1; i++) for (let j = cj0; j < cj1; j++) if (segExistsX(i, j)) this.roadSegX(B, i, j);
    for (let j = cj0; j < lj1; j++) for (let i = ci0; i < ci1; i++) if (segExistsZ(j, i)) this.roadSegZ(B, j, i);
    for (let i = ci0; i < li1; i++) for (let j = cj0; j < lj1; j++) if (nodeExists(i, j)) this.intersection(B, i, j);
    if (cx === 3 && cz === 3) this.buildAirport(B);

    const main = B.batch.build((k) => this.mat(k));
    const detail = B.detail.build((k) => this.mat(k), { castShadow: false });
    const props = B.props.build(this.protos);
    const group = new THREE.Group();
    group.add(main, detail, props.group);
    this.root.add(group);
    const x0 = lineX(ci0), x1 = lineX(ci1), z0 = lineZ(cj0), z1 = lineZ(cj1);
    const chunk = { group, main, detail, props: props.group, x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 };
    for (const ref of B.signalRefs) {
      ref.mesh = props.meshes.signalLamp;
      this.signals.push(ref);
    }
    this.chunks.push(chunk);
  }

  updateVisibility(camPos, viewDist) {
    for (const c of this.chunks) {
      const d = Math.hypot(camPos.x - c.x, camPos.z - c.z) - c.r;
      c.group.visible = d < viewDist;
      c.detail.visible = d < Math.min(380, viewDist);
      c.props.visible = d < Math.min(560, viewDist);
    }
  }

  // Traffic light lamp colours near the player.
  updateSignals(t, px, pz) {
    const dims = { r: C(0x2a0606), y: C(0x2a2006), g: C(0x062a0c) };
    const on = { r: C(0xff2a1a).multiplyScalar(3), y: C(0xffb400).multiplyScalar(3), g: C(0x1aff5a).multiplyScalar(3) };
    const dirty = new Set();
    for (const s of this.signals) {
      if (!s.mesh) continue;
      if (Math.abs(s.node.x - px) > 450 || Math.abs(s.node.z - pz) > 450) continue;
      const st = this.roads.light(s.node, s.axis, t);
      const want = st === s.color;
      if (s.state === want) continue;
      s.state = want;
      s.mesh.setColorAt(s.index, want ? on[s.color] : dims[s.color]);
      dirty.add(s.mesh);
    }
    for (const m of dirty) m.instanceColor.needsUpdate = true;
  }

  // ----------------------------------------------------------- roads
  roadSegX(B, i, j) {
    if (j === RIVER.row && i < N_LINES - 1) return; // replaced by a bridge (River.js)
    const w = roadWidthX(i), x = lineX(i);
    const z0 = lineZ(j) + roadWidthZ(j) / 2, z1 = lineZ(j + 1) - roadWidthZ(j + 1) / 2;
    const key = 'road' + w;
    // u across width (x), v along length (z)
    B.batch.quad(key, [[x - w / 2, 0.02, z1], [x + w / 2, 0.02, z1], [x + w / 2, 0.02, z0], [x - w / 2, 0.02, z0]], [0, 1, 0],
      [[0, z1 / 24], [1, z1 / 24], [1, z0 / 24], [0, z0 / 24]]);
    this.streetFurniture(B, 'NS', x, w, z0, z1);
  }
  roadSegZ(B, j, i) {
    const w = roadWidthZ(j), z = lineZ(j);
    const x0 = lineX(i) + roadWidthX(i) / 2, x1 = lineX(i + 1) - roadWidthX(i + 1) / 2;
    const key = 'road' + w;
    B.batch.quad(key, [[x0, 0.02, z + w / 2], [x1, 0.02, z + w / 2], [x1, 0.02, z - w / 2], [x0, 0.02, z - w / 2]], [0, 1, 0],
      [[1, x0 / 24], [1, x1 / 24], [0, x1 / 24], [0, x0 / 24]]);
    this.streetFurniture(B, 'EW', z, w, x0, x1);
  }
  streetFurniture(B, axis, c, w, a0, a1) {
    // street lamps on both sides, arms over the road
    for (let s = a0 + 10; s < a1 - 6; s += 30) {
      for (const side of [-1, 1]) {
        const off = c + side * (w / 2 + 0.9);
        let x, z, yaw;
        if (axis === 'NS') { x = off; z = s; yaw = side > 0 ? Math.PI : 0; }
        else { x = s; z = off; yaw = side > 0 ? Math.PI / 2 : -Math.PI / 2; }
        B.props.add('lampPole', x, LOT_Y, z, yaw);
        B.props.add('lampHead', x, LOT_Y, z, yaw);
        B.props.add('lightPool', x, 0, z, yaw);
        this.physics.addBox(x - 0.2, 0, z - 0.2, x + 0.2, 8, z + 0.2, 'prop');
      }
    }
  }
  intersection(B, i, j) {
    const x = lineX(i), z = lineZ(j), wx = roadWidthX(i), wz = roadWidthZ(j);
    B.batch.flat('asphalt', x - wx / 2, z - wz / 2, x + wx / 2, z + wz / 2, 0.02, 8);
    const node = this.roads.node(i, j);
    const arms = [
      { ok: segExistsX(i, j), axis: 'NS', d: [0, -1] }, // road going north
      { ok: segExistsX(i, j - 1), axis: 'NS', d: [0, 1] },
      { ok: segExistsZ(j, i), axis: 'EW', d: [1, 0] },
      { ok: segExistsZ(j, i - 1), axis: 'EW', d: [-1, 0] },
    ];
    // which arms exist: segExistsX(i,j) means road south of node (towards j+1)
    arms[0].ok = segExistsX(i, j - 1); arms[0].d = [0, -1];
    arms[1].ok = segExistsX(i, j); arms[1].d = [0, 1];
    arms[2].ok = segExistsZ(j, i); arms[2].d = [1, 0];
    arms[3].ok = segExistsZ(j, i - 1); arms[3].d = [-1, 0];
    const count = arms.filter((a) => a.ok).length;
    for (const a of arms) {
      if (!a.ok) continue;
      const [dx, dz] = a.d;
      const along = a.axis === 'NS' ? wz / 2 : wx / 2;   // distance from node centre to edge of box
      const width = a.axis === 'NS' ? wx : wz;           // width of this arm's road
      if (count >= 3) {
        // zebra crossing
        for (let k = -width / 2 + 1; k < width / 2 - 0.5; k += 1.2) {
          const cx0 = x + dx * (along + 0.6), cz0 = z + dz * (along + 0.6);
          const cx1 = x + dx * (along + 3.6), cz1 = z + dz * (along + 3.6);
          if (a.axis === 'NS') B.batch.flat('marking', x + k, Math.min(cz0, cz1), x + k + 0.6, Math.max(cz0, cz1), 0.035, 4);
          else B.batch.flat('marking', Math.min(cx0, cx1), z + k, Math.max(cx0, cx1), z + k + 0.6, 0.035, 4);
        }
        // stop line on the inbound (right-hand) half. Inbound traffic travels -d; its right side is r(-d)
        const rx = dz, rz = -dx; // right of -d = (-(-dz), -dx) => (dz, -dx)
        const sx = x + dx * (along + 4.2), sz = z + dz * (along + 4.2);
        if (a.axis === 'NS') {
          const xa = x, xb = x + rx * (width / 2 - 0.4);
          B.batch.flat('marking', Math.min(xa, xb), sz - 0.25, Math.max(xa, xb), sz + 0.25, 0.035, 4);
        } else {
          const za = z, zb = z + rz * (width / 2 - 0.4);
          B.batch.flat('marking', sx - 0.25, Math.min(za, zb), sx + 0.25, Math.max(za, zb), 0.035, 4);
        }
        // traffic signal on the near-right corner for inbound traffic (travel direction -d)
        const tdx = -dx, tdz = -dz;            // travel direction
        const trx = -tdz, trz = tdx;           // right of travel
        const crossHalf = a.axis === 'NS' ? wz / 2 : wx / 2;
        const px = x - tdx * (crossHalf + 1.6) + trx * (width / 2 + 1.0);
        const pz = z - tdz * (crossHalf + 1.6) + trz * (width / 2 + 1.0);
        // local +X (arm) must point to the road centre: -right. local +Z = travel dir.
        const yaw = Math.atan2(tdx, tdz);
        B.props.add('signal', px, LOT_Y, pz, yaw);
        this.physics.addBox(px - 0.2, 0, pz - 0.2, px + 0.2, 6.4, pz + 0.2, 'prop');
        const cy = Math.cos(yaw), sy = Math.sin(yaw);
        const lamp = (ly, color) => {
          const lx = 4.82, lz = -0.22;
          const wx2 = px + lx * cy + lz * sy, wz2 = pz - lx * sy + lz * cy;
          const idx = B.props.add('signalLamp', wx2, LOT_Y + ly, wz2, 0, 1, C(0x222222));
          B.signalRefs.push({ node, axis: a.axis, index: idx, color, state: null });
        };
        lamp(5.75, 'r'); lamp(5.3, 'y'); lamp(4.85, 'g');
      }
    }
  }

  // ----------------------------------------------------------- blocks
  buildCell(B, ci, cj) {
    const r = lotRect(ci, cj);
    const t = cellType(ci, cj);
    const rng = new RNG(ci * 7919 + cj * 131 + 17);
    if (t === 'airport') {
      B.batch.flat('grass', r.x0 - 1, r.z0 - 1, r.x1 + 1, r.z1 + 1, LOT_Y, 6, C(0xc9c49a));
      this.extendAirportSlab(B, ci, cj, r);
      return;
    }
    if (cj === RIVER.row) { this.cell_river(B, r, ci, cj); return; }
    // raised lot slab with sidewalk material, curbs on the sides
    B.batch.box('sidewalk', r.x0, 0, r.z0, r.x1, LOT_Y, r.z1, { su: 4, sv: 1, top: 'sidewalk', topScale: 4, color: C(0xe6e2da) });
    const inner = { x0: r.x0 + 4, z0: r.z0 + 4, x1: r.x1 - 4, z1: r.z1 - 4 };
    const district = cellDistrict(ci, cj);
    const palms = ['beachfront', 'hills', 'residential', 'suburbs', 'midtown'].includes(district) || t === 'park';
    this.lotEdgeProps(B, r, rng, palms, district);
    const fn = this['cell_' + t];
    if (fn) fn.call(this, B, inner, rng, ci, cj);
    else this.cell_midtown(B, inner, rng, ci, cj);
  }

  // Riverwalk: two promenade strips either side of the canal (River.js adds walls/bridges).
  cell_river(B, r, ci) {
    const zn = RIVER.z - RIVER.hw, zs = RIVER.z + RIVER.hw;
    const x1 = Math.min(r.x1, RIVER.x1);
    B.batch.box('sidewalk', r.x0, 0, r.z0, r.x1, LOT_Y, zn, { su: 4, sv: 1, top: 'sidewalk', topScale: 4, color: C(0xe3ded4) });
    B.batch.box('sidewalk', r.x0, 0, zs, r.x1, LOT_Y, r.z1, { su: 4, sv: 1, top: 'sidewalk', topScale: 4, color: C(0xe3ded4) });
    void x1; void ci;
  }

  lotEdgeProps(B, r, rng, palms, district) {
    const edges = [
      [r.x0 + 1.4, r.z0 + 8, r.x0 + 1.4, r.z1 - 8],
      [r.x1 - 1.4, r.z0 + 8, r.x1 - 1.4, r.z1 - 8],
      [r.x0 + 8, r.z0 + 1.4, r.x1 - 8, r.z0 + 1.4],
      [r.x0 + 8, r.z1 - 1.4, r.x1 - 8, r.z1 - 1.4],
    ];
    for (const [ax, az, bx, bz] of edges) {
      const len = Math.hypot(bx - ax, bz - az);
      for (let s = 15; s < len - 4; s += 30) {
        const x = ax + ((bx - ax) * s) / len, z = az + ((bz - az) * s) / len;
        if (palms && rng.chance(0.8)) {
          B.props.add('palmTrunk', x, LOT_Y, z, rng.range(0, 6.28), rng.range(0.8, 1.25));
          B.props.items.get('palmTrunk');
          const last = B.props.items.get('palmTrunk').at(-1);
          B.props.add('palmCrown', x, LOT_Y, z, last.yaw, last.scale);
          this.physics.addBox(x - 0.3, 0, z - 0.3, x + 0.3, 8, z + 0.3, 'prop');
        } else if (!palms && district !== 'industrial' && rng.chance(0.5)) {
          B.props.add('treeTrunk', x, LOT_Y, z, rng.range(0, 6.28), rng.range(0.8, 1.1));
          B.props.add('treeCrown', x, LOT_Y, z, B.props.items.get('treeTrunk').at(-1).yaw, B.props.items.get('treeTrunk').at(-1).scale);
          this.physics.addBox(x - 0.3, 0, z - 0.3, x + 0.3, 6, z + 0.3, 'prop');
        }
        if (rng.chance(0.12)) B.props.add('hydrant', x + 3, LOT_Y, z + 3, 0);
        if (rng.chance(0.1)) B.props.add('bin', x - 3, LOT_Y, z - 3, 0);
        if (rng.chance(0.1)) B.props.add('bench', x + 5, LOT_Y, z, ax === bx ? Math.PI / 2 : 0);
      }
    }
  }

  // Basic building box with facade, roof and collider.
  bld(B, x0, z0, x1, z1, y0, h, style, color = WHITE, o = {}) {
    const st = FACADE_STYLES[style];
    B.batch.box('facade_' + style, x0, y0, z0, x1, y0 + h, z1, {
      su: st.tileW, sv: st.tileH, color, bottomShade: o.shade ?? 0.75,
      top: o.roof === false ? false : o.roof || 'roof', topScale: 8, topColor: o.roofColor || C(0x9a958c),
    });
    if (o.collide !== false) this.physics.addBox(x0, y0 - 1, z0, x1, y0 + h, z1, 'building');
    if (o.parapet) {
      const p = 0.5, yh = y0 + h;
      const pc = C(0xb8b2a6);
      B.detail.box('concrete', x0, yh, z0, x1, yh + 1, z0 + p, { color: pc });
      B.detail.box('concrete', x0, yh, z1 - p, x1, yh + 1, z1, { color: pc });
      B.detail.box('concrete', x0, yh, z0, x0 + p, yh + 1, z1, { color: pc });
      B.detail.box('concrete', x1 - p, yh, z0, x1, yh + 1, z1, { color: pc });
    }
    if (o.footprint !== false) this.footprints.push([x0, z0, x1, z1, o.kind || 'b', y0 + h]);
  }

  rooftop(B, x0, z0, x1, z1, y, rng, n = 3) {
    for (let k = 0; k < n; k++) {
      const w = rng.range(2, 5), d = rng.range(2, 5);
      const x = rng.range(x0 + 1, Math.max(x0 + 1.1, x1 - w - 1)), z = rng.range(z0 + 1, Math.max(z0 + 1.1, z1 - d - 1));
      B.detail.box('metal', x, y, z, x + w, y + rng.range(1, 2.5), z + d, { color: C(0xa7aaad) });
    }
    if (rng.chance(0.3)) {
      const g = new THREE.CylinderGeometry(1.6, 1.6, 3.5, 10).translate(0, 1.75 + 1.5, 0);
      const m = new THREE.Matrix4().makeTranslation((x0 + x1) / 2 + rng.range(-3, 3), y, (z0 + z1) / 2 + rng.range(-3, 3));
      B.detail.geometry('metal', g, m, C(0x8b6b4a));
    }
  }

  tower(B, x0, z0, x1, z1, h, rng, style, opts = {}) {
    const color = tint(rng, 0xffffff, 0.18);
    let y = LOT_Y;
    if (opts.lobby !== false) {
      this.bld(B, x0 - 0.3, z0 - 0.3, x1 + 0.3, z1 + 0.3, y, 5, 'storefront', WHITE, { roof: false, collide: true, footprint: false });
      y += 5;
    }
    const w = x1 - x0, d = z1 - z0;
    if (h > 110) {
      const t1 = h * rng.range(0.55, 0.7), t2 = h * rng.range(0.82, 0.9);
      const i1 = Math.min(w, d) * 0.11, i2 = Math.min(w, d) * 0.24;
      this.bld(B, x0, z0, x1, z1, y, t1 - y, style, color, { parapet: true, kind: 'tower' });
      this.bld(B, x0 + i1, z0 + i1, x1 - i1, z1 - i1, t1, t2 - t1, style, color, { parapet: true, footprint: false });
      this.bld(B, x0 + i2, z0 + i2, x1 - i2, z1 - i2, t2, h - t2, style, color, { footprint: false });
      this.crown(B, x0 + i2, z0 + i2, x1 - i2, z1 - i2, h, rng, opts);
    } else {
      this.bld(B, x0, z0, x1, z1, y, h - y, style, color, { parapet: true, kind: 'tower' });
      this.crown(B, x0, z0, x1, z1, h, rng, opts);
    }
  }
  crown(B, x0, z0, x1, z1, h, rng, opts) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (opts.helipad || rng.chance(0.25)) {
      const s = Math.min(x1 - x0, z1 - z0) * 0.7;
      B.detail.flat(this.sign('helipad', 'H', { bg: '#3d4146', fg: '#f5c400', border: '#f5c400', w: 256, h: 256, size: 170 }, 0.3),
        cx - s / 2, cz - s / 2, cx + s / 2, cz + s / 2, h + 0.06, s);
      if (opts.helipad) this.spots[opts.helipad] = { x: cx, y: h, z: cz };
    } else if (rng.chance(0.5)) {
      const ah = rng.range(10, 30);
      const g = new THREE.CylinderGeometry(0.25, 0.6, ah, 6).translate(0, ah / 2, 0);
      B.detail.geometry('metal', g, new THREE.Matrix4().makeTranslation(cx, h, cz), C(0xcfcfcf));
      B.detail.box('neon', cx - 0.3, h + ah, cz - 0.3, cx + 0.3, h + ah + 0.6, cz + 0.3, { color: C(0xff2020) });
    } else this.rooftop(B, x0, z0, x1, z1, h, rng, 4);
    if (rng.chance(0.18) && !opts.noBillboard) {
      const ad = rng.pick(AD_COPY);
      const key = this.sign('ad:' + ad.text, ad.text, { gradient: ad.gradient, sub: ad.sub, w: 512, h: 256 }, 1.2);
      const w = Math.min(16, (x1 - x0) * 0.8);
      B.detail.quad(key, [[cx - w / 2, h + 2, z1 - 1], [cx + w / 2, h + 2, z1 - 1], [cx + w / 2, h + 2 + w / 2, z1 - 1], [cx - w / 2, h + 2 + w / 2, z1 - 1]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      B.detail.box('metal', cx - w / 2, h, z1 - 1.3, cx + w / 2, h + 2, z1 - 1.1, { color: C(0x555555) });
    }
  }

  signQuad(B, key, cx, y0, cz, w, h, f) {
    const hw = w / 2;
    let p, n;
    if (f === '+z') { p = [[cx - hw, y0, cz], [cx + hw, y0, cz], [cx + hw, y0 + h, cz], [cx - hw, y0 + h, cz]]; n = [0, 0, 1]; }
    else if (f === '-z') { p = [[cx + hw, y0, cz], [cx - hw, y0, cz], [cx - hw, y0 + h, cz], [cx + hw, y0 + h, cz]]; n = [0, 0, -1]; }
    else if (f === '+x') { p = [[cx, y0, cz + hw], [cx, y0, cz - hw], [cx, y0 + h, cz - hw], [cx, y0 + h, cz + hw]]; n = [1, 0, 0]; }
    else { p = [[cx, y0, cz - hw], [cx, y0, cz + hw], [cx, y0 + h, cz + hw], [cx, y0 + h, cz - hw]]; n = [-1, 0, 0]; }
    B.detail.quad(key, p, n, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }

  ground(B, r, key, scale = 4, color = WHITE) {
    B.batch.flat(key, r.x0, r.z0, r.x1, r.z1, LOT_Y + 0.012, scale, color);
  }
  tree(B, x, z, rng, kind = null) {
    const k = kind || (rng.chance(0.5) ? 'palm' : 'tree');
    const yaw = rng.range(0, 6.28), s = rng.range(0.8, 1.2);
    if (k === 'palm') { B.props.add('palmTrunk', x, LOT_Y, z, yaw, s); B.props.add('palmCrown', x, LOT_Y, z, yaw, s); }
    else { B.props.add('treeTrunk', x, LOT_Y, z, yaw, s); B.props.add('treeCrown', x, LOT_Y, z, yaw, s); }
    this.physics.addBox(x - 0.3, 0, z - 0.3, x + 0.3, 6, z + 0.3, 'prop');
  }
  park(B, x, z, heading, kind = 'any') { this.parking.push({ x, y: LOT_Y, z, heading, kind }); }
  poi(type, x, z, label) { this.pois.push({ type, x, z, label }); }

  splitLot(r, rng, minSize = 26) {
    const out = [];
    const rec = (x0, z0, x1, z1, depth) => {
      const w = x1 - x0, d = z1 - z0;
      if (depth > 2 || (w < minSize * 2 && d < minSize * 2) || (depth > 0 && rng.chance(0.25))) { out.push({ x0, z0, x1, z1 }); return; }
      if (w > d) { const m = x0 + w * rng.range(0.4, 0.6); rec(x0, z0, m - 2, z1, depth + 1); rec(m + 2, z0, x1, z1, depth + 1); }
      else { const m = z0 + d * rng.range(0.4, 0.6); rec(x0, z0, x1, m - 2, depth + 1); rec(x0, m + 2, x1, z1, depth + 1); }
    };
    rec(r.x0, r.z0, r.x1, r.z1, 0);
    return out;
  }

  // ---- district builders
  cell_downtown(B, r, rng, ci, cj) {
    const [cx, cz] = cellCenter(ci, cj);
    const dd = Math.hypot(cx - 192, cz - 96);
    const hmax = 70 + 210 * clamp(1 - dd / 300, 0, 1);
    this.ground(B, r, 'sidewalk', 4, C(0xd8d2c6));
    const parts = this.splitLot(r, rng, 22);
    for (const p of parts) {
      const m = 2;
      const h = rng.range(hmax * 0.45, hmax);
      this.tower(B, p.x0 + m, p.z0 + m, p.x1 - m, p.z1 - m, h, rng, rng.pick(GLASS_STYLES.concat(['concrete'])));
    }
  }
  cell_midtown(B, r, rng) {
    this.ground(B, r, 'sidewalk', 4, C(0xd8d2c6));
    const parts = this.splitLot(r, rng, 18);
    for (const p of parts) {
      const m = 1.5;
      const h = rng.range(14, 55);
      const style = rng.pick(['concrete', 'brick', 'stucco', 'glassBlue', 'brick', 'concrete']);
      const col = style === 'stucco' ? C(rng.pick(PASTELS)) : tint(rng, 0xffffff, 0.2);
      this.bld(B, p.x0 + m - 0.3, p.z0 + m - 0.3, p.x1 - m + 0.3, p.z1 - m + 0.3, LOT_Y, 4.5, 'storefront', WHITE, { roof: false, footprint: false });
      this.bld(B, p.x0 + m, p.z0 + m, p.x1 - m, p.z1 - m, LOT_Y + 4.5, h, style, col, { parapet: true, kind: 'mid' });
      this.rooftop(B, p.x0 + m, p.z0 + m, p.x1 - m, p.z1 - m, LOT_Y + 4.5 + h, rng, 2);
      if (rng.chance(0.15)) this.crown(B, p.x0 + m, p.z0 + m, p.x1 - m, p.z1 - m, LOT_Y + 4.5 + h, rng, {});
    }
  }
  cell_beachfront(B, r, rng) {
    this.ground(B, r, 'sidewalk', 4, C(0xe8dcc6));
    const parts = this.splitLot(r, rng, 20);
    for (const p of parts) {
      const m = 2, h = rng.range(7, 22);
      this.bld(B, p.x0 + m - 0.3, p.z0 + m - 0.3, p.x1 - m + 0.3, p.z1 - m + 0.3, LOT_Y, 4.5, 'storefront', WHITE, { roof: false, footprint: false });
      this.bld(B, p.x0 + m, p.z0 + m, p.x1 - m, p.z1 - m, LOT_Y + 4.5, h, 'stucco', C(rng.pick(PASTELS)), { parapet: true, kind: 'mid' });
      this.tree(B, p.x0 + 1, p.z0 + 1, rng, 'palm');
    }
  }
  cell_residential(B, r, rng, ci, cj, big = false) {
    this.ground(B, r, 'grass', 6, C(0xd5e0b8));
    const n = big ? 2 : 3;
    const w = (r.x1 - r.x0) / n, d = (r.z1 - r.z0) / n;
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        const x0 = r.x0 + a * w, z0 = r.z0 + b * d;
        if (!big && rng.chance(0.18) && a === 1) {
          // small apartment block
          this.bld(B, x0 + 3, z0 + 3, x0 + w - 3, z0 + d - 3, LOT_Y, rng.int(2, 4) * 3.5, 'stucco', C(rng.pick(PASTELS)), { parapet: true, kind: 'house' });
          continue;
        }
        const hw = rng.range(9, Math.min(15, w - 7)), hd = rng.range(8, Math.min(13, d - 8));
        const hx = x0 + (w - hw) / 2, hz = z0 + 3;
        const floors = rng.chance(0.4) ? 2 : 1;
        const h = floors * 3.2;
        const col = C(rng.pick(PASTELS));
        this.bld(B, hx, hz, hx + hw, hz + hd, LOT_Y, h, 'house', col, { roof: false, kind: 'house' });
        B.batch.gable('roofTile', hx, LOT_Y + h, hz, hx + hw, hz + hd, rng.range(1.8, 3), hw > hd, tint(rng, 0xffffff, 0.3));
        // driveway + parked car slot
        const dx = hx + hw + 0.5 < x0 + w - 3.5 ? hx + hw + 0.5 : hx - 3.5;
        B.batch.flat('asphalt', dx, hz, dx + 3, z0 + d, LOT_Y + 0.02, 4, C(0x9a9a9a));
        if (rng.chance(0.5)) this.park(B, dx + 1.5, z0 + d - 4, 0, 'house');
        this.tree(B, x0 + rng.range(2, w - 2), z0 + d - 2.5, rng);
        if (rng.chance(0.3)) B.props.add('bush', hx - 1, LOT_Y, hz + hd + 1.5, 0, rng.range(0.8, 1.3));
      }
    }
  }
  cell_suburbs(B, r, rng, ci, cj) { this.cell_residential(B, r, rng, ci, cj, true); }
  cell_hills(B, r, rng) {
    this.ground(B, r, 'grass', 6, C(0xc9d6a4));
    const w = (r.x1 - r.x0) / 2, d = (r.z1 - r.z0) / 2;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) this.mansion(B, r.x0 + a * w, r.z0 + b * d, w, d, rng);
  }
  mansion(B, x0, z0, w, d, rng, special = false) {
    const mw = Math.min(26, w - 8), md = Math.min(16, d - 12);
    const mx = x0 + (w - mw) / 2, mz = z0 + 4;
    this.bld(B, mx, mz, mx + mw, mz + md, LOT_Y, 3.6, 'stucco', C(0xf7f4ee), { kind: 'house', roofColor: C(0xd8d4cc) });
    this.bld(B, mx + 4, mz + 2, mx + mw - 2, mz + md - 1, LOT_Y + 3.6, 3.4, 'glassDark', WHITE, { kind: 'house', footprint: false, roofColor: C(0xd8d4cc) });
    B.detail.box('white', mx - 1, LOT_Y + 3.6, mz - 1, mx + mw + 1, LOT_Y + 3.9, mz + md + 1, { color: C(0xffffff) });
    const px = mx + 2, pz = mz + md + 2;
    B.batch.box('concrete', px - 1, LOT_Y, pz - 1, px + 13, LOT_Y + 0.1, pz + 7, { color: C(0xe8e4dc) });
    B.batch.flat('pool', px, pz, px + 12, pz + 6, LOT_Y + 0.11, 4);
    this.tree(B, mx - 3, mz + 3, rng, 'palm');
    this.tree(B, mx + mw + 3, mz + 3, rng, 'palm');
    B.batch.flat('asphalt', mx + mw - 4, mz + md, mx + mw, z0 + d, LOT_Y + 0.02, 4, C(0xb0b0b0));
    if (!special) this.park(B, mx + mw - 2, z0 + d - 5, 0, 'mansion');
  }
  cell_industrial(B, r, rng) {
    this.ground(B, r, 'asphalt', 8, C(0xb5b5b5));
    const parts = this.splitLot(r, rng, 28);
    for (const p of parts) {
      const m = 3;
      if (rng.chance(0.25)) { this.containers(B, p, rng); continue; }
      const h = rng.range(9, 15);
      this.bld(B, p.x0 + m, p.z0 + m, p.x1 - m, p.z1 - m, LOT_Y, h, 'industrial', tint(rng, 0xffffff, 0.25), { kind: 'ind', roofColor: C(0x8e9296) });
      this.rooftop(B, p.x0 + m, p.z0 + m, p.x1 - m, p.z1 - m, LOT_Y + h, rng, 3);
      if (rng.chance(0.4)) {
        const tx = p.x1 - 2, tz = p.z0 + 2;
        const th = rng.range(10, 18);
        B.detail.geometry('metal', new THREE.CylinderGeometry(3, 3, th, 14).translate(0, th / 2, 0), new THREE.Matrix4().makeTranslation(tx - 3, LOT_Y, tz + 3), C(0xd0d3d6));
        this.physics.addBox(tx - 6, 0, tz, tx, th, tz + 6, 'building');
      }
      this.park(B, p.x0 + m + 3, p.z1 + 1, Math.PI / 2, 'industrial');
    }
  }
  containers(B, p, rng) {
    const cols = [0xb03a2e, 0x1f618d, 0x117a65, 0xd68910, 0x7d3c98, 0x566573, 0xcb4335];
    for (let x = p.x0 + 2; x < p.x1 - 13; x += 14) {
      for (let z = p.z0 + 2; z < p.z1 - 3; z += 3.2) {
        const stack = rng.int(1, 3);
        for (let s = 0; s < stack; s++) {
          B.batch.box('container', x, LOT_Y + s * 2.6, z, x + 12, LOT_Y + (s + 1) * 2.6, z + 2.5, { su: 2.4, sv: 2.6, color: C(rng.pick(cols)), top: 'container', topScale: 2.4 });
        }
        this.physics.addBox(x, 0, z, x + 12, LOT_Y + stack * 2.6, z + 2.5, 'building');
      }
    }
    this.footprints.push([p.x0, p.z0, p.x1, p.z1, 'ind', 6]);
  }
  cell_park(B, r, rng) {
    this.ground(B, r, 'grass', 6);
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    B.batch.flat('sidewalk', cx - 2, r.z0, cx + 2, r.z1, LOT_Y + 0.02, 4, C(0xe0d6c0));
    B.batch.flat('sidewalk', r.x0, cz - 2, r.x1, cz + 2, LOT_Y + 0.02, 4, C(0xe0d6c0));
    // fountain
    B.batch.geometry('concrete', new THREE.CylinderGeometry(6, 6.4, 0.8, 24).translate(0, 0.4, 0), new THREE.Matrix4().makeTranslation(cx, LOT_Y, cz), C(0xd6d0c4));
    B.batch.geometry('pool', new THREE.CircleGeometry(5.5, 24).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(cx, LOT_Y + 0.75, cz));
    B.batch.geometry('concrete', new THREE.CylinderGeometry(0.6, 0.9, 2.5, 10).translate(0, 1.25, 0), new THREE.Matrix4().makeTranslation(cx, LOT_Y, cz), C(0xd6d0c4));
    this.physics.addBox(cx - 6, 0, cz - 6, cx + 6, LOT_Y + 0.8, cz + 6, 'building');
    for (let k = 0; k < 26; k++) {
      const x = rng.range(r.x0 + 2, r.x1 - 2), z = rng.range(r.z0 + 2, r.z1 - 2);
      if (Math.abs(x - cx) < 4 || Math.abs(z - cz) < 4 || Math.hypot(x - cx, z - cz) < 10) continue;
      this.tree(B, x, z, rng, rng.chance(0.3) ? 'palm' : 'tree');
    }
    for (let k = 0; k < 6; k++) B.props.add('bench', cx + (k % 2 ? 4 : -4), LOT_Y, r.z0 + 8 + k * 9, Math.PI / 2);
    this.poi('park', cx, cz, 'Park');
  }

  // ---- special lots
  cell_lenaTower(B, r, rng) {
    this.ground(B, r, 'sidewalk', 4, C(0xe8e0d0));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.tower(B, cx - 18, cz - 22, cx + 18, cz + 14, 232, rng, 'glassGold', { helipad: 'lenaRoof', noBillboard: true });
    const key = this.sign('vasquez', 'VASQUEZ HOLDINGS', { bg: '#1a1208', fg: '#f2c46d', w: 1024, h: 128 }, 1.4);
    B.detail.quad(key, [[cx - 12, 6, cz + 14.4], [cx + 12, 6, cz + 14.4], [cx + 12, 9, cz + 14.4], [cx - 12, 9, cz + 14.4]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    this.spots.lena = { x: cx, z: cz + 22, heading: Math.PI };
    this.poi('lena', cx, cz + 22, 'Vasquez Holdings');
  }
  cell_bank(B, r, rng) {
    this.ground(B, r, 'sidewalk', 4, C(0xe8e0d0));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, cx - 26, cz - 20, cx + 26, cz + 14, LOT_Y, 16, 'stucco', C(0xe6d3ad), { parapet: true });
    for (let k = 0; k < 8; k++) {
      const x = cx - 21 + k * 6;
      B.batch.geometry('concrete', new THREE.CylinderGeometry(0.8, 0.9, 13, 12).translate(0, 6.5, 0), new THREE.Matrix4().makeTranslation(x, LOT_Y, cz + 17), C(0xf0e6d2));
      this.physics.addBox(x - 0.8, 0, cz + 16.2, x + 0.8, 14, cz + 17.8, 'prop');
    }
    B.batch.box('concrete', cx - 25, LOT_Y + 13, cz + 14, cx + 25, LOT_Y + 16, cz + 19, { color: C(0xf0e6d2) });
    B.batch.box('concrete', cx - 25, LOT_Y, cz + 14, cx + 25, LOT_Y + 0.6, cz + 20, { color: C(0xd8cdb8) });
    const key = this.sign('bank', 'SOLANA SAVINGS & TRUST', { bg: '#e6d3ad', fg: '#3a2d16', w: 1024, h: 128 }, 0.4);
    B.detail.quad(key, [[cx - 18, LOT_Y + 13.6, cz + 19.05], [cx + 18, LOT_Y + 13.6, cz + 19.05], [cx + 18, LOT_Y + 15.6, cz + 19.05], [cx - 18, LOT_Y + 15.6, cz + 19.05]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    this.spots.bank = { x: cx, z: cz + 24 };
    this.spots.vault = { x: cx, z: cz + 21 };
    this.poi('bank', cx, cz + 22, 'Solana Savings & Trust');
  }
  cell_hospital(B, r, rng) {
    this.ground(B, r, 'sidewalk', 4, C(0xe2e2e2));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, cx - 24, cz - 26, cx + 10, cz + 6, LOT_Y, 30, 'concrete', C(0xf4f4f4), { parapet: true });
    this.bld(B, cx + 10, cz - 20, cx + 30, cz + 6, LOT_Y, 12, 'glassBlue', WHITE, { parapet: true });
    this.crown(B, cx - 24, cz - 26, cx + 10, cz + 6, LOT_Y + 30, rng, { helipad: 'hospitalRoof', noBillboard: true });
    const key = this.sign('hospital', 'ST. AURELIA MEDICAL CENTER', { bg: '#ffffff', fg: '#c0392b', w: 1024, h: 128 }, 1.2);
    B.detail.quad(key, [[cx - 15, LOT_Y + 24, cz + 6.05], [cx + 5, LOT_Y + 24, cz + 6.05], [cx + 5, LOT_Y + 27, cz + 6.05], [cx - 15, LOT_Y + 27, cz + 6.05]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    const cross = this.sign('redcross', '+', { bg: '#ffffff', fg: '#d0021b', w: 256, h: 256, size: 260 }, 1.5);
    B.detail.quad(cross, [[cx + 12, LOT_Y + 6, cz + 6.05], [cx + 18, LOT_Y + 6, cz + 6.05], [cx + 18, LOT_Y + 12, cz + 6.05], [cx + 12, LOT_Y + 12, cz + 6.05]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    this.spots.hospital = { x: cx - 5, z: cz + 14, heading: 0 };
    this.poi('hospital', cx, cz + 10, 'St. Aurelia Medical');
  }
  cell_police(B, r, rng) {
    this.ground(B, r, 'parking', 12);
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, cx - 28, cz - 28, cx + 8, cz - 2, LOT_Y, 14, 'concrete', C(0xd7dde6), { parapet: true });
    this.bld(B, cx - 28, cz - 28, cx - 12, cz - 2, LOT_Y + 14, 6, 'glassDark', WHITE, { footprint: false });
    const key = this.sign('police', 'POLICE', { bg: '#0b2a6f', fg: '#ffffff', w: 512, h: 128 }, 1.4);
    B.detail.quad(key, [[cx - 20, LOT_Y + 9, cz - 1.95], [cx - 4, LOT_Y + 9, cz - 1.95], [cx - 4, LOT_Y + 12.5, cz - 1.95], [cx - 20, LOT_Y + 12.5, cz - 1.95]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (let k = 0; k < 6; k++) this.park(B, cx - 24 + k * 6, cz + 22, 0, 'police');
    this.spots.police = { x: cx - 10, z: cz + 6, heading: 0 };
    this.poi('police', cx - 10, cz, 'Port Solana PD');
  }
  cell_mall(B, r, rng) {
    this.ground(B, r, 'parking', 12);
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, r.x0 + 2, r.z0 + 2, r.x1 - 2, cz - 4, LOT_Y, 5, 'storefront', WHITE, { roof: false, footprint: false });
    this.bld(B, r.x0 + 3, r.z0 + 3, r.x1 - 3, cz - 5, LOT_Y + 5, 9, 'concrete', C(0xf1e9da), { parapet: true });
    const key = this.sign('mall', 'BAYSIDE GALLERIA', { gradient: ['#ff7e5f', '#feb47b'], fg: '#fff', w: 1024, h: 160 }, 1.4);
    B.detail.quad(key, [[cx - 14, LOT_Y + 9.5, cz - 4.9], [cx + 14, LOT_Y + 9.5, cz - 4.9], [cx + 14, LOT_Y + 13.5, cz - 4.9], [cx - 14, LOT_Y + 13.5, cz - 4.9]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (let x = r.x0 + 6; x < r.x1 - 4; x += 3) { if (rng.chance(0.5)) this.park(B, x, cz + 8, 0, 'mall'); if (rng.chance(0.5)) this.park(B, x, cz + 22, Math.PI, 'mall'); }
    this.poi('shop', cx, cz, 'Bayside Galleria');
  }
  cell_garage(B, r, rng) {
    this.ground(B, r, 'asphalt', 8, C(0xb0b0b0));
    const gx = (r.x0 + r.x1) / 2, gz = (r.z0 + r.z1) / 2;
    const P = this.physics, conc = C(0xc9c4bb), y1 = 4 + LOT_Y, y2 = 8 + LOT_Y;
    const deck = (x0, z0, x1, z1, y) => {
      B.batch.box('concrete', gx + x0, y - 0.35, gz + z0, gx + x1, y, gz + z1, { color: conc, bottom: true });
      P.addSurface(gx + x0, gz + z0, gx + x1, gz + z1, () => y, 'deck');
    };
    deck(-18, -30, 18, 26, y1); deck(-30, 26, 30, 30, y1);
    deck(-18, -26, 30, 30, y2); deck(-30, -30, 30, -26, y2);
    const ramp = (x0, x1, za, zb, ya, yb) => {
      const zlo = Math.min(za, zb), zhi = Math.max(za, zb);
      const ylo = za < zb ? ya : yb, yhi = za < zb ? yb : ya;
      B.batch.quad('concrete', [[gx + x0, yhi, gz + zhi], [gx + x1, yhi, gz + zhi], [gx + x1, ylo, gz + zlo], [gx + x0, ylo, gz + zlo]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], conc);
      B.batch.quad('concrete', [[gx + x0, ylo - 0.3, gz + zlo], [gx + x1, ylo - 0.3, gz + zlo], [gx + x1, yhi - 0.3, gz + zhi], [gx + x0, yhi - 0.3, gz + zhi]], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], conc);
      P.addSurface(gx + x0, gz + zlo, gx + x1, gz + zhi, (x, z) => ylo + (yhi - ylo) * clamp((z - (gz + zlo)) / (zhi - zlo), 0, 1), 'ramp');
    };
    ramp(18, 30, -26, 26, LOT_Y, y1);
    ramp(-30, -18, 26, -26, y1, y2);
    const wall = (x0, z0, x1, z1, ya, yb) => {
      B.batch.box('concrete', gx + x0, ya, gz + z0, gx + x1, yb, gz + z1, { color: C(0xb5afa5) });
      P.addBox(gx + x0, ya, gz + z0, gx + x1, yb, gz + z1, 'building');
    };
    wall(17.8, -30, 18.2, 22, 0, y1 + 1.1);
    wall(-18.2, -26, -17.8, 22, 0, y2 + 1.1);
    wall(29.8, -26, 30.2, 30, 0, y2 + 1.1);
    wall(-30.2, -26, -29.8, 30, 0, y2 + 1.1);
    wall(-18, -30.2, 18, -29.8, y1, y1 + 1.1);
    wall(-30, 29.8, 30, 30.2, y1, y2 + 1.1);
    wall(-30, -30.2, 30, -29.8, y2, y2 + 1.1);
    for (let x = -12; x <= 12; x += 12) for (let z = -18; z <= 18; z += 18) wall(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 0, y2);
    const key = this.sign('park', 'P  PUBLIC PARKING', { bg: '#1f4fa3', fg: '#fff', w: 512, h: 96 }, 1.2);
    this.signQuad(B, key, gx, y1 + 1.2, gz - 30.25, 20, 2, '-z');
    for (let x = -14; x <= 12; x += 3.2) { this.parking.push({ x: gx + x, y: y2, z: gz + 12, heading: 0, kind: 'garage' }); this.parking.push({ x: gx + x, y: y1, z: gz - 6, heading: Math.PI, kind: 'garage' }); }
    this.footprints.push([gx - 30, gz - 30, gx + 30, gz + 30, 'garage', 9]);
    this.spots.garageRoof = { x: gx + 6, y: y2, z: gz };
    this.poi('garage', gx, gz, 'Parking Garage');
  }
  gasStation(B, r, rng, name) {
    this.ground(B, r, 'asphalt', 8, C(0xbdbdbd));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    // canopy
    B.batch.box('white', cx - 14, LOT_Y + 5.5, cz - 6, cx + 14, LOT_Y + 6.6, cz + 10, { color: C(0xf2f2f2), bottom: true });
    B.detail.box('neon', cx - 14.05, LOT_Y + 5.9, cz - 6.05, cx + 14.05, LOT_Y + 6.3, cz + 10.05, { color: C(0xff3b30), top: false });
    for (const [px, pz] of [[-10, -2], [10, -2], [-10, 6], [10, 6]]) {
      B.batch.box('concrete', cx + px - 0.3, LOT_Y, cz + pz - 0.3, cx + px + 0.3, LOT_Y + 5.5, cz + pz + 0.3, { color: C(0xdddddd) });
      this.physics.addBox(cx + px - 0.3, 0, cz + pz - 0.3, cx + px + 0.3, 6, cz + pz + 0.3, 'prop');
    }
    for (const px of [-5, 0, 5]) {
      B.batch.box('paint', cx + px - 0.5, LOT_Y, cz + 1.2, cx + px + 0.5, LOT_Y + 1.8, cz + 2.8, { color: C(0xd32f2f) });
      this.physics.addBox(cx + px - 0.5, 0, cz + 1.2, cx + px + 0.5, 1.8, cz + 2.8, 'prop');
    }
    this.bld(B, cx - 16, r.z0 + 2, cx + 4, cz - 12, LOT_Y, 4.5, 'storefront', WHITE, { parapet: true });
    const key = this.sign('gas', 'FUEL & GO', { bg: '#d32f2f', fg: '#fff', w: 512, h: 128 }, 1.4);
    B.detail.quad(key, [[cx - 8, LOT_Y + 6.65, cz + 10.06], [cx + 8, LOT_Y + 6.65, cz + 10.06], [cx + 8, LOT_Y + 8.4, cz + 10.06], [cx - 8, LOT_Y + 8.4, cz + 10.06]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    this.park(B, cx + 10, cz - 10, 0, 'gas');
    this.poi('gas', cx, cz, name);
  }
  cell_gas1(B, r, rng) { this.gasStation(B, r, rng, 'Fuel & Go'); }
  cell_gas2(B, r, rng) { this.gasStation(B, r, rng, 'Fuel & Go'); }
  cell_gas3(B, r, rng) { this.gasStation(B, r, rng, 'Fuel & Go'); }
  cell_dez(B, r, rng) {
    this.ground(B, r, 'asphalt', 8, C(0xa8a8a8));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    // U-shaped workshop open to the south (+z)
    const x0 = cx - 14, x1 = cx + 14, z0 = cz - 12, z1 = cz + 8, h = 8;
    this.bld(B, x0, z0, x1, z0 + 1, LOT_Y, h, 'industrial', C(0xe0c080), { footprint: false });
    this.bld(B, x0, z0, x0 + 1, z1, LOT_Y, h, 'industrial', C(0xe0c080), { footprint: false });
    this.bld(B, x1 - 1, z0, x1, z1, LOT_Y, h, 'industrial', C(0xe0c080), { footprint: false });
    B.batch.box('metal', x0, LOT_Y + h, z0, x1, LOT_Y + h + 0.5, z1, { color: C(0x707070), bottom: true });
    B.batch.flat('concrete', x0 + 1, z0 + 1, x1 - 1, z1, LOT_Y + 0.03, 4, C(0x8a8a8a));
    this.footprints.push([x0, z0, x1, z1, 'special', h]);
    const key = this.sign('dez', 'TORQUE & CHROME', { gradient: ['#f7b733', '#fc4a1a'], fg: '#fff', w: 1024, h: 160 }, 1.5);
    B.detail.quad(key, [[x0 + 2, LOT_Y + h - 0.5, z1 + 0.05], [x1 - 2, LOT_Y + h - 0.5, z1 + 0.05], [x1 - 2, LOT_Y + h + 2.8, z1 + 0.05], [x0 + 2, LOT_Y + h + 2.8, z1 + 0.05]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    this.spots.dez = { x: cx + 6, z: cz + 12, heading: Math.PI };
    this.spots.respray = { x: cx, z: cz - 2 };
    this.poi('respray', cx, cz, 'Torque & Chrome (repair)');
  }
  cell_cobra(B, r, rng) {
    this.ground(B, r, 'asphalt', 8, C(0x9a9a9a));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, cx - 26, r.z0 + 2, cx + 26, cz - 6, LOT_Y, 13, 'industrial', C(0x9aa58f), { parapet: true });
    const key = this.sign('cobra', 'COBRA FREIGHT', { bg: '#1e2a1e', fg: '#7dff7d', w: 512, h: 128 }, 1);
    B.detail.quad(key, [[cx - 10, LOT_Y + 8, cz - 5.95], [cx + 10, LOT_Y + 8, cz - 5.95], [cx + 10, LOT_Y + 11, cz - 5.95], [cx - 10, LOT_Y + 11, cz - 5.95]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    const cols = [0x7b241c, 0x1a5276, 0x145a32];
    const cover = [[-20, 6], [-8, 12], [6, 4], [18, 14], [-16, 22], [10, 24]];
    for (const [x, z] of cover) {
      B.batch.box('container', cx + x, LOT_Y, cz + z, cx + x + 6, LOT_Y + 2.6, cz + z + 2.5, { su: 2.4, sv: 2.6, color: C(rng.pick(cols)), top: 'container' });
      this.physics.addBox(cx + x, 0, cz + z, cx + x + 6, 2.8, cz + z + 2.5, 'building');
    }
    this.spots.cobra = { x: cx, z: cz + 10 };
    this.spots.cobraEnemies = cover.map(([x, z]) => ({ x: cx + x + 3, z: cz + z - 2 }));
  }
  cell_freight(B, r, rng) {
    this.ground(B, r, 'asphalt', 8, C(0xa0a0a0));
    this.containers(B, { x0: r.x0 + 2, z0: r.z0 + 2, x1: r.x1 - 20, z1: r.z1 - 2 }, rng);
    const cx = r.x1 - 10, cz = (r.z0 + r.z1) / 2;
    // gantry crane
    for (const dz of [-14, 14]) {
      B.batch.box('paint', cx - 6, LOT_Y, cz + dz - 0.6, cx - 5, LOT_Y + 22, cz + dz + 0.6, { color: C(0xf1c40f) });
      B.batch.box('paint', cx + 5, LOT_Y, cz + dz - 0.6, cx + 6, LOT_Y + 22, cz + dz + 0.6, { color: C(0xf1c40f) });
      this.physics.addBox(cx - 6, 0, cz + dz - 0.6, cx - 5, 22, cz + dz + 0.6, 'prop');
      this.physics.addBox(cx + 5, 0, cz + dz - 0.6, cx + 6, 22, cz + dz + 0.6, 'prop');
    }
    B.batch.box('paint', cx - 6, LOT_Y + 22, cz - 15, cx + 6, LOT_Y + 23.5, cz + 15, { color: C(0xf1c40f), bottom: true });
    this.spots.freight = { x: cx, z: cz };
  }
  cell_arms(B, r, rng) {
    this.cell_midtown(B, { x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1 - 26 }, rng);
    const cx = (r.x0 + r.x1) / 2, z1 = r.z1;
    this.bld(B, cx - 12, z1 - 20, cx + 12, z1 - 4, LOT_Y, 6, 'brick', C(0x9a8f88), { parapet: true });
    const key = this.sign('arms', 'ARMS DEPOT', { bg: '#111', fg: '#ff9f1a', border: '#ff9f1a', w: 512, h: 128 }, 1.5);
    B.detail.quad(key, [[cx - 8, LOT_Y + 3.8, z1 - 3.95], [cx + 8, LOT_Y + 3.8, z1 - 3.95], [cx + 8, LOT_Y + 5.8, z1 - 3.95], [cx - 8, LOT_Y + 5.8, z1 - 3.95]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    this.spots.arms = { x: cx, z: z1 - 1.5 };
    this.poi('arms', cx, z1 - 2, 'Arms Depot');
  }
  cell_safehouse(B, r, rng) {
    this.cell_residential(B, { x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1 - 28 }, rng, 0, 0, true);
    const cx = (r.x0 + r.x1) / 2, z1 = r.z1;
    this.bld(B, cx - 12, z1 - 24, cx + 8, z1 - 10, LOT_Y, 3.6, 'stucco', C(0xffffff), { kind: 'house' });
    this.bld(B, cx - 10, z1 - 23, cx + 6, z1 - 12, LOT_Y + 3.6, 3.2, 'glassDark', WHITE, { footprint: false });
    B.batch.flat('asphalt', cx + 8, z1 - 24, cx + 14, z1, LOT_Y + 0.02, 4, C(0xaaaaaa));
    this.spots.safehouse = { x: cx - 2, z: z1 - 6, heading: 0 };
    this.spots.safehouseCar = { x: cx + 11, z: z1 - 6, heading: 0 };
    this.poi('safehouse', cx, z1 - 8, 'Safehouse');
  }
  cell_taxi(B, r, rng) {
    this.ground(B, r, 'parking', 12);
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, r.x0 + 2, r.z0 + 2, cx + 6, cz - 14, LOT_Y, 7, 'brick', C(0xf7dc6f), { parapet: true });
    const key = this.sign('taxi', 'SOLANA CAB CO.', { bg: '#f4d03f', fg: '#111', w: 512, h: 128 }, 1.2);
    B.detail.quad(key, [[cx - 20, LOT_Y + 4, cz - 13.9], [cx - 4, LOT_Y + 4, cz - 13.9], [cx - 4, LOT_Y + 6.5, cz - 13.9], [cx - 20, LOT_Y + 6.5, cz - 13.9]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (let k = 0; k < 6; k++) this.park(B, r.x0 + 8 + k * 4, cz + 10, 0, 'taxi');
    this.spots.taxi = { x: cx, z: cz };
    this.poi('taxi', cx, cz, 'Solana Cab Co.');
  }
  cell_mansion(B, r, rng) {
    this.ground(B, r, 'grass', 6, C(0xc6d8a0));
    const w = r.x1 - r.x0, d = r.z1 - r.z0;
    this.mansion(B, r.x0, r.z0, w / 2, d, rng);
    this.mansion(B, r.x0 + w / 2, r.z0, w / 2, d, rng, true);
    this.spots.mansionCar = { x: r.x0 + w * 0.75 + 6, z: r.z1 - 8, heading: 0 };
  }
  cell_plaza(B, r, rng, ci, cj) {
    this.cell_park(B, r, rng);
    const cx = (r.x0 + r.x1) / 2;
    const ad = AD_COPY[0];
    const key = this.sign('screen', 'PORT SOLANA\nCITY OF ANGLES', { gradient: ['#ff2a6d', '#05d9e8'], w: 1024, h: 512 }, 2);
    B.detail.box('metal', cx - 9, LOT_Y, r.z0 + 2, cx + 9, LOT_Y + 1, r.z0 + 3, { color: C(0x333333) });
    B.detail.quad(key, [[cx - 9, LOT_Y + 3, r.z0 + 3.05], [cx + 9, LOT_Y + 3, r.z0 + 3.05], [cx + 9, LOT_Y + 12, r.z0 + 3.05], [cx - 9, LOT_Y + 12, r.z0 + 3.05]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    void ad; void ci; void cj;
  }
  cell_hotel(B, r, rng) {
    this.ground(B, r, 'sidewalk', 4, C(0xf0e6d2));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, cx - 14, cz - 30, cx + 6, cz + 24, LOT_Y, 64, 'stucco', C(0xffe8cc), { parapet: true });
    const key = this.sign('hotel', 'CORAL BAY RESORT', { gradient: ['#f7971e', '#ffd200'], fg: '#fff', w: 1024, h: 128 }, 1.5);
    this.signQuad(B, key, cx - 14.05, LOT_Y + 56, cz - 3, 42, 5, '-x');
    B.batch.flat('pool', cx + 10, cz - 20, cx + 22, cz + 10, LOT_Y + 0.05, 4);
    for (let k = 0; k < 5; k++) this.tree(B, cx + 24, cz - 24 + k * 9, rng, 'palm');
  }
  cell_observatoryLot(B, r, rng) {
    this.ground(B, r, 'grass', 6, C(0xc9d6a4));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, cx - 20, cz - 10, cx + 20, cz + 6, LOT_Y, 9, 'stucco', C(0xf2ede4), { parapet: true });
    B.batch.geometry('metal', new THREE.SphereGeometry(8, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.Matrix4().makeTranslation(cx, LOT_Y + 9, cz - 2), C(0xd0d4d8));
    for (const dx of [-14, 14]) B.batch.geometry('metal', new THREE.SphereGeometry(4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.Matrix4().makeTranslation(cx + dx, LOT_Y + 9, cz - 2), C(0xd0d4d8));
    this.poi('view', cx, cz, 'Griffin Observatory');
  }

  // ----------------------------------------------------------- airport
  extendAirportSlab(B, ci, cj, r) {
    // fill the gaps where internal roads were removed
    const x0 = r.x0 - 10, x1 = r.x1 + 10, z0 = r.z0 - 10, z1 = r.z1 + 10;
    if (!isAirportCell(ci - 1, cj) || !isAirportCell(ci + 1, cj) || !isAirportCell(ci, cj - 1) || !isAirportCell(ci, cj + 1)) {
      B.batch.box('sidewalk', Math.max(x0, r.x0 - (isAirportCell(ci - 1, cj) ? 10 : 0)), 0, Math.max(z0, r.z0 - (isAirportCell(ci, cj - 1) ? 10 : 0)),
        Math.min(x1, r.x1 + (isAirportCell(ci + 1, cj) ? 10 : 0)), LOT_Y, Math.min(z1, r.z1 + (isAirportCell(ci, cj + 1) ? 10 : 0)), { su: 4, top: false, color: C(0xd9d4c8) });
    }
    B.batch.flat('grass', x0, z0, x1, z1, LOT_Y - 0.002, 6, C(0xc9c49a));
  }
  buildAirport(B) {
    const A = AIRPORT;
    const y = LOT_Y + 0.02;
    B.batch.flat('asphalt', A.runwayX0, A.runwayZ - 22, A.runwayX1, A.runwayZ + 22, y, 8, C(0x8a8a8a));
    for (let x = A.runwayX0 + 30; x < A.runwayX1 - 30; x += 30) B.batch.flat('marking', x, A.runwayZ - 0.5, x + 15, A.runwayZ + 0.5, y + 0.01, 4);
    for (const xe of [A.runwayX0 + 6, A.runwayX1 - 26]) for (let k = -18; k <= 18; k += 3) B.batch.flat('marking', xe, A.runwayZ + k - 0.6, xe + 20, A.runwayZ + k + 0.6, y + 0.01, 4);
    B.batch.flat('marking', A.runwayX0, A.runwayZ - 21, A.runwayX1, A.runwayZ - 20.4, y + 0.01, 4);
    B.batch.flat('marking', A.runwayX0, A.runwayZ + 20.4, A.runwayX1, A.runwayZ + 21, y + 0.01, 4);
    B.batch.flat('asphalt', 620, 840, 1030, 860, y, 8, C(0x909090));
    for (const x of [640, 840, 1010]) B.batch.flat('asphalt', x - 10, A.runwayZ + 22, x + 10, 840, y, 8, C(0x909090));
    B.batch.flat('concrete', 610, 880, 1046, 960, y, 8, C(0xbdbab2));
    for (let x = 620; x < 1040; x += 2) {
      if (x % 40 < 2) B.batch.flat('markingYellow', x, 860, x + 0.3, 960, y + 0.01, 4);
    }
    // terminal
    this.bld(B, 640, 965, 900, 1040, LOT_Y, 18, 'glassBlue', WHITE, { parapet: true, kind: 'special' });
    this.bld(B, 680, 975, 860, 1030, LOT_Y + 18, 6, 'concrete', C(0xe8e8e8), { footprint: false });
    const key = this.sign('psx', 'PORT SOLANA INTERNATIONAL  PSX', { bg: '#0d1b2a', fg: '#e0e6ff', w: 1024, h: 96 }, 1.6);
    this.signQuad(B, key, 770, LOT_Y + 14, 964.9, 60, 3, '-z');
    // control tower
    B.batch.geometry('concrete', new THREE.CylinderGeometry(3, 4, 42, 16).translate(0, 21, 0), new THREE.Matrix4().makeTranslation(940, LOT_Y, 990), C(0xe6e2da));
    B.batch.geometry('glass', new THREE.CylinderGeometry(7, 5.5, 6, 16).translate(0, 45, 0), new THREE.Matrix4().makeTranslation(940, LOT_Y, 990));
    B.batch.geometry('concrete', new THREE.CylinderGeometry(7.5, 7.5, 1, 16).translate(0, 48.5, 0), new THREE.Matrix4().makeTranslation(940, LOT_Y, 990), C(0xffffff));
    this.physics.addBox(936, 0, 986, 944, 49, 994, 'building');
    this.footprints.push([934, 984, 946, 996, 'special', 49]);
    // hangars
    for (const hx of [960, 1005]) {
      this.bld(B, hx, 880, hx + 38, 925, LOT_Y, 14, 'industrial', C(0xd5d8dc), { kind: 'ind' });
    }
    // helipad
    B.batch.flat(this.sign('helipad', 'H', { bg: '#3d4146', fg: '#f5c400', border: '#f5c400', w: 256, h: 256, size: 170 }, 0.3), 616, 896, 640, 920, y + 0.02, 24);
    B.batch.flat(this.sign('helipad', 'H', { bg: '#3d4146', fg: '#f5c400', border: '#f5c400', w: 256, h: 256, size: 170 }, 0.3), 616, 926, 640, 950, y + 0.02, 24);
    this.spots.airportHeli = { x: 628, z: 908, heading: Math.PI / 2 };
    this.spots.airportPlane = { x: 700, z: 915, heading: Math.PI / 2 };
    this.spots.airportJet = { x: 780, z: 915, heading: Math.PI / 2 };
    this.spots.runwayStart = { x: A.runwayX0 + 30, z: A.runwayZ, heading: Math.PI / 2 };
    this.poi('airport', 770, 990, 'Port Solana International');
    // static airliner at the gate
    const air = new MeshBatch();
    const white = C(0xf4f4f4), blue = C(0x1b4f9c);
    air.geometry('white', new THREE.CylinderGeometry(2.6, 2.6, 36, 16).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(0, 5, 0), white);
    air.geometry('white', new THREE.SphereGeometry(2.6, 16, 10).scale(2, 1, 1), new THREE.Matrix4().makeTranslation(18, 5, 0), white);
    air.geometry('white', new THREE.ConeGeometry(2.6, 8, 16).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(-22, 5.5, 0), white);
    air.box('white', -4, 4, -18, 4, 4.5, 18, { color: white });
    air.box('white', -24, 6, -0.3, -18, 14, 0.3, { color: blue });
    air.box('white', -24, 6, -6, -20, 6.4, 6, { color: white });
    for (const s of [-1, 1]) air.geometry('white', new THREE.CylinderGeometry(1.2, 1.2, 4, 12).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(1, 3, s * 7), C(0xbbbbbb));
    air.box('white', -18, 4.2, -2.62, 18, 5.6, 2.62, { color: blue, top: false });
    const am = air.build((k) => this.mat(k));
    am.position.set(860, LOT_Y, 935);
    am.rotation.y = Math.PI / 2;
    am.traverse((o) => { o.matrixAutoUpdate = true; });
    this.root.add(am);
    this.physics.addBox(856, 0, 913, 864, 9, 957, 'building');
  }
}

export { SPECIAL };
