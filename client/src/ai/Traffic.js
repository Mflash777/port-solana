// Ambient traffic: lane-following cars on the road graph with curved
// turns through intersections, traffic lights, car-following, lane changes,
// yielding to pedestrians/player, horns, density by district and pooling.

import * as THREE from 'three';
import { laneOffset, DENSITY, districtKind } from '../world/Layout.js';
import { TRAFFIC_MIX } from '../vehicles/VehicleTypes.js';
import { clamp, damp, rand, pick, wrapAngle } from '../engine/MathUtils.js';

const _q = [];

export class Traffic {
  constructor(game) {
    this.game = game;
    this.cars = [];
    this.spawnT = 0;
  }

  get max() { return Math.round(46 * this.game.settings.get('trafficDensity')); }

  spawnCar(edge, lane, s, type) {
    const g = this.game, roads = g.roads;
    const pos = roads.lanePos(edge, lane, edge.startTrim + s, { x: 0, z: 0 });
    if (g.vehicles.nearest(pos.x, pos.z, 9)) return null;
    const v = g.vehicles.spawn(type, pos.x, pos.z, Math.atan2(edge.dx, edge.dz), { mode: 'traffic', driver: 'npc' });
    v.engineOn = true;
    v.traffic = { edge, lane, s, speed: edge.limit * 0.8, off: laneOffset(edge.width, lane), mult: rand(0.82, 1.12), turn: null, blockedT: 0, hornT: 0, laneT: 0, panicT: 0 };
    this.cars.push(v);
    return v;
  }

