// Law enforcement: crimes and witnesses, 1-5 star wanted levels, line-of-
// sight detection, search areas, escalating responses (patrol cars, tactical
// SUVs, officers on foot, helicopters with searchlights, roadblocks) and arrests.

import * as THREE from 'three';
import { AIDriver } from './AIDriver.js';
import { clamp, rand, pick, damp, dampAngle } from '../engine/MathUtils.js';
import { laneOffset } from '../world/Layout.js';

const CRIMES = {
  gunfire: { min: 1, inc: 0, needCop: false, civ: true },
  assault: { min: 1, inc: 0, civ: true },
  hitPed: { min: 1, inc: 0, civ: true },
  carjack: { min: 1, inc: 0, civ: true, civChance: 0.5 },
  steal: { min: 1, inc: 0, needCop: true },
  stealCop: { min: 2, inc: 0, civ: true },
  murder: { min: 1, inc: 1, civ: true },
  assaultCop: { min: 2, inc: 0, civ: true },
  killCop: { min: 3, inc: 1, civ: true },
  destroyCop: { min: 3, inc: 1, civ: true },
  explosion: { min: 2, inc: 0, civ: true },
};
const CARS_BY_LEVEL = [0, 2, 3, 5, 7, 9];

export class Police {
  constructor(game) {
    this.game = game;
    this.level = 0;
    this.seen = false;
    this.unseenT = 0;
    this.lastKnown = new THREE.Vector3();
    this.searchR = 0;
    this.units = [];
    this.helis = [];
    this.roadblocks = [];
    this.spawnT = 0;
    this.rbT = 20;
    this.lastInc = {};
    this.pending = [];
    this.escapeNeeded = 10;
    this.flash = false;
    this.lockLevel = false;
    // pre-allocated searchlights (never added/removed at runtime)
    this.lightPool = [];
    for (let i = 0; i < 2; i++) {
      const l = new THREE.SpotLight(0xe8f0ff, 0, 160, 0.22, 0.5, 1);
      game.scene.add(l, l.target);
      this.lightPool.push({ light: l, used: false });
    }
  }
  takeLight() { const e = this.lightPool.find((q) => !q.used); if (e) e.used = true; return e; }
  freeLight(h) { if (h.slot) { h.slot.used = false; h.slot.light.intensity = 0; h.slot = null; } }

  get active() { return this.level > 0; }

  setLevel(n, silent = false) {
    n = clamp(Math.round(n), 0, 5);
    const prev = this.level;
    this.level = n;
    const g = this.game;
    if (n > prev) {
      this.seen = true;
      this.unseenT = 0;
      this.lastKnown.copy(g.player.position);
      if (!silent) { g.audio && g.audio.wantedUp(); }
      g.player.stats.maxWanted = Math.max(g.player.stats.maxWanted, n);
      g.events.emit('wantedChanged', n);
    } else if (n === 0 && prev > 0) {
      g.events.emit('wantedCleared');
      for (const u of this.units) u.leaving = true;
      for (const h of this.helis) h.leaving = true;
    }
  }

  reportCrime(kind, pos, n = 1) {
    if (this.game.passive) return;
    const c = CRIMES[kind];
    if (!c) return;
    const g = this.game;
    const now = performance.now();
    // police witnesses
    let copSees = this.copCanSee(pos, 70);
    let civ = false;
    if (!copSees && c.civ && !c.needCop) {
      for (const p of g.peds.list) {
        if (p.role !== 'civ' || p.state === 'dead') continue;
        if ((p.x - pos.x) ** 2 + (p.z - pos.z) ** 2 < 40 * 40) { civ = true; break; }
      }
      if (civ && c.civChance && Math.random() > c.civChance) civ = false;
    }
    if (!copSees && !civ && this.level === 0) return;
    const apply = () => {
      if (this.lockLevel) return;
      let target = Math.max(this.level, c.min);
      if (c.inc && this.level >= c.min && (!this.lastInc[kind] || now - this.lastInc[kind] > 5000)) {
        target = Math.max(target, this.level + c.inc);
        this.lastInc[kind] = now;
      }
      if (target > this.level) this.setLevel(Math.min(5, target));
      if (copSees || this.level > 0) { this.lastKnown.set(pos.x, 0, pos.z); }
    };
    if (copSees || this.level > 0) apply();
    else setTimeout(apply, 2500); // a civilian phones it in
  }

