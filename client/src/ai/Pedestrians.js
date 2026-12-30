// Pedestrian AI: sidewalk circulation around blocks, signal-controlled
// street crossings, beach wanderers, varied gaits, panic/flee/cower
// reactions, vehicle dodging and knock-downs, plus armed combat behaviour
// for police officers and gang members. Rendered by HumanoidCrowd.

import * as THREE from 'three';
import { HumanoidCrowd, NCH, poseLocomotion, applyLayers } from '../player/Humanoid.js';
import { N_CELLS, lotRect, isAirportCell, cellDistrict, GRID0, BLOCK, DENSITY, shoreX, CITY_MIN, terrainHeight, LOT_Y, WATER_LEVEL } from '../world/Layout.js';
import { clamp, damp, dampAngle, rand, randInt, pick, wrapAngle } from '../engine/MathUtils.js';
import { DynamicGrid } from '../engine/SpatialHash.js';
import { WEAPON_BY_ID } from '../combat/Weapons.js';
import { segCylinder } from '../combat/Combat.js';

const SHIRTS = [0xe74c3c, 0x3498db, 0xf1c40f, 0x2ecc71, 0xecf0f1, 0x9b59b6, 0xe67e22, 0x1abc9c, 0x34495e, 0xff7f9f, 0xffffff, 0x95a5a6, 0x8e5a3c, 0x2f3542];
const PANTS = [0x2c3e66, 0x1e272e, 0x485460, 0x7f6a55, 0xd1ccc0, 0x2f3640, 0x3d5a80, 0x6d4c41];
const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0x6b4226, 0xa0705a];
const HAIR = [0x1a1410, 0x3b2a1a, 0x6b4a2b, 0xc9a66b, 0x8a8a8a, 0x2a1a0e, 0xb5502e];
const CORNER_NEIGHBORS = [
  [[-1, 0, 1, 'NS'], [0, -1, 3, 'EW']],
  [[1, 0, 0, 'NS'], [0, -1, 2, 'EW']],
  [[1, 0, 3, 'NS'], [0, 1, 1, 'EW']],
  [[-1, 0, 2, 'NS'], [0, 1, 0, 'EW']],
];
let pedId = 1;

function cornerPos(ci, cj, k, inset) {
  const r = lotRect(ci, cj);
  const x = k === 0 || k === 3 ? r.x0 + inset : r.x1 - inset;
  const z = k === 0 || k === 1 ? r.z0 + inset : r.z1 - inset;
  return [x, z];
}

