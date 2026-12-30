// Solana River: a canal that runs west-east through block row 5 to the sound.
// Raised bridges carry every north-south street over it, concrete quay walls
// line both banks, wooden docks hold moored boats, and a few boats cruise the
// channel on their own. The water itself is the ocean plane showing through the
// carved terrain (see Terrain.js / Layout.js).

import * as THREE from 'three';
import { RIVER, LOT_Y, N_LINES, lineX, roadWidthX, WATER_LEVEL, bridgeDeckHeight } from './Layout.js';
import { MeshBatch } from './MeshBatch.js';
import { PropSet } from './Props.js';
import { RNG, clamp } from '../engine/MathUtils.js';

const C = (h) => new THREE.Color(h);
const CONC = 0xcfcac0, DARK = 0x8f8a80, WOOD = 0x8a6a45;

export function buildRiver(city) {
  const { physics } = city;
  const b = new MeshBatch();
  const props = new PropSet();
  const rng = new RNG(4242);
  const root = new THREE.Group();
  root.name = 'river';
  const zn = RIVER.z - RIVER.hw, zs = RIVER.z + RIVER.hw;
  const bridgeHalf = (i) => roadWidthX(i) / 2 + 4.5;

  // ------------------------------------------------------------ bridges
  for (let i = 0; i < N_LINES - 1; i++) {
    const cx = lineX(i), w = roadWidthX(i), hd = bridgeHalf(i);
    const zA = RIVER.z - RIVER.rampTo, zB = RIVER.z + RIVER.rampTo;
    physics.addSurface(cx - hd, zA, cx + hd, zB, (x, z) => bridgeDeckHeight(z - RIVER.z) + 0.02, 'bridge');
    for (let z0 = zA; z0 < zB - 0.01; z0 += 4) {
      const z1 = z0 + 4;
      const y0 = bridgeDeckHeight(z0 - RIVER.z), y1 = bridgeDeckHeight(z1 - RIVER.z);
      const flat = Math.abs((z0 + z1) / 2 - RIVER.z) < RIVER.hw + 2;
      // road surface (z1 first: matches the street quads in City.js)
      b.quad('road' + w, [[cx - w / 2, y1 + 0.03, z1], [cx + w / 2, y1 + 0.03, z1], [cx + w / 2, y0 + 0.03, z0], [cx - w / 2, y0 + 0.03, z0]], [0, 1, 0],
        [[0, z1 / 24], [1, z1 / 24], [1, z0 / 24], [0, z0 / 24]]);
      // sidewalks
      for (const s of [-1, 1]) {
        const xa = cx + s * w / 2, xb = cx + s * hd;
        const lo = Math.min(xa, xb), hi = Math.max(xa, xb);
        b.quad('sidewalk', [[lo, y1 + 0.15, z1], [hi, y1 + 0.15, z1], [hi, y0 + 0.15, z0], [lo, y0 + 0.15, z0]], [0, 1, 0],
          [[0, z1 / 4], [1, z1 / 4], [1, z0 / 4], [0, z0 / 4]], C(0xe6e2da));
      }
      // underside
      b.quad('concrete', [[cx - hd, y0 - 0.9, z0], [cx + hd, y0 - 0.9, z0], [cx + hd, y1 - 0.9, z1], [cx - hd, y1 - 0.9, z1]], [0, -1, 0],
        [[0, 0], [1, 0], [1, 1], [0, 1]], C(DARK));
      // girder faces + rails
      const bot0 = flat ? y0 - 0.9 : 0, bot1 = flat ? y1 - 0.9 : 0;
      b.quad('concrete', [[cx + hd, bot0, z0], [cx + hd, bot1, z1], [cx + hd, y1 + 0.15, z1], [cx + hd, y0 + 0.15, z0]], [1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], C(CONC));
      b.quad('concrete', [[cx - hd, bot1, z1], [cx - hd, bot0, z0], [cx - hd, y0 + 0.15, z0], [cx - hd, y1 + 0.15, z1]], [-1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], C(CONC));
      for (const s of [-1, 1]) {
        const xo = cx + s * hd, xi = cx + s * (hd - 0.35);
        const lo = Math.min(xo, xi), hi = Math.max(xo, xi);
        b.quad('concrete', [[lo, y1 + 1.2, z1], [hi, y1 + 1.2, z1], [hi, y0 + 1.2, z0], [lo, y0 + 1.2, z0]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], C(0xe2ddd2));
        const face = s > 0 ? xi : xi;
        b.quad('concrete', s > 0
          ? [[face, y0 + 0.15, z0], [face, y1 + 0.15, z1], [face, y1 + 1.2, z1], [face, y0 + 1.2, z0]]
          : [[face, y1 + 0.15, z1], [face, y0 + 0.15, z0], [face, y0 + 1.2, z0], [face, y1 + 1.2, z1]],
        [-s, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], C(CONC));
        physics.addBox(lo, Math.min(y0, y1) - 0.3, z0, hi, Math.max(y0, y1) + 1.2, z1, 'rail');
      }
    }
    // lamps over the river
    for (const dz of [-12, 12]) for (const s of [-1, 1]) {
      const x = cx + s * (hd - 0.9), z = RIVER.z + dz, y = RIVER.deck + 0.15;
      props.add('lampPole', x, y, z, s > 0 ? Math.PI : 0);
      props.add('lampHead', x, y, z, s > 0 ? Math.PI : 0);
    }
  }

  // ------------------------------------------------------------ docks (gaps in the wall)
  const docks = [
    { ci: 1, side: 'n', f: 0.5 }, { ci: 4, side: 's', f: 0.5 }, { ci: 7, side: 'n', f: 0.5 }, { ci: 10, side: 's', f: 0.5 },
    { ci: 13, side: 'n', f: 0.5 }, { ci: 16, side: 's', f: 0.5 }, { ci: 18, side: 'n', f: 0.45 },
  ];
  const dockAt = (ci, side) => docks.find((d) => d.ci === ci && d.side === side);

  // ------------------------------------------------------------ quay walls + promenade
  for (let ci = 0; ci < N_LINES - 1; ci++) {
    const xa = lineX(ci) + bridgeHalf(ci);
    const xb = ci === N_LINES - 2 ? RIVER.x1 : lineX(ci + 1) - bridgeHalf(ci + 1);
    for (const side of ['n', 's']) {
      const dock = dockAt(ci, side);
      const zw = side === 'n' ? zn : zs;
      const segs = [];
      if (dock) {
        const dx = xa + (xb - xa) * dock.f;
        segs.push([xa, dx - 5.5], [dx + 5.5, xb]);
        buildDock(dx, side, zw);
      } else segs.push([xa, xb]);
      for (const [x0, x1] of segs) {
        const z0 = side === 'n' ? zw - 0.6 : zw, z1 = side === 'n' ? zw : zw + 0.6;
        b.box('concrete', x0, RIVER.bed, z0, x1, LOT_Y + 0.8, z1, { color: C(CONC) });
        b.box('concrete', x0, LOT_Y + 0.8, z0 - (side === 'n' ? 0.1 : 0), x1, LOT_Y + 0.95, z1 + (side === 'n' ? 0 : 0.1), { color: C(0xe8e3d8) });
        physics.addBox(x0, RIVER.bed, z0, x1, LOT_Y + 0.8, z1, 'quay');
      }
      // trees, lamps and benches
      const sgn = side === 'n' ? -1 : 1;
      for (let x = xa + 12; x < xb - 6; x += 24) {
        if (dock && Math.abs(x - (xa + (xb - xa) * dock.f)) < 9) continue;
        const k = Math.round((x - xa) / 24);
        const treeZ = zw + sgn * 6, lampZ = zw + sgn * 2.2;
        if (k % 2 === 0) {
          const yaw = rng.range(0, 6.28), sc = rng.range(0.85, 1.2);
          const palm = rng.chance(0.55);
          props.add(palm ? 'palmTrunk' : 'treeTrunk', x, LOT_Y, treeZ, yaw, sc);
          props.add(palm ? 'palmCrown' : 'treeCrown', x, LOT_Y, treeZ, yaw, sc);
          physics.addBox(x - 0.3, 0, treeZ - 0.3, x + 0.3, 7, treeZ + 0.3, 'prop');
        } else {
          props.add('bench', x, LOT_Y, zw + sgn * 3.4, side === 'n' ? 0 : Math.PI);
        }
        props.add('lampPole', x + 12, LOT_Y, lampZ, side === 'n' ? Math.PI / 2 : -Math.PI / 2);
        props.add('lampHead', x + 12, LOT_Y, lampZ, side === 'n' ? Math.PI / 2 : -Math.PI / 2);
        props.add('lightPool', x + 12, 0, lampZ, side === 'n' ? Math.PI / 2 : -Math.PI / 2);
        physics.addBox(x + 11.8, 0, lampZ - 0.2, x + 12.2, 8, lampZ + 0.2, 'prop');
      }
    }
  }

  // east end wall and a short breakwater step
  b.box('concrete', RIVER.x1 - 0.8, RIVER.bed, zn, RIVER.x1, LOT_Y + 0.8, zs, { color: C(CONC) });
  physics.addBox(RIVER.x1 - 0.8, RIVER.bed, zn, RIVER.x1, LOT_Y + 0.8, zs, 'quay');

  function buildDock(dx, side, zw) {
    const dir = side === 'n' ? 1 : -1;           // pier extends into the river
    const len = 8.5, w = 3.2;
    const zA = dir > 0 ? zw - 0.6 : zw + 0.6 - len, zB = dir > 0 ? zw - 0.6 + len : zw + 0.6;
    const y = 0.35;
    b.box('concrete', dx - w / 2, y - 0.25, zA, dx + w / 2, y, zB, { color: C(WOOD), su: 2, sv: 2 });
    physics.addSurface(dx - w / 2, zA, dx + w / 2, zB, () => y + 0.02, 'dock');
    physics.addBox(dx - w / 2, RIVER.bed, zA, dx + w / 2, y - 0.1, zB, 'quay');
    for (const sx of [-1, 1]) for (let t = 0; t <= len; t += len / 3) {
      const pz = dir > 0 ? zw + t - 0.4 : zw - t + 0.4;
      b.geometry('concrete', new THREE.CylinderGeometry(0.16, 0.16, 4.6, 6).translate(0, -1.9, 0), new THREE.Matrix4().makeTranslation(dx + sx * (w / 2 - 0.15), 0, pz), C(0x5b4630));
    }
    // mooring bollards
    for (const sx of [-1, 1]) {
      b.box('concrete', dx + sx * (w / 2 - 0.2) - 0.12, y, (dir > 0 ? zB - 0.5 : zA + 0.5) - 0.12, dx + sx * (w / 2 - 0.2) + 0.12, y + 0.35, (dir > 0 ? zB - 0.5 : zA + 0.5) + 0.12, { color: C(0x333333) });
    }
    // moored boats either side
    const bz = dir > 0 ? zA + 4.4 : zB - 4.4;
    city.aircraftSpots.push({ type: 'boat', x: dx + w / 2 + 2.0, z: bz, heading: dir > 0 ? 0 : Math.PI, y: WATER_LEVEL - 0.15 });
    city.aircraftSpots.push({ type: 'speedboat', x: dx - w / 2 - 1.8, z: bz, heading: dir > 0 ? 0 : Math.PI, y: WATER_LEVEL - 0.15 });
    city.poi('boat', dx, zw + dir * 4, 'Riverside Dock');
  }

  // ------------------------------------------------------------ mesh build
  const main = b.build((k) => city.mat(k));
  const p = props.build(city.protos);
  root.add(main, p.group);
  city.poi('river', 200, RIVER.z, 'Solana River');
  city.spots.river = { x: 200, z: zn - 10 };
  return root;
}