  copCanSee(pos, range) {
    const g = this.game, ph = g.physics;
    if (g.player.hidden && Math.hypot(pos.x - g.player.position.x, pos.z - g.player.position.z) < 3) return false;
    const py = (pos.y ?? g.player.position.y) + 1.2;
    for (const u of this.units) {
      const v = u.vehicle;
      if (v.destroyed) continue;
      const d = Math.hypot(v.pos.x - pos.x, v.pos.z - pos.z);
      if (d < range && ph.lineOfSight(v.pos.x, v.pos.y + 1.4, v.pos.z, pos.x, py, pos.z)) return true;
    }
    for (const p of g.peds.list) {
      if ((p.role !== 'cop' && p.role !== 'swat') || p.state === 'dead') continue;
      const d = Math.hypot(p.x - pos.x, p.z - pos.z);
      if (d < range * 0.8 && ph.lineOfSight(p.x, p.y + 1.6, p.z, pos.x, py, pos.z)) return true;
    }
    for (const h of this.helis) {
      if (h.vehicle.destroyed) continue;
      const d = Math.hypot(h.vehicle.pos.x - pos.x, h.vehicle.pos.z - pos.z);
      if (d < 170) return true;
    }
    return false;
  }

  releaseUnit(v) {
    const u = this.units.find((q) => q.vehicle === v);
    if (u) { this.units.splice(this.units.indexOf(u), 1); v.police = null; v.ai = null; }
  }
  officerDown(ped) {
    for (const u of this.units) { const i = u.officers.indexOf(ped); if (i >= 0) u.officers.splice(i, 1); }
    for (const rb of this.roadblocks) { const i = rb.officers.indexOf(ped); if (i >= 0) rb.officers.splice(i, 1); }
    ped.unit = null;
  }

  // ----------------------------------------------------------------- spawning
  spawnPoint(minD, maxD) {
    const g = this.game, p = g.player.position, roads = g.roads;
    for (let k = 0; k < 20; k++) {
      const n = pick(roads.nodes);
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (d < minD || d > maxD || !n.out.length) continue;
      const e = pick(n.out);
      const off = laneOffset(e.width, 0);
      const x = n.x + e.dx * (e.startTrim + 3) + e.rx * off, z = n.z + e.dz * (e.startTrim + 3) + e.rz * off;
      if (g.vehicles.nearest(x, z, 6)) continue;
      return { x, z, heading: Math.atan2(p.x - x, p.z - z) };
    }
    return null;
  }

  spawnUnit() {
    const g = this.game;
    const sp = this.spawnPoint(130, 230);
    if (!sp) return;
    const tactical = this.level >= 4 && Math.random() < 0.5;
    const v = g.vehicles.spawn(tactical ? 'suv' : 'police', sp.x, sp.z, sp.heading, { mode: 'physics', driver: 'cop', color: tactical ? 0x0b0b0b : undefined });
    v.engineOn = true;
    v.siren = true;
    v.police = true;
    v.isPolice = true;
    const unit = { vehicle: v, officers: [], state: 'pursue', crew: tactical ? 'swat' : 'cop', searchPt: null, searchT: 0, deadT: 0, leaving: false };
    unit.ai = new AIDriver(g, v, { mode: 'pursue', aggressive: true, target: () => this.unitTarget(unit), speedMul: 1 });
    v.ai = unit.ai;
    this.units.push(unit);
  }

