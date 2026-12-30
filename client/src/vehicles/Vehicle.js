// Vehicle simulation: arcade-realistic car/bike dynamics (engine curve,
// braking, slip-based lateral grip, handbrake drifts, suspension pitch/roll,
// terrain following, jumps), collisions with damage + mesh deformation,
// fire/explosions, and flight models for planes and helicopters.

import * as THREE from 'three';
import { VEHICLE_TYPES } from './VehicleTypes.js';
import { buildVehicleModel, vehicleSharedMaterials } from './VehicleModels.js';
import { clamp, damp, pick, rand, lerp } from '../engine/MathUtils.js';
import { WATER_LEVEL } from '../world/Layout.js';

const charred = new THREE.MeshStandardMaterial({ color: 0x1a1816, roughness: 0.95 });
const _c = { x: 0, y: 0, z: 0 };
const _hit = {};
let vehicleIds = 1;

export class Vehicle {
  constructor(game, typeKey, color) {
    this.id = vehicleIds++;
    this.game = game;
    this.typeKey = typeKey;
    const t = (this.type = VEHICLE_TYPES[typeKey]);
    this.color = color ?? pick(t.colors);
    this.model = buildVehicleModel(t, this.color);
    this.mesh = this.model.group;
    this.mesh.rotation.order = 'YXZ';
    game.scene.add(this.mesh);
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.heading = 0;
    this.yawRate = 0;
    this.steerAngle = 0;
    this.pitch = 0; this.roll = 0;
    this.sp = 0; this.spv = 0; this.sr = 0; this.srv = 0;
    this.lastVf = 0;
    this.health = 1000;
    this.destroyed = false;
    this.burn = 0;
    this.inWater = 0;
    this.driver = null;       // 'player' | 'npc' | 'cop' | 'remote' | 'mission' | null
    this.mode = 'parked';     // parked | physics | traffic | remote
    this.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, pitch: 0, roll: 0, yaw: 0, lift: 0 };
    this.isAir = !!t.air;
    this.isBike = !!t.bike;
    this.isPolice = !!t.police;
    this.engineOn = false;
    this.siren = false;
    this.lights = false;
    this.slip = 0;
    this.onGround = true;
    this.airSpeed = 0; this.throttleLevel = 0; this.airPitch = 0; this.airRoll = 0; this.sink = 0;
    this.rotor = 0; this.tiltP = 0; this.tiltR = 0;
    this.deformed = false;
    this.missionTag = null;
    this.lastAttacker = null;
    this.skidT = 0;
    this.lastImpactT = 0;
    this.radius = Math.max(t.wid, this.isAir ? 2.2 : 0) / 2;
    const n = this.isAir ? 1 : Math.max(2, Math.round(t.len / t.wid));
    this.circles = [];
    const r = this.isAir ? (t.air === 'heli' ? 2.2 : 2.5) : (t.wid / 2) * 0.96;
    for (let i = 0; i < n; i++) {
      const o = n === 1 ? 0 : -t.len / 2 + r + ((t.len - 2 * r) * i) / (n - 1);
      this.circles.push({ o, r });
    }
    this.boundR = Math.hypot(t.len / 2, t.wid / 2);
  }

  get speed() { return Math.hypot(this.vel.x, this.vel.z); }
  get forwardSpeed() { return this.vel.x * Math.sin(this.heading) + this.vel.z * Math.cos(this.heading); }
  get position() { return this.pos; }

  place(x, z, heading = 0, y = null) {
    this.pos.set(x, 0, z);
    if (this.type.boat) { this.pos.y = WATER_LEVEL - 0.15; this.heading = heading; this.vel.set(0, 0, 0); this.yawRate = 0; this.syncMesh(0); return this; }
    this.pos.y = y ?? this.game.physics.groundHeight(x, z, 200, 0.5);
    if (y !== null && y !== undefined) this.pos.y = this.game.physics.groundHeight(x, z, y + 0.5, 1);
    this.heading = heading;
    this.vel.set(0, 0, 0);
    this.yawRate = 0;
    this.syncMesh(0);
    return this;
  }

  doorPos(out = new THREE.Vector3()) {
    const s = this.type.wid / 2 + 0.9;
    return out.set(this.pos.x + Math.cos(this.heading) * s, this.pos.y, this.pos.z - Math.sin(this.heading) * s);
  }

  update(dt) {
    if (this.mode === 'traffic' || this.mode === 'remote') return;
    if (this.mode === 'parked' && this.speed < 0.01 && this.pos.y > -50) return;
    if (this.type.air === 'plane') this.updatePlane(dt);
    else if (this.type.air === 'heli') this.updateHeli(dt);
    else if (this.type.boat) this.updateBoat(dt);
    else this.updateCar(dt);
  }

  // ------------------------------------------------------------- boats
  updateBoat(dt) {
    const t = this.type, c = this.controls, phys = this.game.physics, g = this.game;
    const sh = Math.sin(this.heading), ch = Math.cos(this.heading);
    let vf = this.vel.x * sh + this.vel.z * ch;
    let vl = this.vel.x * ch - this.vel.z * sh;
    const dead = this.destroyed;
    const thr = dead || !this.engineOn ? 0 : c.throttle;
    const brk = dead ? 0 : c.brake;
    const hp = 0.55 + 0.45 * (this.health / 1000);
    let a = 0;
    if (thr > 0) a += (vf < -0.5 ? t.brake : t.accel * hp * Math.max(0, 1 - Math.pow(Math.max(0, vf) / t.maxSpeed, 2))) * thr;
    if (brk > 0) a -= vf > 0.5 ? t.brake * brk : vf > -t.maxSpeed * 0.2 ? t.accel * 0.4 * brk : 0;
    a -= vf * 0.18 + Math.sign(vf) * 0.5;
    vf += a * dt;
    if (Math.abs(vf) < 0.05 && thr === 0 && brk === 0) vf = 0;
    const maxSteer = t.steer / (1 + Math.abs(vf) / 14);
    this.steerAngle = damp(this.steerAngle, (dead ? 0 : c.steer) * maxSteer, 5, dt);
    const target = (vf * Math.tan(this.steerAngle)) / t.wb * 1.6 + (dead ? 0 : c.steer) * Math.min(Math.abs(vf), 3) * 0.1 * Math.sign(vf || 1);
    this.yawRate = damp(this.yawRate, dead ? 0 : target, 2.6, dt);
    vl *= Math.exp(-t.grip * dt);
    this.heading += this.yawRate * dt;
    this.vel.x = sh * vf + ch * vl;
    this.vel.z = ch * vf - sh * vl;
    this.vel.y = 0;
    const px = this.pos.x, pz = this.pos.z;
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    // shores, quays and the world edge stop the boat
    const bx = this.pos.x + Math.sin(this.heading) * t.len * 0.42, bz = this.pos.z + Math.cos(this.heading) * t.len * 0.42;
    const sx = this.pos.x - Math.sin(this.heading) * t.len * 0.42, sz = this.pos.z - Math.cos(this.heading) * t.len * 0.42;
    const shallow = (x, z) => phys.groundHeight(x, z, WATER_LEVEL, 0.1) > WATER_LEVEL - 0.55 || Math.abs(x) > 1440 || Math.abs(z) > 1440;
    if (shallow(this.pos.x, this.pos.z) || shallow(bx, bz) || shallow(sx, sz)) {
      const imp = Math.hypot(this.vel.x, this.vel.z);
      this.pos.x = px; this.pos.z = pz;
      this.vel.x *= -0.25; this.vel.z *= -0.25;
      this.yawRate *= 0.5;
      if (imp > 7) { this.damage((imp - 6) * 14, { x: 0, y: 0.6, z: t.len * 0.4 }, null); this.onImpact(imp, bx, this.pos.y + 0.5, bz); }
    }
    this.collideStatic(dt);
    // float, trim and lean
    const spd = Math.abs(vf);
    const bob = Math.sin(g.time * 1.9 + this.id * 1.7) * 0.05 + Math.sin(g.time * 3.1 + this.id) * 0.02;
    if (dead) this.pos.y = damp(this.pos.y, WATER_LEVEL - 1.4, 0.5, dt);
    else this.pos.y = damp(this.pos.y, WATER_LEVEL - 0.15 + bob + clamp(spd * 0.004, 0, 0.1), 8, dt);
    this.pitch = damp(this.pitch, clamp(spd * 0.007 * (t.maxSpeed > 30 ? 1.3 : 1), 0, 0.16) + Math.sin(g.time * 1.4 + this.id) * 0.012, 3, dt);
    this.roll = damp(this.roll, clamp(-this.yawRate * spd * 0.012, -0.28, 0.28), 3, dt);
    this.onGround = true;
    this.slip = 0;
    if (g.fx && spd > 5 && !dead) {
      this.skidT -= dt;
      if (this.skidT <= 0) {
        this.skidT = 0.07;
        const k = -t.len * 0.5;
        g.fx.emit('splash', this.pos.x + Math.sin(this.heading) * k, WATER_LEVEL, this.pos.z + Math.cos(this.heading) * k, { count: spd > 14 ? 4 : 2 });
      }
    }
  }

  // ------------------------------------------------------------- cars
  updateCar(dt) {
    const t = this.type, c = this.controls, phys = this.game.physics;
    const sh = Math.sin(this.heading), ch = Math.cos(this.heading);
    let vf = this.vel.x * sh + this.vel.z * ch;
    let vl = this.vel.x * ch - this.vel.z * sh;
    const dead = this.destroyed || this.inWater > 1.2;
    const thr = dead || !this.engineOn ? 0 : c.throttle;
    const brk = dead ? 0 : c.brake;
    const g0 = phys.groundHeight(this.pos.x, this.pos.z, this.pos.y + 0.2, 0.9);
    this.onGround = this.pos.y <= g0 + 0.1;
    const hp = 0.55 + 0.45 * (this.health / 1000);
    const wet = this.game.env ? this.game.env.w.rain : 0;
    if (this.onGround) {
      let a = 0;
      if (thr > 0) {
        if (vf < -0.5) a += t.brake * thr;
        else a += t.accel * hp * thr * Math.max(0, 1 - Math.pow(Math.max(0, vf) / t.maxSpeed, 2.2));
      }
      if (brk > 0) {
        if (vf > 0.5) a -= t.brake * brk;
        else if (vf > -t.maxSpeed * 0.28) a -= t.accel * 0.55 * brk;
      }
      if (c.handbrake) a -= Math.sign(vf) * Math.min(Math.abs(vf) / Math.max(dt, 1e-3), 7);
      const drag = 0.35 + 0.00055 * vf * vf * (60 / t.maxSpeed);
      if (thr === 0 || vf < 0) a -= Math.sign(vf) * Math.min(Math.abs(vf) / Math.max(dt, 1e-3), drag);
      vf += a * dt;
      vf -= 9.81 * Math.sin(this.pitch) * dt;
      const maxSteer = t.steer / (1 + Math.abs(vf) / 24);
      this.steerAngle = damp(this.steerAngle, (dead ? 0 : c.steer) * maxSteer, 9, dt);
      const target = (vf * Math.tan(this.steerAngle)) / t.wb;
      const grip = t.grip * (c.handbrake ? 0.2 : 1) * (0.75 + 0.25 * hp) * (1 - wet * 0.28);
      let yt = target;
      if (c.handbrake && Math.abs(vf) > 6) yt += c.steer * Math.min(Math.abs(vf), 18) * 0.07;
      this.yawRate = damp(this.yawRate, yt, grip * 0.9, dt);
      vl *= Math.exp(-grip * dt);
      this.slip = Math.abs(vl) + (c.handbrake && Math.abs(vf) > 5 ? 4 : 0) + (thr > 0.9 && vf < 7 && vf > 0.2 && t.accel > 10 ? 4 : 0);
    } else {
      this.yawRate *= Math.exp(-0.6 * dt);
      this.slip = 0;
    }
    this.heading += this.yawRate * dt;
    this.vel.x = sh * vf + ch * vl;
    this.vel.z = ch * vf - sh * vl;

    // water
    if (g0 < WATER_LEVEL - 0.4 && this.pos.y < WATER_LEVEL + 0.2) {
      if (this.inWater === 0 && this.game.fx) this.game.fx.emit('splash', this.pos.x, WATER_LEVEL, this.pos.z, { count: 30 });
      this.inWater += dt;
      this.vel.multiplyScalar(Math.exp(-2.2 * dt));
      this.vel.y = Math.max(this.vel.y, -1.2);
      if (this.inWater > 4 && !this.destroyed) { this.destroyed = true; this.health = 0; this.engineOn = false; }
    } else this.inWater = 0;

    // vertical
    this.vel.y -= 16 * dt;
    this.pos.addScaledVector(this.vel, dt);
    const g1 = phys.groundHeight(this.pos.x, this.pos.z, this.pos.y + 0.2, 0.9);
    if (this.pos.y <= g1) {
      if (this.vel.y < -10 && !this.inWater) this.damage((-this.vel.y - 10) * 30, null, null);
      this.pos.y = g1;
      this.vel.y = Math.max(0, this.vel.y * -0.1);
    }
    // terrain attitude
    if (this.onGround) {
      const L = t.wb * 0.5, W = t.wid * 0.45;
      const hf = phys.groundHeight(this.pos.x + sh * L, this.pos.z + ch * L, this.pos.y + 1, 1);
      const hr = phys.groundHeight(this.pos.x - sh * L, this.pos.z - ch * L, this.pos.y + 1, 1);
      const hlft = phys.groundHeight(this.pos.x + ch * W, this.pos.z - sh * W, this.pos.y + 1, 1);
      const hrgt = phys.groundHeight(this.pos.x - ch * W, this.pos.z + sh * W, this.pos.y + 1, 1);
      this.pitch = damp(this.pitch, clamp(Math.atan2(hf - hr, 2 * L), -0.6, 0.6), 12, dt);
      this.roll = damp(this.roll, clamp(Math.atan2(hlft - hrgt, 2 * W), -0.5, 0.5), 12, dt);
    } else {
      this.pitch = damp(this.pitch, clamp(-this.vel.y * 0.02, -0.4, 0.4), 2, dt);
    }
    this.collideStatic(dt);
    if (this.pos.y < -60) { this.destroyed = true; this.health = 0; }
  }

  collideStatic() {
    const phys = this.game.physics;
    const sh = Math.sin(this.heading), ch = Math.cos(this.heading);
    const t = this.type;
    for (const c of this.circles) {
      const ox = sh * c.o, oz = ch * c.o;
      _c.x = this.pos.x + ox; _c.y = this.pos.y + 0.25; _c.z = this.pos.z + oz;
      const bx = _c.x, bz = _c.z;
      const h = phys.resolveCircle(_c, c.r, t.hgt, _hit);
      if (!h) continue;
      this.pos.x += _c.x - bx;
      this.pos.z += _c.z - bz;
      const vn = this.vel.x * h.nx + this.vel.z * h.nz;
      if (vn < 0) {
        const e = 0.22;
        const dvx = -(1 + e) * vn * h.nx, dvz = -(1 + e) * vn * h.nz;
        this.vel.x += dvx; this.vel.z += dvz;
        this.vel.x *= 0.96; this.vel.z *= 0.96;
        const I = (t.len * t.len) / 9;
        this.yawRate += clamp((oz * dvx - ox * dvz) / I, -2, 2) * 0.5;
        const imp = -vn;
        if (this.isAir && imp > 8) { this.damage(2000, null, null); return; }
        if (imp > 4.5) {
          const lx = (h.nx * ch - h.nz * sh) * -c.r, lz = (h.nx * sh + h.nz * ch) * -c.r + c.o;
          this.damage((imp - 4) * 16, { x: lx, y: 0.6, z: lz }, null);
          this.onImpact(imp, _c.x - h.nx * c.r, this.pos.y + 0.6, _c.z - h.nz * c.r);
        }
      }
    }
  }

  onImpact(strength, x, y, z) {
    const g = this.game;
    const now = performance.now();
    if (now - this.lastImpactT < 120) return;
    this.lastImpactT = now;
    if (g.fx) g.fx.emit('spark', x, y, z, { count: Math.min(30, Math.floor(strength * 2)) });
    if (g.audio) g.audio.impact(strength, this.pos);
    if (this.driver === 'player' && g.cameraCtl) g.cameraCtl.shake(Math.min(1, strength / 25));
    if (this.isBike && this.driver === 'player' && strength > 13 && g.player) g.player.ejectFromVehicle(this, strength);
  }

  damage(amount, localPoint, attacker) {
    if (this.destroyed) return;
    if (attacker) this.lastAttacker = attacker;
    this.health -= amount;
    if (localPoint && amount > 20) this.deform(localPoint, Math.min(1, amount / 300));
    if (this.health <= 0) this.explode(attacker || this.lastAttacker);
  }

  deform(p, s) {
    const bm = this.model.bodyMesh;
    if (!bm || this.isAir) return;
    if (!this.deformed) { bm.geometry = bm.geometry.clone(); this.deformed = true; }
    const pos = bm.geometry.attributes.position;
    const r = 1.2;
    let changed = false;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const d = Math.hypot(x - p.x, (y - p.y) * 0.7, z - p.z);
      if (d > r) continue;
      const k = (1 - d / r) * s * 0.28;
      const len = Math.hypot(x, z * 0.4) || 1;
      pos.setXYZ(i, x - (x / len) * k, y - k * 0.3, z - (z / Math.abs(z || 1)) * k * 0.6);
      changed = true;
    }
    if (changed) { pos.needsUpdate = true; bm.geometry.computeVertexNormals(); }
  }

  explode(attacker) {
    if (this.destroyed && this.exploded) return;
    this.destroyed = true;
    this.exploded = true;
    this.health = 0;
    this.engineOn = false;
    this.siren = false;
    this.vel.y += 7;
    this.yawRate += rand(-2, 2);
    this.mesh.traverse((o) => {
      if (o.isMesh && o.material && o.material !== charred && !o.material.blending) {
        if (o.material.isMeshPhysicalMaterial || o.material.isMeshStandardMaterial) o.material = charred;
      }
    });
    if (this.model.beam) this.model.beam.visible = false;
    if (this.game.combat) this.game.combat.explosion(this.pos.x, this.pos.y + 0.8, this.pos.z, attacker, this);
  }

  // ------------------------------------------------------------- planes
  updatePlane(dt) {
    const t = this.type, c = this.controls, phys = this.game.physics;
    const dead = this.destroyed;
    if (!dead && this.engineOn) this.throttleLevel = clamp(this.throttleLevel + c.throttle * 0.45 * dt, 0, 1);
    else this.throttleLevel = Math.max(0, this.throttleLevel - dt * 0.5);
    const thrust = t.accel * this.throttleLevel;
    const drag = t.accel * Math.pow(this.airSpeed / t.maxSpeed, 2);
    this.airSpeed += (thrust - drag - 9.81 * Math.sin(this.airPitch)) * dt;
    if (this.onGround && this.throttleLevel < 0.05 && c.throttle < 0) this.airSpeed -= 8 * dt;
    if (this.onGround) this.airSpeed -= Math.sign(this.airSpeed) * Math.min(Math.abs(this.airSpeed), 0.6 * dt);
    this.airSpeed = clamp(this.airSpeed, -3, t.maxSpeed * 1.15);
    const liftF = clamp((this.airSpeed - t.stall * 0.65) / (t.stall * 0.35), 0, 1);
    const g = phys.groundHeight(this.pos.x, this.pos.z, this.pos.y + 1, 1.5);
    if (this.onGround) {
      this.airRoll = damp(this.airRoll, 0, 6, dt);
      this.heading += -c.roll * 0.7 * dt * clamp(Math.abs(this.airSpeed) / 6, 0, 1) - c.yaw * 0.5 * dt * clamp(this.airSpeed / 6, 0, 1);
      if (liftF > 0.85 && c.pitch > 0) this.airPitch = Math.min(0.35, this.airPitch + c.pitch * 0.6 * dt);
      else this.airPitch = damp(this.airPitch, 0, 4, dt);
    } else {
      const ctrl = 0.35 + 0.65 * liftF;
      this.airPitch += c.pitch * 0.95 * t.turn * dt * ctrl * Math.cos(this.airRoll);
      this.airRoll += c.roll * 1.7 * t.turn * dt * ctrl;
      if (c.roll === 0) this.airRoll = damp(this.airRoll, 0, 0.6, dt);
      if (liftF < 0.5) this.airPitch = damp(this.airPitch, -0.5, 0.8, dt);
      this.airRoll = clamp(this.airRoll, -1.35, 1.35);
      this.airPitch = clamp(this.airPitch, -1.2, 1.2);
      this.heading -= (Math.tan(this.airRoll) * 9.81 / Math.max(this.airSpeed, 18)) * 0.9 * dt;
      this.heading -= c.yaw * 0.35 * dt;
      this.heading += c.pitch * Math.sin(this.airRoll) * -0.3 * dt;
    }
    const cp = Math.cos(this.airPitch);
    this.sink = liftF >= 0.98 ? damp(this.sink, 0, 2, dt) : this.sink + 9.81 * (1 - liftF) * dt;
    if (this.onGround) this.sink = 0;
    this.vel.set(Math.sin(this.heading) * cp * this.airSpeed, Math.sin(this.airPitch) * this.airSpeed - this.sink, Math.cos(this.heading) * cp * this.airSpeed);
    this.pos.addScaledVector(this.vel, dt);
    const g2 = phys.groundHeight(this.pos.x, this.pos.z, this.pos.y + 1, 2);
    const gearH = 0;
    if (this.pos.y <= g2 + gearH) {
      if (!this.onGround && (this.vel.y < -7 || Math.abs(this.airRoll) > 0.45 || this.airPitch < -0.25)) this.explode(null);
      this.pos.y = g2 + gearH;
      this.onGround = true;
      this.vel.y = 0;
      if (this.airPitch < 0) this.airPitch = 0;
    } else if (this.pos.y > g2 + 0.4) this.onGround = false;
    if (this.pos.y < WATER_LEVEL && g < WATER_LEVEL) { this.explode(null); this.inWater = 5; }
    void g;
    this.collideStatic(dt);
    const lim = 1480;
    if (Math.abs(this.pos.x) > lim || Math.abs(this.pos.z) > lim) { this.heading += Math.PI * dt * 0.5; }
    this.pitch = this.airPitch; this.roll = this.airRoll;
  }

  // ------------------------------------------------------------- helicopters
  updateHeli(dt) {
    const c = this.controls, phys = this.game.physics, t = this.type;
    const run = this.engineOn && !this.destroyed;
    this.rotor = clamp(this.rotor + (run ? dt / 2.5 : -dt / 5), 0, 1);
    const pw = this.rotor >= 0.85 ? 1 : 0;
    this.tiltP = damp(this.tiltP, c.pitch * 0.35 * pw, 3, dt);
    this.tiltR = damp(this.tiltR, c.roll * 0.3 * pw, 3, dt);
    const sh = Math.sin(this.heading), ch = Math.cos(this.heading);
    const af = this.tiltP * 30, ar = this.tiltR * 26;
    if (!this.onGround || c.lift > 0) {
      this.vel.x += (sh * af - ch * ar) * dt;
      this.vel.z += (ch * af + sh * ar) * dt;
    }
    const drag = Math.exp(-0.55 * dt);
    this.vel.x *= drag; this.vel.z *= drag;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs > t.maxSpeed) { this.vel.x *= t.maxSpeed / hs; this.vel.z *= t.maxSpeed / hs; }
    const vyT = pw ? c.lift * 9 : -14 * (1 - this.rotor);
    this.vel.y = damp(this.vel.y, vyT, pw ? 2.2 : 0.8, dt);
    this.heading += c.yaw * 1.3 * dt * pw;
    this.pos.addScaledVector(this.vel, dt);
    const g = phys.groundHeight(this.pos.x, this.pos.z, this.pos.y + 0.5, 1.5);
    if (this.pos.y <= g) {
      if (!this.onGround && this.vel.y < -9) this.explode(null);
      this.pos.y = g;
      this.vel.y = Math.max(0, this.vel.y);
      this.onGround = true;
      this.vel.x *= Math.exp(-4 * dt); this.vel.z *= Math.exp(-4 * dt);
    } else if (this.pos.y > g + 0.3) this.onGround = false;
    if (this.pos.y < WATER_LEVEL - 0.5) { this.inWater += dt; this.vel.multiplyScalar(0.9); if (this.inWater > 2) this.explode(null); }
    const before = hs;
    const h = phys.resolveCircle({ x: this.pos.x, y: this.pos.y + 0.5, z: this.pos.z }, 0.01, 2, _hit);
    if (h && before > 8) this.explode(null);
    else this.collideStatic(dt);
    this.pitch = -this.tiltP; this.roll = this.tiltR;
  }

  // ------------------------------------------------------------- visuals
  syncMesh(dt) {
    const m = this.model, t = this.type;
    this.mesh.position.copy(this.pos);
    // LOD: hide small parts and wheel shadows far from the camera
    const cam = this.game.gfx.camera.position;
    const far = (cam.x - this.pos.x) ** 2 + (cam.z - this.pos.z) ** 2 > 110 * 110;
    if (far !== this.lodFar) {
      this.lodFar = far;
      for (const d of m.details) d.visible = !far;
      for (const w of m.wheels) w.spin.children.forEach((c) => (c.castShadow = !far));
    }
    if (this.isAir) {
      this.mesh.rotation.set(-this.pitch, this.heading, this.roll);
      if (m.prop) m.prop.rotation.z += (this.engineOn ? 8 + this.throttleLevel * 50 : 0) * dt;
      if (m.rotor) m.rotor.rotation.y += this.rotor * 28 * dt;
      if (m.tailRotor) m.tailRotor.rotation.x += this.rotor * 40 * dt;
    } else {
      const vf = this.forwardSpeed;
      if (dt > 0) {
        const along = (vf - this.lastVf) / dt;
        this.lastVf = vf;
        const lat = vf * this.yawRate;
        const k = 120, d = 14;
        const tp = clamp(-along * 0.006 * t.roll, -0.08, 0.08);
        const tr = clamp(lat * 0.006 * t.roll, -0.09, 0.09);
        this.spv += ((tp - this.sp) * k - this.spv * d) * dt;
        this.sp += this.spv * dt;
        this.srv += ((tr - this.sr) * k - this.srv * d) * dt;
        this.sr += this.srv * dt;
      }
      let roll = this.roll;
      if (this.isBike) roll = this.onGround ? -clamp(Math.atan((vf * this.yawRate) / 9.81) * 0.9, -0.7, 0.7) : roll;
      this.mesh.rotation.set(-this.pitch, this.heading, roll);
      m.body.rotation.set(this.sp, 0, this.isBike ? 0 : this.sr);
      for (const w of m.wheels) {
        w.spin.rotation.x += (vf / t.wheelR) * dt;
        if (w.front) w.pivot.rotation.y = this.steerAngle;
      }
      // skids & tyre smoke
      const g = this.game;
      if (this.slip > 3.5 && this.onGround && this.speed > 3 && g.fx) {
        this.skidT -= dt;
        if (this.skidT <= 0) {
          this.skidT = 0.03;
          const sh = Math.sin(this.heading), ch = Math.cos(this.heading);
          const rz = -t.wb / 2, w2 = this.isBike ? 0 : t.wid / 2 - 0.25;
          for (const s of this.isBike ? [0] : [-1, 1]) {
            const x = this.pos.x + sh * rz + ch * s * w2, z = this.pos.z + ch * rz - sh * s * w2;
            g.fx.addSkid(x, this.pos.y, z, this.heading);
            if (Math.random() < 0.5) g.fx.emit('tire', x, this.pos.y + 0.3, z, { vx: this.vel.x, vz: this.vel.z });
          }
        }
      }
    }
    // lights
    const night = this.game.env ? this.game.env.night : 0;
    const braking = this.controls.brake > 0 && this.forwardSpeed > 0.5;
    const lit = !this.destroyed && (this.driver || this.mode === 'traffic');
    if (m.tailMat) m.tailMat.emissiveIntensity = this.destroyed ? 0 : braking ? 4 : lit && night > 0.3 ? 1.2 : 0.25;
    if (m.beam) m.beam.material.opacity = 0.45 * night;
    if (m.beam) m.beam.visible = !!lit && night > 0.2;
    if (m.sirens) {
      const on = this.siren && !this.destroyed;
      const ph = Math.floor(performance.now() / 140) % 4;
      m.sirens.red.emissiveIntensity = on && (ph === 0 || ph === 2) ? 6 : 0;
      m.sirens.blue.emissiveIntensity = on && (ph === 1 || ph === 3) ? 6 : 0;
    }
    // damage fx
    const g = this.game;
    if (g.fx && dt > 0 && !this.inWater) {
      const front = this.isAir ? 0 : t.len * 0.32;
      const sh = Math.sin(this.heading), ch = Math.cos(this.heading);
      const ex = this.pos.x + sh * front, ez = this.pos.z + ch * front, ey = this.pos.y + t.hgt * 0.7;
      if (this.destroyed) {
        if (Math.random() < dt * 8) g.fx.emit('smoke', ex, ey, ez, { dark: 0.9 });
        if (this.exploded && this.burnOut === undefined) this.burnOut = 8;
        if (this.burnOut > 0) { this.burnOut -= dt; if (Math.random() < dt * 30) g.fx.emit('fire', ex, ey - 0.3, ez); }
      } else if (this.health < 420) {
        if (Math.random() < dt * (this.health < 250 ? 14 : 6)) g.fx.emit('smoke', ex, ey, ez, { dark: this.health < 250 ? 0.8 : 0.2 });
        if (this.health < 160) {
          this.burn += dt;
          if (Math.random() < dt * 25) g.fx.emit('fire', ex, ey, ez);
          if (this.burn > 6) this.explode(this.lastAttacker);
        }
      }
    }
    void lerp; void vehicleSharedMaterials;
  }

  dispose() {
    this.game.scene.remove(this.mesh);
  }
}
