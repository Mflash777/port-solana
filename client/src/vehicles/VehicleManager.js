// Owns every vehicle: pooled spawning, per-frame simulation, vehicle-vehicle
// impulses, vehicle-pedestrian/player hits, parked cars around the player and
// the player's real headlights.

import * as THREE from 'three';
import { Vehicle } from './Vehicle.js';
import { VEHICLE_TYPES, PARKED_MIX } from './VehicleTypes.js';
import { vehicleSharedMaterials } from './VehicleModels.js';
import { DynamicGrid } from '../engine/SpatialHash.js';
import { pick, clamp } from '../engine/MathUtils.js';

export class VehicleManager {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.pool = new Map();
    this.grid = new DynamicGrid(16);
    this._q = [];
    this.parkedActive = new Map(); // spot -> vehicle
    this.parkTimer = 0;
    // player headlights
    // Lights stay in the scene permanently: adding/removing lights at runtime
    // forces every material to recompile (huge stalls / GPU resets).
    this.spots = [];
    for (let i = 0; i < 2; i++) {
      const l = new THREE.SpotLight(0xfff1d8, 0, 70, 0.5, 0.45, 1.4);
      game.scene.add(l, l.target);
      this.spots.push(l);
    }
    this.spotOwner = null;
  }

  spawn(typeKey, x, z, heading = 0, opts = {}) {
    let v = null;
    const pool = this.pool.get(typeKey);
    if (pool && pool.length && opts.color === undefined) {
      v = pool.pop();
      this.game.scene.add(v.mesh);
      this.reset(v);
    } else v = new Vehicle(this.game, typeKey, opts.color);
    v.mode = opts.mode || 'parked';
    v.driver = opts.driver || null;
    v.place(x, z, heading, opts.y);
    this.list.push(v);
    return v;
  }

  reset(v) {
    v.health = 1000; v.destroyed = false; v.exploded = false; v.burn = 0; v.burnOut = undefined; v.inWater = 0;
    v.vel.set(0, 0, 0); v.yawRate = 0; v.engineOn = false; v.siren = false; v.controls.throttle = 0; v.controls.brake = 0;
    v.controls.steer = 0; v.controls.handbrake = false; v.missionTag = null; v.traffic = null; v.ai = null; v.lastAttacker = null;
    v.airSpeed = 0; v.throttleLevel = 0; v.airPitch = 0; v.airRoll = 0; v.rotor = 0; v.sink = 0; v.onGround = true;
    v.pitch = 0; v.roll = 0; v.sp = 0; v.sr = 0; v.spv = 0; v.srv = 0; v.police = null; v.parkSpot = null;
  }

  remove(v) {
    const i = this.list.indexOf(v);
    if (i < 0) return;
    this.list.splice(i, 1);
    if (this.spotOwner === v) this.detachLights();
    if (v.parkSpot) { this.parkedActive.delete(v.parkSpot); v.parkSpot = null; }
    this.game.scene.remove(v.mesh);
    if (v.destroyed || v.deformed) { return; } // do not recycle wrecks
    if (!this.pool.has(v.typeKey)) this.pool.set(v.typeKey, []);
    const p = this.pool.get(v.typeKey);
    if (p.length < 8) p.push(v);
  }

  attachLights(v) { this.spotOwner = v; }
  detachLights() {
    this.spotOwner = null;
    for (const l of this.spots) l.intensity = 0;
  }
  placeLights(v, on) {
    const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
    const f = v.type.len / 2;
    this.spots.forEach((l, i) => {
      const side = i === 0 ? 0.6 : -0.6;
      const x = v.pos.x + sh * f + ch * side, z = v.pos.z + ch * f - sh * side;
      l.position.set(x, v.pos.y + 0.8, z);
      l.target.position.set(x + sh * 20, v.pos.y, z + ch * 20);
      l.intensity = on ? 90 : 0;
    });
  }

  nearest(x, z, r, filter) {
    let best = null, bd = r * r;
    for (const v of this.list) {
      const d = (v.pos.x - x) ** 2 + (v.pos.z - z) ** 2;
      if (d < bd && (!filter || filter(v))) { bd = d; best = v; }
    }
    return best;
  }

  update(dt) {
    const g = this.game;
    const { headMat } = vehicleSharedMaterials();
    headMat.emissiveIntensity = 0.5 + g.env.night * 4;
    for (const v of this.list) v.update(dt);
    this.collide(dt);
    for (const v of this.list) v.syncMesh(dt);
    // player's real headlights
    const pv = g.player.vehicle;
    if (pv && !pv.destroyed && !pv.isAir) {
      this.spotOwner = pv;
      this.placeLights(pv, g.env.night > 0.25 || pv.lights);
    } else if (this.spotOwner || this.spots[0].intensity) this.detachLights();
    this.parkTimer -= dt;
    if (this.parkTimer <= 0) { this.parkTimer = 1; this.manageParked(); this.manageAircraft(); this.cull(); }
  }

  cull() {
    const p = this.game.player.position;
    for (const v of [...this.list]) {
      if (v === this.game.player.vehicle || v.missionTag || v.mode === 'traffic' || v.mode === 'remote' || v.police) continue;
      if (v.keep) continue;
      const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
      if (d > (v.destroyed ? 260 : 380)) this.remove(v);
    }
  }

  manageParked() {
    const g = this.game, p = g.player.position;
    const density = g.settings.get('trafficDensity');
    const spots = g.city.parking;
    let count = 0;
    for (const s of spots) {
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      const active = this.parkedActive.get(s);
      if (d < 170 && !active) {
        if (s.empty === undefined) s.empty = Math.random() > 0.55 * density + (s.kind === 'police' || s.kind === 'taxi' ? 0.4 : 0);
        if (s.empty || count > 40) continue;
        if (this.nearest(s.x, s.z, 4)) continue;
        const type = pick(PARKED_MIX[s.kind] || PARKED_MIX.any);
        const v = this.spawn(type, s.x, s.z, s.heading, { y: s.y });
        v.parkSpot = s;
        this.parkedActive.set(s, v);
        count++;
      } else if (active && d > 230) {
        if (active !== g.player.vehicle && active.mode === 'parked' && !active.missionTag) {
          this.remove(active);
          s.empty = undefined;
        } else this.parkedActive.delete(s);
      }
      if (active && active.mode !== 'parked') { this.parkedActive.delete(s); active.parkSpot = null; }
    }
  }

  // Keep flyable aircraft parked at airports, helipads and the military base.
  manageAircraft() {
    const g = this.game, p = g.player.position;
    for (const s of g.city.aircraftSpots) {
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      const v = s.v;
      const present = v && this.list.includes(v) && !v.destroyed && Math.hypot(v.pos.x - s.x, v.pos.z - s.z) < 6;
      if (v && !present && v !== g.player.vehicle && (!this.list.includes(v) || d > 250)) {
        if (this.list.includes(v) && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) > 250) this.remove(v);
        else v.keep = false;
        s.v = null;
      }
      if (!s.v && d < 500 && d > (s.y > 10 ? 0 : 30)) {
        if (this.nearest(s.x, s.z, 6)) continue;
        const nv = this.spawn(s.type, s.x, s.z, s.heading || 0, { y: s.y });
        nv.keep = true;
        s.v = nv;
      } else if (s.v && present && d > 650 && s.v.mode === 'parked') {
        this.remove(s.v);
        s.v = null;
      }
    }
  }

  collide() {
    const g = this.game;
    const grid = this.grid;
    grid.clear();
    for (const v of this.list) grid.insert(v, v.pos.x, v.pos.z);
    const q = this._q;
    for (const a of this.list) {
      if (a.mode === 'parked' && a.speed < 0.1) continue;
      grid.query(a.pos.x, a.pos.z, 14, q);
      for (const b of q) {
        if (b === a || (b.id < a.id && !(b.mode === 'parked' && b.speed < 0.1))) continue;
        if (Math.abs(a.pos.y - b.pos.y) > 3) continue;
        const dx0 = b.pos.x - a.pos.x, dz0 = b.pos.z - a.pos.z;
        if (dx0 * dx0 + dz0 * dz0 > (a.boundR + b.boundR) ** 2) continue;
        this.pair(a, b);
      }
    }
    // pedestrians & player on foot
    const peds = g.peds;
    for (const v of this.list) {
      const sp = v.speed;
      if (sp < 1.5) continue;
      const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
      for (const c of v.circles) {
        const cx = v.pos.x + sh * c.o, cz = v.pos.z + ch * c.o;
        if (peds) peds.vehicleSweep(v, cx, cz, c.r + 0.35);
        const pl = g.player;
        if (!pl.vehicle && pl.alive) {
          const dx = pl.position.x - cx, dz = pl.position.z - cz;
          if (dx * dx + dz * dz < (c.r + 0.4) ** 2 && Math.abs(pl.position.y - v.pos.y) < 2) pl.hitByVehicle(v);
        }
      }
    }
  }

  pair(a, b) {
    const sa = Math.sin(a.heading), ca = Math.cos(a.heading);
    const sb = Math.sin(b.heading), cb = Math.cos(b.heading);
    let best = null;
    for (const c1 of a.circles) {
      const ax = a.pos.x + sa * c1.o, az = a.pos.z + ca * c1.o;
      for (const c2 of b.circles) {
        const bx = b.pos.x + sb * c2.o, bz = b.pos.z + cb * c2.o;
        const dx = bx - ax, dz = bz - az;
        const d = Math.hypot(dx, dz), r = c1.r + c2.r;
        if (d < r && (!best || r - d > best.pen)) best = { pen: r - d, nx: d > 1e-4 ? dx / d : 1, nz: d > 1e-4 ? dz / d : 0, px: (ax + bx) / 2, pz: (az + bz) / 2, oa: c1.o, ob: c2.o };
      }
    }
    if (!best) return;
    const ma = a.mode === 'traffic' && b.mode !== 'traffic' ? a.type.mass * 3 : a.type.mass;
    const mb = b.mode === 'traffic' && a.mode !== 'traffic' ? b.type.mass * 3 : b.type.mass;
    const ia = 1 / ma, ib = 1 / mb, it = ia + ib;
    // separate
    a.pos.x -= best.nx * best.pen * (ia / it); a.pos.z -= best.nz * best.pen * (ia / it);
    b.pos.x += best.nx * best.pen * (ib / it); b.pos.z += best.nz * best.pen * (ib / it);
    const rv = (b.vel.x - a.vel.x) * best.nx + (b.vel.z - a.vel.z) * best.nz;
    if (rv >= 0) return;
    const e = 0.25;
    const j = (-(1 + e) * rv) / it;
    a.vel.x -= best.nx * j * ia; a.vel.z -= best.nz * j * ia;
    b.vel.x += best.nx * j * ib; b.vel.z += best.nz * j * ib;
    // spin
    const ra = { x: sa * best.oa, z: ca * best.oa }, rb = { x: sb * best.ob, z: cb * best.ob };
    a.yawRate += clamp((ra.z * -best.nx * j * ia - ra.x * -best.nz * j * ia) / ((a.type.len ** 2) / 9), -1.5, 1.5);
    b.yawRate += clamp((rb.z * best.nx * j * ib - rb.x * best.nz * j * ib) / ((b.type.len ** 2) / 9), -1.5, 1.5);
    const imp = -rv;
    for (const v of [a, b]) {
      if (v.mode === 'parked' || (v.mode === 'traffic' && imp > 2.5)) {
        if (v.mode === 'traffic' && this.game.traffic) this.game.traffic.detach(v, imp > 6);
        v.mode = 'physics';
      }
    }
    if (imp > 4) {
      const attackerA = b.driver === 'player' ? 'player' : null, attackerB = a.driver === 'player' ? 'player' : null;
      a.damage((imp - 3) * 14 * (mb / (ma + mb)) * 2, { x: 0, y: 0.6, z: best.oa }, attackerA);
      b.damage((imp - 3) * 14 * (ma / (ma + mb)) * 2, { x: 0, y: 0.6, z: best.ob }, attackerB);
      a.onImpact(imp, best.px, a.pos.y + 0.7, best.pz);
      if ((a.driver === 'player' || b.driver === 'player') && this.game.police) {
        const other = a.driver === 'player' ? b : a;
        if (other.isPolice && imp > 6) this.game.police.reportCrime('assaultCop', other.pos, 1);
      }
    }
  }
}

export { VEHICLE_TYPES };