  unitTarget(unit) {
    const g = this.game;
    if (unit.leaving) return unit.leaveTo || (unit.leaveTo = unit.vehicle.pos.clone().add(new THREE.Vector3(rand(-300, 300), 0, rand(-300, 300))));
    if (this.seen) return g.player.vehicle ? g.player.vehicle.pos : g.player.position;
    if (!unit.searchPt || unit.searchT <= 0 || Math.hypot(unit.searchPt.x - unit.vehicle.pos.x, unit.searchPt.z - unit.vehicle.pos.z) < 15) {
      unit.searchT = 10;
      const a = rand(0, Math.PI * 2), r = rand(0, this.searchR);
      unit.searchPt = new THREE.Vector3(this.lastKnown.x + Math.cos(a) * r, 0, this.lastKnown.z + Math.sin(a) * r);
    }
    return unit.searchPt;
  }

  spawnHeli() {
    const g = this.game, p = g.player.position;
    const a = rand(0, Math.PI * 2);
    const v = g.vehicles.spawn('policeHeli', p.x + Math.cos(a) * 260, p.z + Math.sin(a) * 260, 0, { mode: 'remote', driver: 'cop' });
    v.pos.y = 90;
    v.rotor = 1;
    v.engineOn = true;
    v.siren = true;
    v.police = true;
    v.isPolice = true;
    const slot = this.takeLight();
    this.helis.push({ vehicle: v, slot, orbit: rand(0, 6.28), fireCd: 3, vel: new THREE.Vector3(), leaving: false });
  }

  spawnRoadblock() {
    const g = this.game, pl = g.player;
    const pv = pl.vehicle;
    if (!pv) return;
    const fx = Math.sin(pv.heading), fz = Math.cos(pv.heading);
    const ax = pv.pos.x + fx * 150, az = pv.pos.z + fz * 150;
    const node = g.roads.nearestNode(ax, az);
    if (Math.hypot(node.x - pv.pos.x, node.z - pv.pos.z) < 90) return;
    const rb = { cars: [], officers: [], t: 60 };
    const dirX = node.x - pv.pos.x, dirZ = node.z - pv.pos.z, dl = Math.hypot(dirX, dirZ);
    const px = -dirZ / dl, pz = dirX / dl;
    for (const s of [-1, 1]) {
      const x = node.x + px * s * 3.5, z = node.z + pz * s * 3.5;
      const v = g.vehicles.spawn('police', x, z, Math.atan2(px, pz) + (s > 0 ? 0 : Math.PI), { mode: 'parked', driver: null });
      v.siren = true; v.police = true; v.keep = true;
      rb.cars.push(v);
      const o = g.peds.spawn('cop', x - dirX / dl * 4, z - dirZ / dl * 4, { state: 'combat', hostile: true, keep: true });
      if (o) { o.target = 'player'; o.unit = rb; rb.officers.push(o); }
    }
    this.roadblocks.push(rb);
    g.hud && g.hud.notify('Roadblock ahead!', 'warn', 3);
  }

  // ----------------------------------------------------------------- update
  update(dt) {
    const g = this.game, pl = g.player;
    const target = pl.vehicle ? pl.vehicle.pos : pl.position;
    if (this.level > 0 && pl.alive) {
      this.seen = this.copCanSee(target, 70 + this.level * 12);
      if (this.seen) { this.unseenT = 0; this.lastKnown.copy(target); }
      else this.unseenT += dt;
      this.searchR = 70 + this.level * 30;
      this.flash = !this.seen && this.unseenT > 1;
      const outside = Math.hypot(target.x - this.lastKnown.x, target.z - this.lastKnown.z) > this.searchR || (pl.hidden && pl.hiddenT > 4);
      const need = 6 + this.level * 3.5;
      if (!this.seen && outside && this.unseenT > need && !this.lockLevel) {
        this.setLevel(0);
        pl.stats.escapes++;
        g.hud && g.hud.notify('You lost the police.', 'money', 3);
        g.audio && g.audio.ui('lose');
      }
      // spawn
      this.spawnT -= dt;
      const live = this.units.filter((u) => !u.vehicle.destroyed && !u.leaving).length;
      if (this.spawnT <= 0 && live < CARS_BY_LEVEL[this.level]) { this.spawnT = this.level >= 3 ? 1.5 : 3; this.spawnUnit(); }
      const wantHeli = this.level >= 5 ? 2 : this.level >= 3 ? 1 : 0;
      if (this.helis.filter((h) => !h.vehicle.destroyed && !h.leaving).length < wantHeli) this.spawnHeli();
      if (this.level >= 3) { this.rbT -= dt; if (this.rbT <= 0) { this.rbT = rand(25, 40); this.spawnRoadblock(); } }
    } else {
      this.seen = false; this.flash = false;
    }
    this.updateUnits(dt);
    this.updateHelis(dt);
    this.updateRoadblocks(dt);
  }

