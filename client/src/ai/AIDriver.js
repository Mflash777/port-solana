// Steering brain for physics-driven NPC vehicles (police pursuit, fleeing
// targets, racers): A* over the road graph, lane-aware waypoints, direct
// pursuit with target leading, obstacle feelers and stuck recovery.

import * as THREE from 'three';
import { clamp, wrapAngle, rand } from '../engine/MathUtils.js';

const _t = new THREE.Vector3();

export class AIDriver {
  constructor(game, vehicle, opts = {}) {
    this.game = game;
    this.v = vehicle;
    this.mode = opts.mode || 'goto';   // goto | pursue | flee | race
    this.target = opts.target || null; // Vector3 | () => Vector3 | vehicle
    this.speedMul = opts.speedMul ?? 1;
    this.aggressive = !!opts.aggressive;
    this.path = [];
    this.idx = 0;
    this.repathT = 0;
    this.stuckT = 0;
    this.reverseT = 0;
    this.lastSteer = 0;
    this.arriveDist = opts.arriveDist ?? 8;
    this.stopNear = opts.stopNear ?? 0;
    this.fleeGoal = null;
    this.waypoints = opts.waypoints || null; // race checkpoints
    this.wpIdx = 0;
    vehicle.engineOn = true;
    vehicle.mode = 'physics';
  }

  targetPos(out) {
    const t = this.target;
    if (!t) return null;
    if (typeof t === 'function') return out.copy(t());
    if (t.pos) return out.copy(t.pos);
    return out.copy(t);
  }