export class Pedestrians {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.crowd = new HumanoidCrowd(game.scene, 240);
    this.grid = new DynamicGrid(12);
    this._q = [];
    this.renderList = [];
    this.spawnTimer = 0;
    this.c = (h) => new THREE.Color(h);
  }

  makeColors(role) {
    const C = this.c;
    if (role === 'cop') return { shirt: C(0x1c2f5a), pants: C(0x15203a), skin: C(pick(SKIN)), hair: C(0x111111), shoes: C(0x0a0a0a) };
    if (role === 'swat') return { shirt: C(0x1b1b1b), pants: C(0x222222), skin: C(pick(SKIN)), hair: C(0x111111), shoes: C(0x0a0a0a) };
    if (role === 'gang') return { shirt: C(pick([0x1e6b2e, 0x0f3d1c, 0x2b2b2b])), pants: C(0x111111), skin: C(pick(SKIN)), hair: C(0x111111), shoes: C(0x0d0d0d) };
    return { shirt: C(pick(SHIRTS)), pants: C(pick(PANTS)), skin: C(pick(SKIN)), hair: C(pick(HAIR)), shoes: C(pick([0x111111, 0xffffff, 0x5a3a22, 0x333344])) };
  }

  spawn(role, x, z, opts = {}) {
    if (this.list.length >= this.crowd.max) {
      // recycle the farthest ambient ped
      const p = this.game.player.position;
      let far = null, fd = 0;
      for (const q of this.list) {
        if (q.keep || q.missionTag) continue;
        const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
        if (d > fd) { fd = d; far = q; }
      }
      if (!far) return null;
      this.remove(far);
    }
    const ped = {
      id: pedId++, role, x, z, y: opts.y ?? this.game.physics.groundHeight(x, z, 200, 1), yaw: opts.yaw ?? rand(0, 6.28),
      vx: 0, vz: 0, vy: 0, speed: 0, state: opts.state || 'idle', health: role === 'cop' ? 120 : role === 'swat' ? 180 : role === 'gang' ? 110 : 80,
      colors: opts.colors || this.makeColors(role), ch: new Float32Array(NCH), phase: rand(0, 6), style: role === 'civ' ? pick([0, 0, 0, 0, 2, 3]) : 0,
      walkSpeed: rand(1.15, 1.7), lane: rand(-1.2, 1.2), timer: 0, fireCd: rand(0.5, 1.5), weapon: opts.weapon || (role === 'cop' ? 'pistol' : role === 'gang' ? pick(['pistol', 'smg']) : role === 'swat' ? 'rifle' : null),
      accuracy: opts.accuracy ?? (role === 'swat' ? 0.55 : role === 'cop' ? 0.4 : 0.32), target: null, hostile: !!opts.hostile, keep: !!opts.keep,
      missionTag: opts.missionTag || null, layers: { aim: 0, cower: 0, dead: 0, handsUp: 0, crouch: 0 }, slot: -1, colorDirty: true, deadT: 0, knockT: 0,
      path: null, alertR: opts.alertR ?? 38, unit: null, label: opts.label || null, burstLeft: 0,
    };
    if (ped.style === 3) ped.walkSpeed *= 0.7;
    this.list.push(ped);
    return ped;
  }

  remove(ped) {
    const i = this.list.indexOf(ped);
    if (i >= 0) this.list.splice(i, 1);
  }

  spawnOnSidewalk(ci, cj) {
    const k = randInt(0, 3), dir = Math.random() < 0.5 ? 1 : -1;
    const lane = rand(-1.2, 1.2);
    const [ax, az] = cornerPos(ci, cj, k, 2 + lane);
    const [bx, bz] = cornerPos(ci, cj, (k + dir + 4) % 4, 2 + lane);
    const t = Math.random();
    const ped = this.spawn('civ', ax + (bx - ax) * t, az + (bz - az) * t, { state: 'walk' });
    if (!ped) return null;
    ped.lane = lane;
    ped.path = { ci, cj, k: (k + dir + 4) % 4, dir };
    return ped;
  }

  populate(dt) {
    const g = this.game, p = g.player.position;
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = 0.1;
    const target = Math.round(105 * g.settings.get('pedDensity'));
    let ambient = 0;
    for (const q of this.list) {
      if (q.keep || q.missionTag) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d > 210 && q.state !== 'combat') { this.remove(q); continue; }
      ambient++;
    }
    for (let tries = 0; tries < 14 && ambient < target; tries++) {
      const a = rand(0, Math.PI * 2), r = rand(22, 150);
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      if (x < CITY_MIN - 2) {
        // beach goers
        const sx = shoreX(z);
        if (x > sx + 6 && Math.random() < 0.6) {
          const ped = this.spawn('civ', x, z, { state: 'wander' });
          if (ped) { ped.home = { x, z }; ambient++; }
        }
        continue;
      }
      const ci = Math.floor((x - GRID0) / BLOCK), cj = Math.floor((z - GRID0) / BLOCK);
      if (ci < 0 || cj < 0 || ci >= N_CELLS || cj >= N_CELLS || isAirportCell(ci, cj)) continue;
      if (Math.random() > (DENSITY[cellDistrict(ci, cj)] || 0.4) + 0.15) continue;
      // avoid popping in right in front of the camera
      const cam = g.gfx.camera;
      const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd);
      const dx = x - cam.position.x, dz = z - cam.position.z;
      if ((dx * fwd.x + dz * fwd.z) / Math.hypot(dx, dz) > 0.6 && r < 45) continue;
      if (this.spawnOnSidewalk(ci, cj)) ambient++;
    }
  }

  // ------------------------------------------------------------- queries
  nearestTarget(x, z, r) {
    let best = null, bd = r * r;
    for (const p of this.list) {
      if (p.state === 'dead') continue;
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  segmentHit(ax, ay, az, bx, by, bz, owner) {
    let best = null;
    const minX = Math.min(ax, bx) - 1, maxX = Math.max(ax, bx) + 1, minZ = Math.min(az, bz) - 1, maxZ = Math.max(az, bz) + 1;
    for (const p of this.list) {
      if (p === owner || p.state === 'dead' || p.x < minX || p.x > maxX || p.z < minZ || p.z > maxZ) continue;
      const h = p.state === 'knocked' ? 0.6 : p.layers.cower > 0.5 ? 1.1 : 1.85;
      const t = segCylinder(p.x, p.y, p.z, 0.38, h, ax, ay, az, bx, by, bz);
      if (t >= 0 && (!best || t < best.t)) best = { t, ped: p };
    }
    return best;
  }

  // ------------------------------------------------------------- events
  panic(pos, radius, kind) {
    const r2 = radius * radius;
    for (const p of this.list) {
      if (p.state === 'dead' || p.state === 'knocked') continue;
      const d2 = (p.x - pos.x) ** 2 + (p.z - pos.z) ** 2;
      if (d2 > r2) continue;
      if (p.role === 'civ' || p.role === 'giver' && !p.keep) {
        if (p.state !== 'flee' && p.state !== 'cower') {
          if ((kind === 'gunfire' || kind === 'explosion') && Math.random() < 0.25 && d2 < 400) { p.state = 'cower'; p.timer = rand(6, 12); }
          else { p.state = 'flee'; p.timer = rand(8, 15); }
          if (Math.random() < 0.25) this.game.audio && this.game.audio.voice(p, 'scream');
        }
        p.fleeFrom = { x: pos.x, z: pos.z };
      } else if ((p.role === 'gang' || p.hostile) && p.state !== 'combat') {
        p.state = 'combat';
        p.target = 'player';
      }
    }
  }

  damage(ped, dmg, owner, fromPos, melee = false) {
    if (ped.state === 'dead') return;
    const g = this.game;
    ped.health -= dmg;
    g.audio && Math.random() < 0.5 && g.audio.voice(ped, 'hurt');
    if (owner === 'player') {
      if (ped.role === 'cop' || ped.role === 'swat') g.police.reportCrime('assaultCop', { x: ped.x, z: ped.z }, 1);
      else g.police.reportCrime('assault', { x: ped.x, z: ped.z }, 1);
      if (ped.role === 'gang' || ped.hostile || ped.role === 'cop' || ped.role === 'swat') { ped.state = ped.state === 'knocked' ? 'knocked' : 'combat'; ped.target = 'player'; }
    }
    if (ped.health <= 0) { this.kill(ped, owner, fromPos); return; }
    if (melee && fromPos) {
      const dx = ped.x - fromPos.x, dz = ped.z - fromPos.z, d = Math.hypot(dx, dz) || 1;
      if (Math.random() < 0.35) this.knock(ped, (dx / d) * 4, 2.5, (dz / d) * 4);
    }
    if (ped.role === 'civ' && ped.state !== 'knocked') { ped.state = 'flee'; ped.timer = 12; ped.fleeFrom = fromPos ? { x: fromPos.x, z: fromPos.z } : { x: ped.x, z: ped.z }; }
  }

  kill(ped, owner, fromPos) {
    const g = this.game;
    if (ped.state !== 'knocked') {
      ped.state = 'knocked';
      ped.knockT = 0;
      if (fromPos) { const dx = ped.x - fromPos.x, dz = ped.z - fromPos.z, d = Math.hypot(dx, dz) || 1; ped.vx = (dx / d) * 2; ped.vz = (dz / d) * 2; }
    }
    ped.dead = true;
    ped.health = 0;
    if (ped.unit) g.police.officerDown(ped);
    if (owner === 'player') {
      g.player.stats.kills++;
      if (ped.role === 'cop' || ped.role === 'swat') { g.player.stats.copKills++; g.police.reportCrime('killCop', { x: ped.x, z: ped.z }, 1); }
      else g.police.reportCrime('murder', { x: ped.x, z: ped.z }, 1);
      if (Math.random() < (ped.role === 'civ' ? 0.6 : 0.9)) g.combat.spawnPickup('cash', ped.x + 0.5, ped.y, ped.z, ped.role === 'gang' ? randInt(40, 200) : randInt(5, 80));
      if ((ped.role === 'cop' || ped.role === 'gang' || ped.role === 'swat') && ped.weapon && Math.random() < 0.7) g.combat.spawnPickup('ammo', ped.x - 0.5, ped.y, ped.z, 0, ped.weapon);
    }
    this.panic({ x: ped.x, z: ped.z }, 30, 'death');
    g.events.emit('pedKilled', { ped, owner });
  }

  knock(ped, vx, vy, vz) {
    ped.state = 'knocked';
    ped.knockT = 0;
    ped.vx = vx; ped.vy = vy; ped.vz = vz;
  }

  vehicleSweep(v, cx, cz, r) {
    const g = this.game;
    for (const p of this.list) {
      if (p.state === 'dead' || (p.state === 'knocked' && p.knockT < 0.6)) continue;
      const dx = p.x - cx, dz = p.z - cz;
      if (dx * dx + dz * dz > r * r || Math.abs(p.y - v.pos.y) > 2) continue;
      const sp = v.speed;
      if (sp < 3) {
        // gentle push
        const d = Math.hypot(dx, dz) || 1;
        p.x += (dx / d) * (r - d); p.z += (dz / d) * (r - d);
        continue;
      }
      const owner = v.driver === 'player' ? 'player' : null;
      this.knock(p, v.vel.x * 0.8 + (dx > 0 ? 1 : -1), 2.5 + sp * 0.18, v.vel.z * 0.8 + (dz > 0 ? 1 : -1));
      g.audio && g.audio.thud(v.pos, sp);
      if (owner === 'player') g.police.reportCrime('hitPed', { x: p.x, z: p.z }, 1);
      this.damage(p, sp * 6.5, owner, v.pos);
      if (p.state !== 'dead') { p.state = 'knocked'; }
      v.vel.multiplyScalar(0.96);
    }
  }

  explosion(x, y, z, R, attacker) {
    for (const p of this.list) {
      if (p.state === 'dead') continue;
      const d = Math.hypot(p.x - x, p.y - y, p.z - z);
      if (d > R) continue;
      const k = 1 - d / R;
      const nx = (p.x - x) / (d || 1), nz = (p.z - z) / (d || 1);
      this.damage(p, 220 * k, attacker, { x, z });
      this.knock(p, nx * 10 * k, 5 + 6 * k, nz * 10 * k);
    }
  }

  // ------------------------------------------------------------- update
  update(dt) {
    const g = this.game;
    this.populate(dt);
    const pp = g.player.position;
    const phys = g.physics;
    const t = g.time;
    this.grid.clear();
    for (const p of this.list) this.grid.insert(p, p.x, p.z);
    const pv = g.player.vehicle;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      const dist = Math.hypot(p.x - pp.x, p.z - pp.z);
      // LOD: far peds update less often
      if (dist > 130 && p.state !== 'combat' && (p.id + g.frame) % 4 !== 0) continue;
      const ddt = dist > 130 && p.state !== 'combat' ? dt * 4 : dt;
      this.think(p, ddt, t, dist);
      if (p.state === 'knocked') this.updateKnocked(p, ddt);
      else if (p.state !== 'dead') {
        p.x += p.vx * ddt; p.z += p.vz * ddt;
        let gy = phys.groundHeight(p.x, p.z, p.y + 0.3, 0.6);
        if (gy < WATER_LEVEL - 1.2 && p.state !== 'knocked') {
          // never wade into the river or the sea: turn around
          p.x -= p.vx * ddt * 1.5; p.z -= p.vz * ddt * 1.5;
          p.vx = -p.vx * 0.6; p.vz = -p.vz * 0.6;
          gy = phys.groundHeight(p.x, p.z, p.y + 0.3, 0.6);
        }
        p.y = damp(p.y, gy, 18, ddt);
        if (dist < 120) {
          const pos = { x: p.x, y: p.y, z: p.z };
          if (phys.resolveCircle(pos, 0.3, 1.7)) { p.x = pos.x; p.z = pos.z; p.blocked = (p.blocked || 0) + ddt; } else p.blocked = 0;
          // separation from neighbours
          this.grid.query(p.x, p.z, 1, this._q);
          for (const o of this._q) {
            if (o === p || o.state === 'dead') continue;
            const dx = p.x - o.x, dz = p.z - o.z, d2 = dx * dx + dz * dz;
            if (d2 < 0.36 && d2 > 1e-6) { const d = Math.sqrt(d2); p.x += (dx / d) * (0.6 - d) * 0.5; p.z += (dz / d) * (0.6 - d) * 0.5; }
          }
          // keep out of the player's way
          if (!pv && g.player.alive) {
            const dx = p.x - pp.x, dz = p.z - pp.z, d2 = dx * dx + dz * dz;
            if (d2 < 0.5 && d2 > 1e-6) { const d = Math.sqrt(d2); p.x += (dx / d) * (0.71 - d); p.z += (dz / d) * (0.71 - d); }
          }
          // dodge the player's car
          if (pv && pv.speed > 7 && p.state !== 'combat') {
            const dx = p.x - pv.pos.x, dz = p.z - pv.pos.z;
            const fwd = dx * Math.sin(pv.heading) + dz * Math.cos(pv.heading);
            const lat = dx * Math.cos(pv.heading) - dz * Math.sin(pv.heading);
            if (fwd > 0 && fwd < pv.speed * 0.9 && Math.abs(lat) < 2.6 && Math.random() < ddt * 6) {
              const s = lat > 0 ? 1 : -1;
              p.vx = Math.cos(pv.heading) * s * 5; p.vz = -Math.sin(pv.heading) * s * 5;
              p.state = 'flee'; p.timer = 6; p.fleeFrom = { x: pv.pos.x, z: pv.pos.z };
            }
          }
        }
      } else {
        p.deadT += ddt;
        if ((p.deadT > 45 || dist > 180) && !p.missionTag) this.remove(p);
      }
      this.animate(p, ddt, dist);
    }
    // render nearest first
    const rl = this.renderList;
    rl.length = 0;
    for (const p of this.list) {
      const d = Math.hypot(p.x - pp.x, p.z - pp.z);
      if (d < 170) { p._d = d; rl.push(p); }
    }
    rl.sort((a, b) => a._d - b._d);
    this.crowd.render(rl);
  }

  think(p, dt, t, dist) {
    const g = this.game;
    const speedTo = (tx, tz, sp) => {
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
      if (d < 0.05) { p.vx = damp(p.vx, 0, 8, dt); p.vz = damp(p.vz, 0, 8, dt); return d; }
      p.vx = damp(p.vx, (dx / d) * sp, 6, dt);
      p.vz = damp(p.vz, (dz / d) * sp, 6, dt);
      p.yaw = dampAngle(p.yaw, Math.atan2(dx, dz), 8, dt);
      return d;
    };
    switch (p.state) {
      case 'walk': {
        if (!p.path) { p.state = 'wander'; p.home = { x: p.x, z: p.z }; break; }
        const P = p.path;
        const [tx, tz] = cornerPos(P.ci, P.cj, P.k, 2 + p.lane);
        const d = speedTo(tx, tz, p.walkSpeed);
        if (d < 0.6) this.atCorner(p, t);
        break;
      }
      case 'wait': {
        p.vx = damp(p.vx, 0, 8, dt); p.vz = damp(p.vz, 0, 8, dt);
        const c = p.cross;
        const node = g.roads.nearestNode(p.x, p.z);
        if (!node.signal || g.roads.pedestrianCanCross(node, c.axis, t) || (p.timer -= dt) < -25) p.state = 'cross';
        break;
      }
      case 'cross': {
        const c = p.cross;
        const d = speedTo(c.x, c.z, p.walkSpeed * 1.25);
        if (d < 0.6) {
          p.path = { ci: c.ci, cj: c.cj, k: c.k, dir: Math.random() < 0.5 ? 1 : -1 };
          p.path.k = (c.k + p.path.dir + 4) % 4;
          p.state = 'walk';
        }
        break;
      }
      case 'wander': {
        if (!p.home) p.home = { x: p.x, z: p.z };
        p.timer -= dt;
        if (!p.goal || p.timer < 0) {
          p.goal = { x: p.home.x + rand(-25, 25), z: p.home.z + rand(-25, 25) };
          if (p.goal.x < CITY_MIN && p.goal.x < shoreX(p.goal.z) + 5) p.goal.x = shoreX(p.goal.z) + 8;
          p.timer = rand(6, 16);
        }
        const d = speedTo(p.goal.x, p.goal.z, p.walkSpeed * 0.9);
        if (d < 0.8) { p.vx = damp(p.vx, 0, 6, dt); p.vz = damp(p.vz, 0, 6, dt); }
        break;
      }
      case 'idle':
        p.vx = damp(p.vx, 0, 8, dt); p.vz = damp(p.vz, 0, 8, dt);
        if (p.faceTarget) p.yaw = dampAngle(p.yaw, Math.atan2(p.faceTarget.x - p.x, p.faceTarget.z - p.z), 3, dt);
        break;
      case 'flee': {
        p.timer -= dt;
        const f = p.fleeFrom || { x: p.x - 1, z: p.z };
        let dx = p.x - f.x, dz = p.z - f.z;
        const d = Math.hypot(dx, dz) || 1;
        dx /= d; dz /= d;
        if (p.blocked > 0.3) { const a = Math.atan2(dx, dz) + (p.id % 2 ? 1.2 : -1.2); dx = Math.sin(a); dz = Math.cos(a); }
        speedTo(p.x + dx * 5, p.z + dz * 5, 5.6);
        if (p.timer <= 0) this.resumeWalking(p);
        break;
      }
      case 'cower':
        p.vx = damp(p.vx, 0, 8, dt); p.vz = damp(p.vz, 0, 8, dt);
        p.timer -= dt;
        if (p.timer <= 0) { p.state = 'flee'; p.timer = 8; }
        break;
      case 'goto': {
        const d = speedTo(p.goal.x, p.goal.z, p.runSpeed || 4.5);
        if (d < 1) { p.state = p.after || 'idle'; p.vx = 0; p.vz = 0; }
        break;
      }
      case 'surrender':
        p.vx = 0; p.vz = 0;
        break;
      case 'combat':
        this.combat(p, dt, dist, speedTo);
        break;
    }
    // hostile peds notice the player
    if ((p.hostile || p.role === 'gang') && p.state !== 'combat' && p.state !== 'knocked' && p.state !== 'dead' && g.player.alive) {
      const pp = g.player.position;
      const d = Math.hypot(pp.x - p.x, pp.z - p.z);
      if (d < p.alertR && g.physics.lineOfSight(p.x, p.y + 1.6, p.z, pp.x, pp.y + 1.5, pp.z)) { p.state = 'combat'; p.target = 'player'; }
    }
  }

  combat(p, dt, dist, speedTo) {
    const g = this.game, pl = g.player;
    if (!pl.alive) { p.state = p.role === 'civ' ? 'flee' : 'idle'; p.vx = 0; p.vz = 0; return; }
    const tp = pl.vehicle ? pl.vehicle.pos : pl.position;
    const dx = tp.x - p.x, dz = tp.z - p.z, d = Math.hypot(dx, dz);
    const eyeY = p.y + 1.55;
    const los = d < 90 && g.physics.lineOfSight(p.x, eyeY, p.z, tp.x, tp.y + 1.2, tp.z);
    p.los = los;
    const w = WEAPON_BY_ID[p.weapon || 'pistol'];
    // arrest attempt
    if ((p.role === 'cop') && g.police.level <= 1 && !pl.vehicle && d < 2.2 && Math.hypot(pl.vel.x, pl.vel.z) < 2) {
      p.arrestT = (p.arrestT || 0) + dt;
      speedTo(p.x, p.z, 0);
      if (p.arrestT > 1.6) { pl.arrest(); }
      return;
    } else p.arrestT = 0;
    if (!los || d > (p.role === 'cop' && g.police.level <= 1 ? 3 : 26)) {
      const sp = d > 12 ? 5.2 : 3.4;
      if (p.blocked > 0.6) { const a = Math.atan2(dx, dz) + (p.id % 2 ? 1.3 : -1.3); speedTo(p.x + Math.sin(a) * 4, p.z + Math.cos(a) * 4, sp); }
      else speedTo(tp.x, tp.z, sp);
    } else {
      // strafe while shooting
      p.strafeT = (p.strafeT || 0) - dt;
      if (p.strafeT <= 0) { p.strafeT = rand(1, 2.5); p.strafeDir = Math.random() < 0.4 ? 0 : Math.random() < 0.5 ? 1 : -1; }
      const side = p.strafeDir || 0;
      const sx = -dz / (d || 1) * side, sz = dx / (d || 1) * side;
      const back = d < 7 ? -1 : 0;
      p.vx = damp(p.vx, sx * 2 + (dx / d) * back * 2, 5, dt);
      p.vz = damp(p.vz, sz * 2 + (dz / d) * back * 2, 5, dt);
      p.yaw = dampAngle(p.yaw, Math.atan2(dx, dz), 12, dt);
    }
    // shooting
    p.fireCd -= dt;
    const canShoot = los && d < 70 && !(p.role === 'cop' && g.police.level <= 1);
    if (canShoot && p.fireCd <= 0) {
      if (p.burstLeft <= 0) p.burstLeft = w.auto ? randInt(3, 7) : randInt(1, 3);
      p.burstLeft--;
      p.fireCd = p.burstLeft > 0 ? w.rate * 1.3 : rand(0.8, 1.8) / (0.6 + p.accuracy);
      const origin = new THREE.Vector3(p.x + Math.sin(p.yaw) * 0.45, p.y + 1.45, p.z + Math.cos(p.yaw) * 0.45);
      const aim = new THREE.Vector3(tp.x, tp.y + (pl.vehicle ? 0.9 : 1.15), tp.z);
      const dir = aim.sub(origin).normalize();
      const moving = pl.vehicle ? pl.vehicle.speed : Math.hypot(pl.vel.x, pl.vel.z);
      const spread = (0.025 + (1 - p.accuracy) * 0.06) * (1 + moving * 0.06) * (1 + d / 40);
      g.combat.fire(p, origin, dir, w, spread);
      p.shotT = 0.4;
    }
    p.shotT = (p.shotT || 0) - dt;
  }

  atCorner(p, t) {
    const P = p.path;
    const g = this.game;
    if (Math.random() < 0.4) {
      const opts = CORNER_NEIGHBORS[P.k].filter(([di, dj]) => {
        const ni = P.ci + di, nj = P.cj + dj;
        return ni >= 0 && nj >= 0 && ni < N_CELLS && nj < N_CELLS && !isAirportCell(ni, nj);
      });
      if (opts.length) {
        const [di, dj, nk, axis] = pick(opts);
        const [cx, cz] = cornerPos(P.ci + di, P.cj + dj, nk, 2 + p.lane);
        p.cross = { ci: P.ci + di, cj: P.cj + dj, k: nk, x: cx, z: cz, axis };
        p.state = 'wait';
        p.timer = 0;
        void g; void t;
        return;
      }
    }
    P.k = (P.k + P.dir + 4) % 4;
  }

  resumeWalking(p) {
    const ci = clamp(Math.floor((p.x - GRID0) / BLOCK), 0, N_CELLS - 1), cj = clamp(Math.floor((p.z - GRID0) / BLOCK), 0, N_CELLS - 1);
    if (p.x < CITY_MIN || isAirportCell(ci, cj)) { p.state = 'wander'; p.home = { x: p.x, z: p.z }; return; }
    const r = lotRect(ci, cj);
    // nearest corner
    let best = 0, bd = Infinity;
    for (let k = 0; k < 4; k++) {
      const [x, z] = cornerPos(ci, cj, k, 2);
      const d = (x - p.x) ** 2 + (z - p.z) ** 2;
      if (d < bd) { bd = d; best = k; }
    }
    void r;
    p.path = { ci, cj, k: best, dir: Math.random() < 0.5 ? 1 : -1 };
    p.state = 'walk';
  }

  updateKnocked(p, dt) {
    const phys = this.game.physics;
    p.knockT += dt;
    p.vy = (p.vy || 0) - 20 * dt;
    p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
    const gy = phys.groundHeight(p.x, p.z, p.y + 0.3, 0.6);
    if (p.y <= gy) { p.y = gy; p.vy = 0; p.vx *= Math.exp(-5 * dt); p.vz *= Math.exp(-5 * dt); }
    const pos = { x: p.x, y: p.y, z: p.z };
    if (phys.resolveCircle(pos, 0.3, 0.5)) { p.x = pos.x; p.z = pos.z; p.vx *= -0.3; p.vz *= -0.3; }
    if (p.dead) { if (p.knockT > 1.5) { p.state = 'dead'; p.deadT = 0; } return; }
    if (p.knockT > 2.6) {
      if (p.role === 'civ') { p.state = 'flee'; p.timer = 10; p.fleeFrom = { x: p.x - p.vx, z: p.z - p.vz }; }
      else { p.state = 'combat'; p.target = 'player'; }
    }
  }

  animate(p, dt, dist) {
    if (dist > 170) return;
    const L = p.layers;
    const hs = Math.hypot(p.vx, p.vz);
    p.phase += dt * hs * 2.5;
    const s = hs < 1.8 ? hs / 1.8 : hs < 4.7 ? 1 + (hs - 1.8) / 2.9 : 2 + (hs - 4.7) / 2.7;
    poseLocomotion(p.ch, p.phase, s, p.state === 'walk' || p.state === 'wander' ? p.style : 0);
    L.cower = damp(L.cower, p.state === 'cower' ? 1 : 0, 8, dt);
    L.handsUp = damp(L.handsUp, p.state === 'surrender' ? 1 : 0, 8, dt);
    L.aim = damp(L.aim, p.state === 'combat' && (p.los || (p.shotT || 0) > 0) ? 1 : 0, 10, dt);
    L.rifle = p.weapon === 'rifle' || p.weapon === 'shotgun';
    L.dead = damp(L.dead, p.state === 'knocked' || p.state === 'dead' ? 1 : 0, p.state === 'knocked' ? 6 : 3, dt);
    applyLayers(p.ch, L);
    void wrapAngle; void terrainHeight; void LOT_Y;
  }
}