// Boats that patrol the channel in two lanes and turn around at both ends.
export class RiverTraffic {
  constructor(game) {
    this.game = game;
    this.boats = [];
    this.t = 0;
    this.max = 5;
  }

  spawn(x, east) {
    const g = this.game;
    const type = Math.random() < 0.5 ? 'boat' : 'speedboat';
    const z = RIVER.z + (east ? 6 : -6);
    const v = g.vehicles.spawn(type, x, z, east ? Math.PI / 2 : -Math.PI / 2, { mode: 'remote', driver: 'npc' });
    v.keep = true;
    v.engineOn = true;
    v.cruise = (type === 'boat' ? 6 : 9) + Math.random() * 2;
    v.turning = 0;
    v.east = east;
    this.boats.push(v);
    return v;
  }

  update(dt) {
    const g = this.game, p = g.player.vehicle ? g.player.vehicle.pos : g.player.position;
    const nearRiver = Math.abs(p.z - RIVER.z) < 420 && p.x > RIVER.x0 - 200 && p.x < RIVER.x1 + 200;
    this.t -= dt;
    for (let i = this.boats.length - 1; i >= 0; i--) {
      const v = this.boats[i];
      if (!g.vehicles.list.includes(v) || v.destroyed) {
        if (g.vehicles.list.includes(v) && v.destroyed) { v.mode = 'physics'; v.keep = false; }
        this.boats.splice(i, 1);
        continue;
      }
      if (!nearRiver || Math.abs(v.pos.x - p.x) > 520) { g.vehicles.remove(v); this.boats.splice(i, 1); continue; }
      const sp = v.cruise;
      if (v.turning > 0) {
        v.heading += (sp / 6) * dt;
        v.turning -= (sp / 6) * dt;
        if (v.turning <= 0) { v.turning = 0; v.east = !v.east; v.heading = v.east ? Math.PI / 2 : -Math.PI / 2; v.pos.z = RIVER.z + (v.east ? 6 : -6); }
      } else {
        const lim = v.east ? RIVER.x1 - 14 : RIVER.x0 + 20;
        if (v.east ? v.pos.x > lim : v.pos.x < lim) v.turning = Math.PI;
      }
      v.vel.set(Math.sin(v.heading) * sp, 0, Math.cos(v.heading) * sp);
      v.pos.x += v.vel.x * dt; v.pos.z += v.vel.z * dt;
      v.pos.y = WATER_LEVEL - 0.15 + Math.sin(g.time * 1.7 + v.id) * 0.04;
      v.yawRate = v.turning > 0 ? sp / 6 : 0;
      v.pitch = clamp(sp * 0.006, 0, 0.1);
      v.roll = v.turning > 0 ? 0.1 : 0;
      v.steerAngle = 0;
      if (g.fx && sp > 4 && Math.random() < dt * 5) g.fx.emit('splash', v.pos.x - Math.sin(v.heading) * v.type.len * 0.4, WATER_LEVEL, v.pos.z - Math.cos(v.heading) * v.type.len * 0.4, { count: 2 });
    }
    if (nearRiver && this.t <= 0 && this.boats.length < this.max) {
      this.t = 3;
      const east = Math.random() < 0.5;
      const x = clamp(p.x + (Math.random() * 2 - 1) * 380, RIVER.x0 + 60, RIVER.x1 - 60);
      if (Math.hypot(x - p.x, RIVER.z - p.z) > 60 && !this.boats.some((q) => Math.abs(q.pos.x - x) < 40 && q.east === east)) this.spawn(x, east);
    }
  }
}
