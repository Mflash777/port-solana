// Projectiles (bullets, pellets, grenades), hit detection against
// pedestrians / vehicles / player / world, explosions and pickups.

import * as THREE from 'three';
import { baseGround } from '../world/Layout.js';
import { rand, clamp } from '../engine/MathUtils.js';
import { WEAPON_BY_ID } from './Weapons.js';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _r = new THREE.Vector3();

export class Combat {
  constructor(game) {
    this.game = game;
    this.bullets = [];
    this.grenades = [];
    this.pickups = [];
    this.grenadeGeo = new THREE.SphereGeometry(0.09, 8, 6);
    this.grenadeMat = new THREE.MeshStandardMaterial({ color: 0x3b4a2a, roughness: 0.6 });
    this.pickupGeos = {
      cash: new THREE.BoxGeometry(0.45, 0.12, 0.25),
      health: new THREE.BoxGeometry(0.4, 0.4, 0.4),
      armor: new THREE.CylinderGeometry(0.28, 0.28, 0.12, 12).rotateX(Math.PI / 2),
      ammo: new THREE.BoxGeometry(0.4, 0.25, 0.25),
      weapon: new THREE.BoxGeometry(0.12, 0.2, 0.7),
      package: new THREE.OctahedronGeometry(0.5, 0),
    };
    const em = (c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.6, roughness: 0.4 });
    this.pickupMats = { cash: em(0x3fbf5f), health: em(0xff4757), armor: em(0x3c8dff), ammo: em(0xc8a24a), weapon: em(0xffa502), package: em(0xb25dff) };
  }

  // owner: 'player' | ped object | vehicle | 'remote'
  fire(owner, origin, dir, weapon, spread = weapon.spread || 0.02) {
    const g = this.game;
    const pellets = weapon.pellets || 1;
    for (let i = 0; i < pellets; i++) {
      const d = _r.copy(dir);
      d.x += (Math.random() - 0.5) * spread * 2;
      d.y += (Math.random() - 0.5) * spread * 2;
      d.z += (Math.random() - 0.5) * spread * 2;
      d.normalize();
      this.bullets.push({ x: origin.x, y: origin.y, z: origin.z, vx: d.x * weapon.speed, vy: d.y * weapon.speed, vz: d.z * weapon.speed,
        life: 1.2, dmg: weapon.dmg, owner, tracer: Math.random() < (owner === 'player' ? 0.6 : 0.8), wid: weapon.id });
    }
    g.fx.emit('muzzle', origin.x, origin.y, origin.z);
    g.audio && g.audio.gunshot(weapon.sound || 'pistol', origin);
    if (owner === 'player') {
      g.peds.panic(origin, 55, 'gunfire');
      g.police.reportCrime('gunfire', origin, 1);
      if (g.net && g.net.connected) g.net.sendShot(origin, _a.copy(origin).addScaledVector(dir, 80));
    }
  }

  throwGrenade(owner, pos, vel) {
    const m = new THREE.Mesh(this.grenadeGeo, this.grenadeMat);
    m.castShadow = true;
    this.game.scene.add(m);
    this.grenades.push({ m, pos: pos.clone(), vel: vel.clone(), fuse: 2.6, owner });
  }

  // Segment test against dynamic entities. Returns {t, ped|vehicle|player}
  segmentEntities(ax, ay, az, bx, by, bz, owner, ignoreVehicle) {
    const g = this.game;
    let best = null;
    const ped = g.peds.segmentHit(ax, ay, az, bx, by, bz, owner);
    if (ped) best = ped;
    for (const v of g.vehicles.list) {
      if (v === ignoreVehicle || (owner && owner.vehicle === v) || owner === v) continue;
      const t = segVehicle(v, ax, ay, az, bx, by, bz);
      if (t >= 0 && (!best || t < best.t)) best = { t, vehicle: v };
    }
    const pl = g.player;
    if (owner !== 'player' && pl.alive && !pl.vehicle) {
      const t = segCylinder(pl.position.x, pl.position.y, pl.position.z, 0.4, pl.crouching ? 1.2 : 1.85, ax, ay, az, bx, by, bz);
      if (t >= 0 && (!best || t < best.t)) best = { t, player: true };
    }
    if (owner !== 'player' && pl.alive && pl.vehicle && pl.vehicle.type.bike) {
      const t = segCylinder(pl.position.x, pl.position.y, pl.position.z, 0.5, 1.9, ax, ay, az, bx, by, bz);
      if (t >= 0 && (!best || t < best.t)) best = { t, player: true };
    }
    if (g.net && g.net.connected) {
      for (const rp of g.net.remotes.values()) {
        if (owner !== 'player') break;
        const p = rp.pos;
        const t = segCylinder(p.x, p.y, p.z, 0.45, 1.85, ax, ay, az, bx, by, bz);
        if (t >= 0 && (!best || t < best.t)) best = { t, remote: rp };
      }
    }
    return best;
  }

  raycastEntities(o, d, maxDist, ignoreVehicle) {
    const h = this.segmentEntities(o.x, o.y, o.z, o.x + d.x * maxDist, o.y + d.y * maxDist, o.z + d.z * maxDist, 'player', ignoreVehicle);
    if (!h) return null;
    return { t: h.t * maxDist, ...h };
  }

  update(dt) {
    const g = this.game;
    const phys = g.physics;
    // bullets
    let n = 0;
    for (const b of this.bullets) {
      b.life -= dt;
      if (b.life <= 0) continue;
      const ax = b.x, ay = b.y, az = b.z;
      const bx = ax + b.vx * dt, by = ay + b.vy * dt, bz = az + b.vz * dt;
      let tw = phys.segmentHit(ax, ay, az, bx, by, bz);
      const gy = baseGround(bx, bz);
      let tg = -1;
      if (by < gy) tg = clamp((ay - baseGround(ax, az)) / Math.max(1e-4, ay - by), 0, 1);
      const owner = b.owner;
      const ignore = owner === 'player' ? g.player.vehicle : null;
      const e = this.segmentEntities(ax, ay, az, bx, by, bz, owner, ignore);
      let t = 2, kind = null;
      if (tw >= 0 && tw < t) { t = tw; kind = 'world'; }
      if (tg >= 0 && tg < t) { t = tg; kind = 'world'; }
      if (e && e.t < t) { t = e.t; kind = 'entity'; }
      const hx = ax + (bx - ax) * Math.min(t, 1), hy = ay + (by - ay) * Math.min(t, 1), hz = az + (bz - az) * Math.min(t, 1);
      if (b.tracer) g.fx.tracer(ax, ay, az, hx, hy, hz);
      if (kind === 'world') {
        g.fx.emit('dust', hx, hy, hz, { count: 4 });
        if (Math.random() < 0.3) g.fx.emit('spark', hx, hy, hz, { count: 2 });
        if (owner === 'player') g.peds.panic(_a.set(hx, hy, hz), 15, 'impact');
        continue;
      }
      if (kind === 'entity') {
        this.applyHit(e, b, hx, hy, hz);
        continue;
      }
      b.x = bx; b.y = by; b.z = bz;
      this.bullets[n++] = b;
    }
    this.bullets.length = n;

    // grenades
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const gr = this.grenades[i];
      gr.fuse -= dt;
      gr.vel.y -= 18 * dt;
      gr.pos.addScaledVector(gr.vel, dt);
      const gy = phys.groundHeight(gr.pos.x, gr.pos.z, gr.pos.y + 0.2, 0.3);
      if (gr.pos.y < gy + 0.09) { gr.pos.y = gy + 0.09; gr.vel.y *= -0.35; gr.vel.x *= 0.6; gr.vel.z *= 0.6; }
      const hit = phys.resolveCircle(gr.pos, 0.1, 0.2, {});
      if (hit) { const vn = gr.vel.x * hit.nx + gr.vel.z * hit.nz; gr.vel.x -= 1.5 * vn * hit.nx; gr.vel.z -= 1.5 * vn * hit.nz; }
      gr.m.position.copy(gr.pos);
      gr.m.rotation.x += dt * 8;
      if (gr.fuse <= 0) {
        g.scene.remove(gr.m);
        this.grenades.splice(i, 1);
        this.explosion(gr.pos.x, gr.pos.y, gr.pos.z, gr.owner, null);
      }
    }
    this.updatePickups(dt);
  }

  applyHit(e, b, x, y, z) {
    const g = this.game;
    const owner = b.owner;
    if (owner === 'player') { g.player.stats.hits++; g.hud && g.hud.hitMarker(); }
    if (e.ped) {
      const head = y - e.ped.y > 1.55;
      g.peds.damage(e.ped, b.dmg * (head ? 2.5 : 1), owner, _a.set(x - b.vx * 0.01, y, z - b.vz * 0.01));
      g.fx.emit('blood', x, y, z, { count: 6 });
    } else if (e.vehicle) {
      const v = e.vehicle;
      g.fx.emit('spark', x, y, z, { count: 5 });
      const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
      const dx = x - v.pos.x, dz = z - v.pos.z;
      const local = { x: dx * ch - dz * sh, y: y - v.pos.y, z: dx * sh + dz * ch };
      v.damage(b.dmg * (v.isAir ? 1.2 : 0.75), local, owner);
      if (owner === 'player' && v.isPolice) g.police.reportCrime('assaultCop', v.pos, 1);
      if (owner === 'player' && v.mode === 'traffic' && Math.random() < 0.3) g.traffic.panic(v);
      g.audio && g.audio.ricochet(v.pos);
    } else if (e.player) {
      const src = _a.set(b.x, b.y, b.z);
      const acc = typeof owner === 'object' && owner && owner.accuracy !== undefined ? 1 : 1;
      g.player.damage(b.dmg * 0.55 * acc, src, 'gun', owner);
      g.fx.emit('blood', x, y, z, { count: 5 });
    } else if (e.remote) {
      g.net.sendHit(e.remote.id, b.dmg * 0.55);
      g.fx.emit('blood', x, y, z, { count: 5 });
    }
  }

  explosion(x, y, z, attacker, sourceVehicle) {
    const g = this.game;
    g.fx.explosion(x, y, z);
    g.audio && g.audio.explosion(new THREE.Vector3(x, y, z));
    const R = 9;
    const d2p = Math.hypot(g.player.position.x - x, g.player.position.y - y, g.player.position.z - z);
    if (g.cameraCtl) g.cameraCtl.shake(clamp(1.2 - d2p / 60, 0, 1.2));
    if (d2p < R && g.player.alive) {
      const k = 1 - d2p / R;
      if (g.player.vehicle && !g.player.vehicle.isBike) g.player.vehicle.damage(k * 400, null, attacker);
      else {
        const away = new THREE.Vector3(g.player.position.x - x, 0, g.player.position.z - z).normalize().multiplyScalar(9 * k);
        away.y = 6 * k;
        if (g.player.vehicle) g.player.exitVehicle(true);
        g.player.knockDown(away, k * 140);
      }
    }
    g.peds.explosion(x, y, z, R, attacker);
    for (const v of g.vehicles.list) {
      if (v === sourceVehicle) continue;
      const d = Math.hypot(v.pos.x - x, v.pos.y - y, v.pos.z - z);
      if (d < R) {
        const k = 1 - d / R;
        v.damage(k * 650, null, attacker);
        if (v.mode === 'traffic' && g.traffic) g.traffic.detach(v, true);
        if (v.mode !== 'remote') {
          if (v.mode === 'parked') v.mode = 'physics';
          v.vel.x += ((v.pos.x - x) / (d || 1)) * 8 * k;
          v.vel.z += ((v.pos.z - z) / (d || 1)) * 8 * k;
          v.vel.y += 5 * k;
        }
      }
    }
    g.peds.panic(new THREE.Vector3(x, y, z), 90, 'explosion');
    if (attacker === 'player') {
      g.police.reportCrime(sourceVehicle && sourceVehicle.isPolice ? 'destroyCop' : 'explosion', new THREE.Vector3(x, y, z), 1);
    }
    g.events.emit('explosion', { x, y, z, attacker, sourceVehicle });
  }

  // ------------------------------------------------------------ pickups
  spawnPickup(kind, x, y, z, amount = 0, weaponId = null, opts = {}) {
    const m = new THREE.Mesh(this.pickupGeos[kind] || this.pickupGeos.cash, this.pickupMats[kind] || this.pickupMats.cash);
    m.position.set(x, y + 0.6, z);
    this.game.scene.add(m);
    const p = { kind, x, y, z, amount, weaponId, mesh: m, life: opts.permanent ? Infinity : 45, t: Math.random() * 6, onCollect: opts.onCollect, label: opts.label };
    this.pickups.push(p);
    return p;
  }
  removePickup(p) {
    const i = this.pickups.indexOf(p);
    if (i >= 0) this.pickups.splice(i, 1);
    this.game.scene.remove(p.mesh);
  }
  updatePickups(dt) {
    const g = this.game, pl = g.player;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.t += dt;
      p.life -= dt;
      p.mesh.rotation.y += dt * 2;
      p.mesh.position.y = p.y + 0.6 + Math.sin(p.t * 3) * 0.12;
      if (p.life <= 0) { this.removePickup(p); continue; }
      if (Math.random() < dt * 4) {
        const c = p.mesh.material.color;
        g.fx.emit('pickup', p.x, p.y + 0.3, p.z, { r: c.r, g: c.g, b: c.b });
      }
      if (!pl.alive) continue;
      const d = Math.hypot(pl.position.x - p.x, pl.position.y - p.y, pl.position.z - p.z);
      if (d < (pl.vehicle ? 2.6 : 1.4)) this.collect(p);
    }
  }
  collect(p) {
    const g = this.game, pl = g.player, hud = g.hud;
    switch (p.kind) {
      case 'cash': pl.money += p.amount; hud.moneyDelta(p.amount); g.audio.cash(); break;
      case 'health':
        if (pl.health >= pl.maxHealth) return;
        pl.health = Math.min(pl.maxHealth, pl.health + (p.amount || 100)); g.audio.pickup(); hud.notify('Health restored', 'info', 2); break;
      case 'armor':
        if (pl.armor >= 100) return;
        pl.armor = Math.min(100, pl.armor + (p.amount || 50)); g.audio.pickup(); hud.notify('Body armor', 'info', 2); break;
      case 'ammo': {
        const id = p.weaponId || (pl.current === 'fists' ? 'pistol' : pl.current);
        pl.give(id, p.amount || WEAPON_BY_ID[id].ammoPack || 24); g.audio.pickup(); hud.notify(`+Ammo: ${WEAPON_BY_ID[id].name}`, 'info', 2); break;
      }
      case 'weapon': pl.give(p.weaponId, p.amount); g.audio.pickup(); hud.notify(`Picked up ${WEAPON_BY_ID[p.weaponId].name}`, 'info', 3); break;
      case 'package': g.audio.pickup(); break;
    }
    if (p.onCollect) p.onCollect(p);
    this.removePickup(p);
  }
}

