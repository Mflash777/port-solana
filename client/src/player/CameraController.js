// Third-person orbit camera with over-the-shoulder aiming, vehicle chase
// cam (auto-centering, speed FOV), hood cam, wall avoidance and shake.

import * as THREE from 'three';
import { clamp, damp, dampAngle, wrapAngle, lerp } from '../engine/MathUtils.js';

export class CameraController {
  constructor(game) {
    this.game = game;
    this.cam = game.gfx.camera;
    this.yaw = 0;
    this.pitch = 0.18;
    this.dist = 4.6;
    this.mode = 0;          // vehicle: 0 near, 1 far, 2 hood
    this.footMode = 0;      // on foot: 0 normal, 1 far
    this.shakeAmt = 0;
    this.idleT = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.cinematic = null; // {pos, target, until}
    this.fovBase = game.settings.get('fov');
    this.aimBlend = 0;
    this._v = new THREE.Vector3();
  }

  shake(a) { if (this.game.settings.get('cameraShake')) this.shakeAmt = Math.min(1.2, this.shakeAmt + a); }
  cycleMode() {
    if (this.game.player.vehicle) this.mode = (this.mode + 1) % 3;
    else this.footMode = (this.footMode + 1) % 2;
  }

  forward(out = this._v) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  setCinematic(pos, target, seconds) {
    this.cinematic = { pos: pos.clone(), target: target.clone(), until: performance.now() + seconds * 1000 };
  }

  update(dt) {
    const g = this.game, inp = g.input, pl = g.player, s = g.settings;
    const [mx, my] = inp.consumeMouse();
    const sens = 0.0022 * s.get('sensitivity') * (pl.aiming ? 0.6 : 1) * (pl.zoomed ? 0.25 : 1);
    this.yaw -= mx * sens;
    this.pitch += my * sens * (s.get('invertY') ? -1 : 1);
    if (mx !== 0 || my !== 0) this.idleT = 0; else this.idleT += dt;
    const veh = pl.vehicle;
    this.pitch = clamp(this.pitch, -1.2, 1.35);
    if (this.cinematic) {
      if (performance.now() > this.cinematic.until) this.cinematic = null;
      else {
        this.cam.position.lerp(this.cinematic.pos, 1 - Math.exp(-dt * 2));
        this.cam.lookAt(this.cinematic.target);
        return;
      }
    }
    this.aimBlend = damp(this.aimBlend, pl.aiming && !veh ? 1 : 0, 12, dt);
    let target, dist, height, side = 0;
    if (veh) {
      const t = veh.type;
      const size = Math.max(t.len, t.air ? 10 : 0);
      dist = this.mode === 1 ? size * 1.6 + 6 : size * 0.95 + 3.4;
      height = t.air ? 2.6 : t.hgt * 0.6 + 1.1;
      target = this._v.set(veh.pos.x, veh.pos.y + height, veh.pos.z).clone();
      // auto-centre behind the vehicle when the mouse is idle and moving
      const sp = veh.isAir ? veh.vel.length() : veh.speed;
      if (this.idleT > 1.2 && sp > 3) {
        let hd = veh.heading;
        if (!veh.isAir && veh.forwardSpeed < -2) hd += Math.PI;
        this.yaw = dampAngle(this.yaw, hd, 2.2, dt);
        this.pitch = damp(this.pitch, veh.isAir ? 0.12 + veh.pitch * -0.5 : 0.14, 1.5, dt);
      }
      const fovT = this.fovBase + clamp(sp / 60, 0, 1) * 14;
      if (Math.abs(this.cam.fov - fovT) > 0.05) { this.cam.fov = damp(this.cam.fov, fovT, 3, dt); this.cam.updateProjectionMatrix(); }
      if (this.mode === 2 && !veh.isAir) {
        const sh = Math.sin(veh.heading), ch = Math.cos(veh.heading);
        this.cam.position.set(veh.pos.x + sh * (t.len * 0.1), veh.pos.y + t.hgt * 0.85, veh.pos.z + ch * (t.len * 0.1));
        this.cam.rotation.order = 'YXZ';
        this.cam.rotation.set(-this.pitch * 0.4 + veh.pitch * -1, veh.heading + Math.PI + wrapAngle(this.yaw - veh.heading) * 0.6, -veh.roll * 0.5);
        this.applyShake(dt);
        return;
      }
    } else {
      dist = (this.footMode ? 6.5 : 4.3) * lerp(1, 0.48, this.aimBlend) * (pl.swimming ? 1.2 : 1);
      height = pl.crouching ? 1.15 : 1.55;
      side = 0.55 * this.aimBlend;
      target = new THREE.Vector3(pl.position.x, pl.position.y + height, pl.position.z);
      if (!this.cam.fov || Math.abs(this.cam.fov - this.fovBase * (pl.zoomed ? 0.3 : 1)) > 0.05) {
        this.cam.fov = damp(this.cam.fov, this.fovBase * (pl.zoomed ? 0.3 : 1) - this.aimBlend * 8, 10, dt);
        this.cam.updateProjectionMatrix();
      }
    }
    if (pl.zoomed) dist = 0.3;
    const cp = Math.cos(this.pitch), spch = Math.sin(this.pitch);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const rx = -fz, rz = fx; // right vector
    const want = new THREE.Vector3(
      target.x - fx * cp * dist + rx * side,
      target.y + spch * dist,
      target.z - fz * cp * dist + rz * side,
    );
    const lookAt = target.clone().add(new THREE.Vector3(rx * side, 0, rz * side));
    // collision: pull camera in front of walls / terrain
    const phys = g.physics;
    const t = phys.segmentHit(lookAt.x, lookAt.y, lookAt.z, want.x, want.y, want.z, 'prop');
    if (t >= 0) want.lerpVectors(lookAt, want, Math.max(0.05, t - 0.06));
    const gy = phys.groundHeight(want.x, want.z, want.y + 0.5, 0.6) + 0.35;
    if (want.y < gy) want.y = gy;
    const k = veh ? 1 - Math.exp(-dt * 14) : 1 - Math.exp(-dt * 22);
    this.cam.position.lerp(want, k);
    const far = new THREE.Vector3(this.cam.position.x + fx * cp * 60, this.cam.position.y - spch * 60, this.cam.position.z + fz * cp * 60);
    lookAt.y += veh ? 0.4 : 0;
    lookAt.lerp(far, this.aimBlend);
    this.cam.lookAt(lookAt);
    this.applyShake(dt);
  }

  sanitize() {
    const c = this.cam.position;
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.z)) {
      const p = this.game.player.position;
      c.set(p.x, p.y + 4, p.z - 6);
      this.cam.lookAt(p.x, p.y + 1.5, p.z);
      this.yaw = Number.isFinite(this.yaw) ? this.yaw : 0;
      this.pitch = Number.isFinite(this.pitch) ? this.pitch : 0.2;
    }
  }

  applyShake(dt) {
    this.sanitize();
    if (this.shakeAmt > 0.001) {
      const a = this.shakeAmt * 0.08;
      this.cam.position.x += (Math.random() - 0.5) * a;
      this.cam.position.y += (Math.random() - 0.5) * a;
      this.cam.rotation.z += (Math.random() - 0.5) * a * 0.3;
      this.shakeAmt *= Math.exp(-dt * 6);
    }
  }

  // ray through the screen centre
  aimRay(origin, dir) {
    origin.copy(this.cam.position);
    this.cam.getWorldDirection(dir);
    return { origin, dir };
  }
}