  update(dt) {
    const v = this.v, g = this.game, c = v.controls;
    if (v.destroyed) { c.throttle = 0; c.brake = 0; return; }
    let tgt = null;
    if (this.mode === 'race' && this.waypoints) {
      tgt = _t.copy(this.waypoints[Math.min(this.wpIdx, this.waypoints.length - 1)]);
      if (Math.hypot(tgt.x - v.pos.x, tgt.z - v.pos.z) < 14 && this.wpIdx < this.waypoints.length) this.wpIdx++;
    } else if (this.mode === 'flee') {
      const threat = this.targetPos(_t);
      this.repathT -= dt;
      if (!this.fleeGoal || this.repathT < -3 || Math.hypot(this.fleeGoal.x - v.pos.x, this.fleeGoal.z - v.pos.z) < 40) {
        const dx = v.pos.x - threat.x, dz = v.pos.z - threat.z, d = Math.hypot(dx, dz) || 1;
        const a = Math.atan2(dx / d, dz / d) + rand(-0.7, 0.7);
        this.fleeGoal = new THREE.Vector3(v.pos.x + Math.sin(a) * 300, 0, v.pos.z + Math.cos(a) * 300);
        this.fleeGoal.x = clamp(this.fleeGoal.x, -760, 1140); this.fleeGoal.z = clamp(this.fleeGoal.z, -760, 1140);
        this.repathT = 0;
      }
      tgt = _t.copy(this.fleeGoal);
    } else tgt = this.targetPos(_t);
    if (!tgt) { c.throttle = 0; c.brake = 1; return; }

    const dist = Math.hypot(tgt.x - v.pos.x, tgt.z - v.pos.z);
    // decide between graph path and direct steering
    const direct = dist < 60 && g.physics.lineOfSight(v.pos.x, v.pos.y + 1, v.pos.z, tgt.x, tgt.y + 1, tgt.z);
    let aimX = tgt.x, aimZ = tgt.z;
    if (this.mode === 'pursue' && this.target && this.target.vel) {
      aimX += this.target.vel.x * Math.min(1.2, dist / 25);
      aimZ += this.target.vel.z * Math.min(1.2, dist / 25);
    }
    if (!direct && this.mode !== 'race') {
      this.repathT -= dt;
      if (this.repathT <= 0 || this.idx >= this.path.length) {
        this.repathT = 1.5;
        const roads = g.roads;
        this.path = roads.path(roads.nearestNode(v.pos.x, v.pos.z), roads.nearestNode(tgt.x, tgt.z));
        this.idx = 0;
        // skip nodes behind us
        if (this.path.length > 1) {
          const n0 = this.path[0], n1 = this.path[1];
          const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
          if ((n0.x - v.pos.x) * fx + (n0.z - v.pos.z) * fz < 0 && (n1.x - v.pos.x) * fx + (n1.z - v.pos.z) * fz > 0) this.idx = 1;
        }
      }
      if (this.idx < this.path.length) {
        const n = this.path[this.idx];
        const next = this.path[this.idx + 1];
        let ox = 0, oz = 0;
        if (next) { const dx = next.x - n.x, dz = next.z - n.z, d = Math.hypot(dx, dz) || 1; ox = (-dz / d) * 3; oz = (dx / d) * 3; }
        aimX = n.x + ox; aimZ = n.z + oz;
        if (Math.hypot(aimX - v.pos.x, aimZ - v.pos.z) < 11) this.idx++;
      }
    }
    // steering
    const desired = Math.atan2(aimX - v.pos.x, aimZ - v.pos.z);
    const fwdSpeed = v.forwardSpeed;
    let diff = wrapAngle(desired - v.heading);
    let steer = clamp(diff * 2.4, -1, 1);
    let speedT = v.type.maxSpeed * this.speedMul * (this.mode === 'pursue' ? 0.95 : 0.8);
    speedT *= clamp(1 - Math.abs(diff) * 0.75, 0.22, 1);
    if (this.stopNear && dist < this.stopNear) speedT = 0;
    if (this.mode === 'goto' && dist < this.arriveDist) speedT = 0;

    // feelers against walls
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    const look = 5 + Math.abs(fwdSpeed) * 0.7;
    const y = v.pos.y + 0.8;
    const ph = g.physics;
    const hitC = ph.segmentHit(v.pos.x, y, v.pos.z, v.pos.x + fx * look, y, v.pos.z + fz * look);
    if (hitC >= 0) {
      const aL = v.heading + 0.6, aR = v.heading - 0.6;
      const hl = ph.segmentHit(v.pos.x, y, v.pos.z, v.pos.x + Math.sin(aL) * look, y, v.pos.z + Math.cos(aL) * look);
      const hr = ph.segmentHit(v.pos.x, y, v.pos.z, v.pos.x + Math.sin(aR) * look, y, v.pos.z + Math.cos(aR) * look);
      const left = hl < 0 ? 2 : hl, right = hr < 0 ? 2 : hr;
      steer = clamp(steer + (left > right ? 0.8 : -0.8), -1, 1);
      if (hitC < 0.35) speedT = Math.min(speedT, 6);
    }
    // other vehicles in front (not our target)
    for (const o of g.vehicles.list) {
      if (o === v || o === this.target || (this.target && this.target === g.player && o === g.player.vehicle && this.aggressive)) continue;
      const dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z;
      if (Math.abs(dx) > 25 || Math.abs(dz) > 25) continue;
      const f = dx * fx + dz * fz, l = dx * fz - dz * fx;
      if (f > 0 && f < look + 6 && Math.abs(l) < 2.6) { steer += l > 0 ? -0.5 : 0.5; if (f < 8) speedT = Math.min(speedT, Math.max(4, o.speed)); }
    }
    steer = clamp(steer, -1, 1);

    // stuck recovery
    if (this.reverseT > 0) {
      this.reverseT -= dt;
      c.throttle = 0; c.brake = 1; c.steer = -this.lastSteer; c.handbrake = false;
      return;
    }
    if (speedT > 3 && v.speed < 1.2) {
      this.stuckT += dt;
      if (this.stuckT > 1.3) { this.stuckT = 0; this.reverseT = 1.3; this.lastSteer = steer >= 0 ? 1 : -1; this.repathT = 0; }
    } else this.stuckT = Math.max(0, this.stuckT - dt);

    c.steer = steer;
    if (speedT < 0.5) { c.throttle = 0; c.brake = fwdSpeed > 1 ? 1 : 0; c.handbrake = Math.abs(fwdSpeed) <= 1; return; }
    if (fwdSpeed < speedT - 1) { c.throttle = 1; c.brake = 0; }
    else if (fwdSpeed > speedT + 3) { c.throttle = 0; c.brake = 1; }
    else { c.throttle = 0.3; c.brake = 0; }
    c.handbrake = this.aggressive && Math.abs(diff) > 1.2 && fwdSpeed > 14;
  }
}