  populate(dt) {
    const g = this.game;
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    this.spawnT = 0.12;
    const p = g.player.position;
    // cull
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const v = this.cars[i];
      if (v.mode !== 'traffic') { this.cars.splice(i, 1); continue; }
      const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
      if (d > 330) { this.cars.splice(i, 1); g.vehicles.remove(v); }
    }
    if (this.cars.length >= this.max) return;
    const roads = g.roads;
    const cam = g.gfx.camera;
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    let made = 0;
    for (let k = 0; k < 14 && made < 2 && this.cars.length < this.max; k++) {
      const e = pick(roads.edges);
      const mx = (e.a.x + e.b.x) / 2, mz = (e.a.z + e.b.z) / 2;
      const d = Math.hypot(mx - p.x, mz - p.z);
      if (d < 50 || d > 300) continue;
      // close spawns only out of view
      const dx = mx - cam.position.x, dz = mz - cam.position.z;
      if (d < 140 && (dx * fwd.x + dz * fwd.z) / (Math.hypot(dx, dz) || 1) > 0.3) continue;
      const kind = districtKind(mx, mz);
      if (Math.random() > (DENSITY[kind] || 0.4) + 0.15) continue;
      const lane = Math.floor(Math.random() * e.lanes);
      const s = rand(0, Math.max(1, e.laneLen - 4));
      if (this.spawnCar(e, lane, s, pick(TRAFFIC_MIX[kind] || TRAFFIC_MIX.residential))) made++;
    }
  }

  detach(v, panic) {
    const i = this.cars.indexOf(v);
    if (i >= 0) this.cars.splice(i, 1);
    v.traffic = null;
    v.mode = 'physics';
    v.controls.throttle = 0; v.controls.brake = 0.4; v.controls.steer = 0;
    if (panic && v.driver === 'npc') {
      v.driver = null;
      v.controls.brake = 0; v.controls.handbrake = true;
      const g = this.game;
      setTimeout(() => {
        if (v.destroyed || g.player.vehicle === v) return;
        const d = v.doorPos(new THREE.Vector3());
        const ped = g.peds.spawn('civ', d.x, d.z);
        if (ped) { ped.state = 'flee'; ped.timer = 12; ped.fleeFrom = { x: v.pos.x, z: v.pos.z }; }
      }, 900);
    }
  }

  panic(v) {
    if (v.traffic) v.traffic.panicT = 10;
  }

  update(dt) {
    const g = this.game;
    this.populate(dt);
    const roads = g.roads;
    const time = g.time;
    const peds = g.peds;
    const pl = g.player;
    const vgrid = g.vehicles.grid;
    for (const v of this.cars) {
      const tr = v.traffic;
      if (!tr || v.mode !== 'traffic') continue;
      const e = tr.edge;
      const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
      // --- desired speed
      let desired = e.limit * tr.mult * (tr.panicT > 0 ? 1.5 : 1);
      tr.panicT -= dt;
      if (!tr.turn && e.b.signal && tr.panicT <= 0) {
        const dEnd = e.laneLen - tr.s;
        const st = roads.light(e.b, e.axis, time);
        if ((st === 'r' || (st === 'y' && dEnd > 10)) && dEnd > -0.5 && dEnd < 45) desired = Math.min(desired, Math.max(0, dEnd - 1.5) * 0.55);
      }
      // --- look ahead
      let gap = 1e9, byPlayer = false;
      vgrid.query(v.pos.x + fx * 12, v.pos.z + fz * 12, 16, _q);
      for (const o of _q) {
        if (o === v) continue;
        const dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z;
        const f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx);
        if (f > 0 && f < 28 && l < 2.3) {
          const gg = f - (o.type.len + v.type.len) / 2;
          if (gg < gap) { gap = gg; byPlayer = o === pl.vehicle; }
        }
      }
      peds.grid.query(v.pos.x + fx * 8, v.pos.z + fz * 8, 10, _q);
      for (const p of _q) {
        if (p.state === 'dead') continue;
        const dx = p.x - v.pos.x, dz = p.z - v.pos.z;
        const f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx);
        if (f > 0 && f < 16 && l < 1.9) gap = Math.min(gap, f - v.type.len / 2 - 1.5);
      }
      if (!pl.vehicle && pl.alive) {
        const dx = pl.position.x - v.pos.x, dz = pl.position.z - v.pos.z;
        const f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx);
        if (f > 0 && f < 16 && l < 1.9) { gap = Math.min(gap, f - v.type.len / 2 - 1.5); byPlayer = true; }
      }
      if (gap < 1e8) desired = Math.min(desired, Math.max(0, gap - 2.5) * 0.9);
      const acc = desired > tr.speed ? 2.6 : 8;
      tr.speed = Math.max(0, tr.speed + clamp(desired - tr.speed, -acc * dt, acc * dt));
      // honk / lane change
      if (gap < 12 && tr.speed < 1) {
        tr.blockedT += dt;
        if (byPlayer && tr.blockedT > 2.5 && (tr.hornT -= dt) < 0) { tr.hornT = rand(3, 6); g.audio && g.audio.horn(v); }
        if (!tr.turn && e.lanes > 1 && tr.blockedT > 2 && !byPlayer) this.tryLaneChange(v, tr);
      } else tr.blockedT = 0;

      // --- move
      let heading;
      if (tr.turn) {
        const T = tr.turn;
        T.t += (tr.speed * dt) / T.len;
        const t = Math.min(1, T.t), u = 1 - t;
        const x = u * u * T.p0.x + 2 * u * t * T.p1.x + t * t * T.p2.x;
        const z = u * u * T.p0.z + 2 * u * t * T.p1.z + t * t * T.p2.z;
        const tx = 2 * u * (T.p1.x - T.p0.x) + 2 * t * (T.p2.x - T.p1.x), tz = 2 * u * (T.p1.z - T.p0.z) + 2 * t * (T.p2.z - T.p1.z);
        v.pos.x = x; v.pos.z = z;
        heading = Math.atan2(tx, tz);
        if (T.t >= 1) {
          tr.edge = T.next; tr.lane = T.lane; tr.s = 0; tr.off = laneOffset(T.next.width, T.lane); tr.turn = null;
        }
      } else {
        tr.s += tr.speed * dt;
        const want = laneOffset(e.width, tr.lane);
        const prevOff = tr.off;
        tr.off = damp(tr.off, want, 1.6, dt);
        const sAlong = e.startTrim + tr.s;
        v.pos.x = e.a.x + e.dx * sAlong + e.rx * tr.off;
        v.pos.z = e.a.z + e.dz * sAlong + e.rz * tr.off;
        heading = Math.atan2(e.dx, e.dz) - Math.atan2((tr.off - prevOff) / Math.max(dt, 1e-3), Math.max(tr.speed, 1)) ;
        if (tr.s >= e.laneLen) this.startTurn(v, tr);
      }
      v.heading = v.heading + wrapAngle(heading - v.heading) * Math.min(1, dt * 12);
      v.pos.y = g.physics.groundHeight(v.pos.x, v.pos.z, v.pos.y + 0.5, 0.6);
      v.vel.set(Math.sin(v.heading) * tr.speed, 0, Math.cos(v.heading) * tr.speed);
      v.controls.brake = desired < tr.speed - 0.5 ? 1 : 0;
      v.yawRate = 0;
    }
  }

  tryLaneChange(v, tr) {
    const e = tr.edge;
    const other = tr.lane === 0 ? 1 : tr.lane - 1;
    if (other >= e.lanes) return;
    const off = laneOffset(e.width, other);
    const sAlong = e.startTrim + tr.s;
    const x = e.a.x + e.dx * sAlong + e.rx * off, z = e.a.z + e.dz * sAlong + e.rz * off;
    for (const o of this.game.vehicles.list) {
      if (o !== v && Math.abs(o.pos.x - x) < 9 && Math.abs(o.pos.z - z) < 9) return;
    }
    tr.lane = other;
    tr.blockedT = 0;
  }

  startTurn(v, tr) {
    const e = tr.edge, roads = this.game.roads;
    let opts = e.b.out.filter((n) => n.b !== e.a);
    if (!opts.length) opts = e.b.out;
    // prefer going straight
    let next = pick(opts);
    const straight = opts.find((n) => n.dx === e.dx && n.dz === e.dz);
    if (straight && Math.random() < 0.55) next = straight;
    const cross = e.dx * next.dz - e.dz * next.dx; // >0 => left turn (towards +X when heading +Z)
    let lane = Math.min(tr.lane, next.lanes - 1);
    if (Math.abs(cross) > 0.5) lane = cross < 0 ? 0 : next.lanes - 1; // right turns into the kerb lane
    const p0 = { x: v.pos.x, z: v.pos.z };
    const p2 = roads.lanePos(next, lane, next.startTrim, { x: 0, z: 0 });
    let p1;
    if (Math.abs(cross) < 0.5) p1 = { x: (p0.x + p2.x) / 2, z: (p0.z + p2.z) / 2 };
    else {
      const k = (p2.x - p0.x) * e.dx + (p2.z - p0.z) * e.dz;
      p1 = { x: p0.x + e.dx * k, z: p0.z + e.dz * k };
    }
    const len = Math.hypot(p1.x - p0.x, p1.z - p0.z) + Math.hypot(p2.x - p1.x, p2.z - p1.z);
    tr.turn = { p0, p1, p2, len: Math.max(1, len * 0.92), t: 0, next, lane };
  }
}