  updateUnits(dt) {
    const g = this.game, pl = g.player;
    const tp = pl.vehicle ? pl.vehicle.pos : pl.position;
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      const v = u.vehicle;
      const d = Math.hypot(v.pos.x - tp.x, v.pos.z - tp.z);
      if (v.destroyed || (v.driver !== 'cop' && v !== pl.vehicle)) {
        u.deadT += dt;
        if (u.deadT > 25 || d > 300) { this.units.splice(i, 1); v.police = null; v.ai = null; if (v !== pl.vehicle) v.keep = false; }
        continue;
      }
      if (u.leaving || this.level === 0) {
        u.leaving = true;
        v.siren = false;
        for (const o of u.officers) { o.state = 'goto'; o.goal = { x: v.pos.x, z: v.pos.z }; o.after = 'board'; }
        if (d > 200) {
          for (const o of u.officers) g.peds.remove(o);
          this.units.splice(i, 1);
          g.vehicles.remove(v);
          continue;
        }
      }
      u.searchT -= dt;
      v.siren = !u.leaving && this.level > 0;
      if (u.state === 'pursue') {
        u.ai.mode = this.seen && !u.leaving ? 'pursue' : 'goto';
        u.ai.update(dt);
        // deploy officers when the player is on foot nearby
        if (!pl.vehicle && pl.alive && this.seen && d < 28 && !u.leaving) {
          u.state = 'deployed';
          v.controls.throttle = 0; v.controls.brake = 0; v.controls.handbrake = true;
          const n = 2;
          for (let k = 0; k < n; k++) {
            const side = k === 0 ? 1 : -1;
            const x = v.pos.x + Math.cos(v.heading) * side * 1.6, z = v.pos.z - Math.sin(v.heading) * side * 1.6;
            const o = g.peds.spawn(u.crew, x, z, { state: 'combat', hostile: true, keep: true });
            if (o) { o.target = 'player'; o.unit = u; u.officers.push(o); }
          }
        }
      } else if (u.state === 'deployed') {
        v.controls.throttle = 0; v.controls.brake = 0; v.controls.steer = 0; v.controls.handbrake = true;
        const recall = (pl.vehicle && d > 45) || !pl.alive || this.level === 0 || u.officers.length === 0;
        if (recall) {
          let back = true;
          for (const o of [...u.officers]) {
            const od = Math.hypot(o.x - v.pos.x, o.z - v.pos.z);
            if (od < 3) { g.peds.remove(o); u.officers.splice(u.officers.indexOf(o), 1); }
            else { o.state = 'goto'; o.goal = { x: v.pos.x, z: v.pos.z }; o.runSpeed = 5.5; o.after = 'idle'; back = false; }
          }
          if (back || u.officers.length === 0) { u.state = 'pursue'; v.controls.handbrake = false; }
        }
      }
    }
  }

  updateHelis(dt) {
    const g = this.game, pl = g.player, night = g.env.night;
    const tp = pl.vehicle ? pl.vehicle.pos : pl.position;
    for (let i = this.helis.length - 1; i >= 0; i--) {
      const h = this.helis[i], v = h.vehicle;
      if (v.destroyed) {
        if (v.mode === 'remote') { v.mode = 'physics'; v.engineOn = false; this.freeLight(h); }
        h.deadT = (h.deadT || 0) + dt;
        if (h.deadT > 30) { this.freeLight(h); this.helis.splice(i, 1); g.vehicles.remove(v); }
        continue;
      }
      const leave = h.leaving || this.level === 0;
      h.orbit += dt * 0.25;
      const focus = this.seen ? tp : this.lastKnown;
      let goal;
      if (leave) goal = new THREE.Vector3(v.pos.x + Math.sin(v.heading) * 100, 160, v.pos.z + Math.cos(v.heading) * 100);
      else {
        const gy = g.physics.groundHeight(focus.x, focus.z, 500, 1);
        goal = new THREE.Vector3(focus.x + Math.cos(h.orbit) * 40, Math.max(gy, 0) + 48, focus.z + Math.sin(h.orbit) * 40);
      }
      const dx = goal.x - v.pos.x, dy = goal.y - v.pos.y, dz = goal.z - v.pos.z;
      const d = Math.hypot(dx, dz);
      const sp = Math.min(38, d * 0.8);
      h.vel.x = damp(h.vel.x, (dx / (d || 1)) * sp, 1.2, dt);
      h.vel.z = damp(h.vel.z, (dz / (d || 1)) * sp, 1.2, dt);
      h.vel.y = damp(h.vel.y, clamp(dy, -8, 8), 1.5, dt);
      v.pos.addScaledVector(h.vel, dt);
      const look = leave ? Math.atan2(h.vel.x, h.vel.z) : Math.atan2(focus.x - v.pos.x, focus.z - v.pos.z);
      v.heading = dampAngle(v.heading, look, 1.5, dt);
      const lf = h.vel.x * Math.sin(v.heading) + h.vel.z * Math.cos(v.heading);
      const lr = -(h.vel.x * Math.cos(v.heading) - h.vel.z * Math.sin(v.heading));
      v.tiltP = damp(v.tiltP, clamp(lf / 80, -0.3, 0.3), 2, dt);
      v.tiltR = damp(v.tiltR, clamp(lr / 80, -0.3, 0.3), 2, dt);
      v.pitch = -v.tiltP; v.roll = v.tiltR;
      v.vel.copy(h.vel);
      if (h.slot) {
        const L = h.slot.light;
        L.intensity = night > 0.3 && !leave ? 800 : 0;
        L.position.set(v.pos.x, v.pos.y - 0.5, v.pos.z);
        L.target.position.set(tp.x, tp.y, tp.z);
      }
      if (leave && Math.hypot(v.pos.x - tp.x, v.pos.z - tp.z) > 400) {
        this.freeLight(h); this.helis.splice(i, 1); g.vehicles.remove(v); continue;
      }
      // marksman
      if (!leave && this.level >= 4 && this.seen && pl.alive) {
        h.fireCd -= dt;
        if (h.fireCd <= 0) {
          h.fireCd = rand(1.8, 3.2);
          const o = v.pos.clone().add(new THREE.Vector3(0, -0.8, 0));
          const aim = new THREE.Vector3(tp.x, tp.y + 1, tp.z).sub(o).normalize();
          g.combat.fire(v, o, aim, { id: 'rifle', dmg: 30, speed: 500, sound: 'rifle' }, 0.03);
        }
      }
    }
  }

  updateRoadblocks(dt) {
    const g = this.game, p = g.player.position;
    for (let i = this.roadblocks.length - 1; i >= 0; i--) {
      const rb = this.roadblocks[i];
      rb.t -= dt;
      const far = rb.cars.every((c) => Math.hypot(c.pos.x - p.x, c.pos.z - p.z) > 250);
      if ((rb.t < 0 && far) || (this.level === 0 && far)) {
        for (const c of rb.cars) { c.keep = false; c.police = null; if (c !== g.player.vehicle) g.vehicles.remove(c); }
        for (const o of rb.officers) g.peds.remove(o);
        this.roadblocks.splice(i, 1);
      }
    }
  }

  clearAll() {
    const g = this.game;
    this.setLevel(0);
    for (const u of this.units) { for (const o of u.officers) g.peds.remove(o); if (u.vehicle !== g.player.vehicle) g.vehicles.remove(u.vehicle); }
    for (const h of this.helis) { this.freeLight(h); g.vehicles.remove(h.vehicle); }
    for (const rb of this.roadblocks) { for (const c of rb.cars) g.vehicles.remove(c); for (const o of rb.officers) g.peds.remove(o); }
    this.units = []; this.helis = []; this.roadblocks = [];
  }
}