// segment vs oriented vehicle box, returns t or -1
function segVehicle(v, ax, ay, az, bx, by, bz) {
  const t = v.type;
  const r = v.boundR + 0.5;
  // quick reject using distance from segment to centre
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const L2 = dx * dx + dy * dy + dz * dz || 1;
  const k = clamp(((v.pos.x - ax) * dx + (v.pos.y + t.hgt / 2 - ay) * dy + (v.pos.z - az) * dz) / L2, 0, 1);
  const cx = ax + dx * k - v.pos.x, cy = ay + dy * k - v.pos.y - t.hgt / 2, cz = az + dz * k - v.pos.z;
  if (cx * cx + cy * cy + cz * cz > r * r) return -1;
  const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
  const lx = (x, z) => (x - v.pos.x) * ch - (z - v.pos.z) * sh;
  const lz = (x, z) => (x - v.pos.x) * sh + (z - v.pos.z) * ch;
  const a = [lx(ax, az), ay - v.pos.y, lz(ax, az)];
  const b = [lx(bx, bz), by - v.pos.y, lz(bx, bz)];
  const w = v.isAir ? Math.max(t.wid, 2.4) / 2 : t.wid / 2;
  const mn = [-w, 0.1, -t.len / 2], mx = [w, t.hgt, t.len / 2];
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 3; i++) {
    const d = b[i] - a[i];
    if (Math.abs(d) < 1e-9) { if (a[i] < mn[i] || a[i] > mx[i]) return -1; continue; }
    let u0 = (mn[i] - a[i]) / d, u1 = (mx[i] - a[i]) / d;
    if (u0 > u1) { const tt = u0; u0 = u1; u1 = tt; }
    t0 = Math.max(t0, u0); t1 = Math.min(t1, u1);
    if (t0 > t1) return -1;
  }
  return t0;
}

export function segCylinder(px, py, pz, r, h, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dz = bz - az;
  const L2 = dx * dx + dz * dz;
  let t = L2 > 1e-9 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0;
  t = clamp(t, 0, 1);
  const cx = ax + dx * t - px, cz = az + dz * t - pz;
  if (cx * cx + cz * cz > r * r) return -1;
  // back off to the entry point
  const off = Math.sqrt(Math.max(0, r * r - (cx * cx + cz * cz))) / Math.sqrt(Math.max(L2, 1e-9));
  const te = clamp(t - off, 0, 1);
  const y = ay + (by - ay) * te;
  if (y < py || y > py + h) {
    const y2 = ay + (by - ay) * t;
    if (y2 < py || y2 > py + h) return -1;
    return t;
  }
  return te;
}

export { rand };
