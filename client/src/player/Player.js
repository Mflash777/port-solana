// The protagonist: on-foot locomotion (walk/run/sprint/crouch/jump/swim),
// animation blending, vehicle entry/exit and carjacking, driving & flight
// controls, weapons, health/armour, knock-downs, death and arrest.

import * as THREE from 'three';
import { Humanoid, CH, NCH, poseLocomotion, applyLayers } from './Humanoid.js';
import { WEAPONS, WEAPON_BY_ID } from '../combat/Weapons.js';
import { clamp, damp, dampAngle, wrapAngle, lerp } from '../engine/MathUtils.js';
import { WATER_LEVEL } from '../world/Layout.js';

const _v = new THREE.Vector3();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();

export class Player {
  constructor(game) {
    this.game = game;
    this.rig = new Humanoid();
    this.rig.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    game.scene.add(this.rig.root);
    this.position = new THREE.Vector3(0, 0.15, 0);
    this.vel = new THREE.Vector3();
    this.heading = 0;
    this.grounded = true;
    this.health = 200; this.maxHealth = 200;
    this.armor = 0;
    this.stamina = 1;
    this.money = 2500;
    this.alive = true;
    this.state = 'foot'; // foot | vehicle | knocked | dead | busted | entering
    this.vehicle = null;
    this.crouching = false;
    this.walking = false;
    this.swimming = false;
    this.hidden = false; this.hiddenT = 0; this.climbAnim = 0;
    this.aiming = false;
    this.zoomed = false;
    this.phase = 0;
    this.stepSide = 0;
    this.layers = { crouch: 0, jump: 0, swim: 0, sit: 0, ride: 0, aim: 0, punch: 0, cower: 0, dead: 0, handsUp: 0, rifle: false, aimPitch: 0, swimPhase: 0 };
    this.ch = new Float32Array(NCH);
    this.knockT = 0;
    this.deadT = 0;
    this.enterT = 0; this.enterTarget = null;
    this.weapons = { fists: { owned: true, clip: 0, ammo: 0 } };
    for (const w of WEAPONS) if (!this.weapons[w.id]) this.weapons[w.id] = { owned: false, clip: 0, ammo: 0 };
    this.give('pistol', 48);
    this.current = 'pistol';
    this.fireCd = 0; this.reloadT = 0; this.punchT = 0;
    this.lastDamageT = 0;
    this.stats = { kills: 0, copKills: 0, shots: 0, hits: 0, driven: 0, walked: 0, flown: 0, time: 0, escapes: 0, crashes: 0, maxWanted: 0, packages: 0 };
    this.skills = { driving: 0.25, shooting: 0.2, stamina: 0.3, flying: 0.1 };
    // gun prop in the right hand
    this.gun = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.32).translate(0, -0.03, 0.12), new THREE.MeshStandardMaterial({ color: 0x1b1b1b, metalness: 0.7, roughness: 0.35 }));
    this.gun.castShadow = true;
    this.rig.R.hand.add(this.gun);
    this.gun.rotation.x = Math.PI / 2;
  }

  get weapon() { return WEAPON_BY_ID[this.current]; }

  give(id, ammo = 0) {
    const w = WEAPON_BY_ID[id], s = this.weapons[id];
    if (!w) return;
    s.owned = true;
    if (w.melee) return;
    s.ammo += ammo;
    if (s.clip === 0) { const take = Math.min(w.clip, s.ammo); s.clip = take; s.ammo -= take; }
  }

  teleport(x, z, y = null, heading = 0) {
    if (this.vehicle) this.exitVehicle(true);
    this.position.set(x, 0, z);
    this.position.y = y ?? this.game.physics.groundHeight(x, z, 300, 1);
    this.vel.set(0, 0, 0);
    this.heading = heading;
    this.game.cameraCtl.yaw = heading;
  }

  // ------------------------------------------------------------------ update
  update(dt) {
    const g = this.game;
    this.stats.time += dt;
    this.fireCd -= dt;
    this.punchT = Math.max(0, this.punchT - dt);
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) this.finishReload(); }
    if (this.state === 'dead' || this.state === 'busted') { this.deadT += dt; this.animate(dt, 0); return; }
    if (this.state === 'knocked') { this.updateKnocked(dt); return; }
    if (this.state === 'entering') { this.updateEntering(dt); return; }
    if (this.state === 'ladder' || this.state === 'hiding') { this.animate(dt, this.climbAnim || 0); return; }
    if (this.vehicle) { this.updateVehicle(dt); return; }
    this.updateFoot(dt);
    // regen to half health
    if (performance.now() - this.lastDamageT > 8000 && this.health < this.maxHealth * 0.5) this.health = Math.min(this.maxHealth * 0.5, this.health + dt * 4);
  }

  updateFoot(dt) {
    const g = this.game, inp = g.input, cam = g.cameraCtl, phys = g.physics;
    const wheelOpen = g.hud && g.hud.wheelOpen;
    let fwd = inp.axis('KeyS', 'KeyW'), str = inp.axis('KeyA', 'KeyD');
    if (inp.pressed('KeyC')) this.crouching = !this.crouching;
    if (inp.pressed('KeyX')) this.walking = !this.walking;
    this.aiming = (inp.buttons[2] && !wheelOpen) && this.current !== 'grenade';
    this.zoomed = this.aiming && this.weapon.zoom;
    const sprint = inp.isDown('ShiftLeft') || inp.isDown('ShiftRight');
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    let mx = fx * fwd - fz * str, mz = fz * fwd + fx * str;
    const ml = Math.hypot(mx, mz);
    if (ml > 0) { mx /= ml; mz /= ml; }
    let speed = this.crouching ? 1.7 : this.walking ? 1.8 : 4.7;
    if (sprint && ml > 0 && !this.crouching && this.stamina > 0.05 && !this.aiming) {
      speed = 7.4 + this.skills.stamina * 1.2;
      this.stamina = Math.max(0, this.stamina - dt * (0.12 - this.skills.stamina * 0.06));
      this.skills.stamina = Math.min(1, this.skills.stamina + dt * 0.0008);
    } else this.stamina = Math.min(1, this.stamina + dt * 0.18);
    if (this.aiming) speed = Math.min(speed, 2.6);
    if (this.swimming) speed = sprint ? 3.4 : 2.1;
    const accel = this.grounded || this.swimming ? 12 : 2.5;
    this.vel.x = damp(this.vel.x, mx * speed * (ml > 0 ? 1 : 0), accel, dt);
    this.vel.z = damp(this.vel.z, mz * speed * (ml > 0 ? 1 : 0), accel, dt);
    if (this.aiming || (this.fireCd > -0.4 && this.current !== 'fists' && !this.swimming)) this.heading = dampAngle(this.heading, cam.yaw, 20, dt);
    else if (ml > 0) this.heading = dampAngle(this.heading, Math.atan2(mx, mz), 10, dt);

    if (inp.pressed('Space') && this.grounded && !this.swimming) {
      this.vel.y = 5.6;
      this.grounded = false;
      this.crouching = false;
    }
    // integrate
    if (!this.swimming) this.vel.y -= 20 * dt;
    this.position.addScaledVector(this.vel, dt);
    const gy = phys.groundHeight(this.position.x, this.position.z, this.position.y + 0.1, 0.55);
    // water
    const depth = WATER_LEVEL - gy;
    if (depth > 1.35 && this.position.y < WATER_LEVEL - 0.6) {
      if (!this.swimming && g.fx) g.fx.emit('splash', this.position.x, WATER_LEVEL, this.position.z, { count: 16 });
      if (!this.swimming && g.audio) g.audio.splash();
      this.swimming = true;
      this.crouching = false;
    } else if (this.swimming && depth < 1.1) this.swimming = false;
    if (this.swimming) {
      this.position.y = damp(this.position.y, WATER_LEVEL - 1.25, 6, dt);
      this.vel.y = 0;
      this.grounded = false;
    } else if (this.position.y <= gy) {
      if (this.vel.y < -15) this.damage((-this.vel.y - 15) * 9, null, 'fall');
      this.position.y = gy;
      this.vel.y = 0;
      this.grounded = true;
    } else if (this.position.y > gy + 0.25) this.grounded = false;
    if (this.grounded && this.position.y > gy && this.position.y - gy < 0.25) this.position.y = gy;
    phys.resolveCircle(this.position, 0.33, this.crouching ? 1.2 : 1.8);
    // push out of vehicles
    for (const v of g.vehicles.list) {
      if (Math.abs(v.pos.x - this.position.x) > 8 || Math.abs(v.pos.z - this.position.z) > 8) continue;
      if (this.position.y > v.pos.y + v.type.hgt - 0.2) {
        // standing on the roof
        continue;
      }
      const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
      for (const c of v.circles) {
        const cx = v.pos.x + sh * c.o, cz = v.pos.z + ch * c.o;
        const dx = this.position.x - cx, dz = this.position.z - cz, d = Math.hypot(dx, dz), r = c.r + 0.33;
        if (d < r && d > 1e-4) { this.position.x += (dx / d) * (r - d); this.position.z += (dz / d) * (r - d); }
      }
    }
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.stats.walked += hs * dt;
    this.phase += dt * (hs * 2.4 + (this.swimming ? 3 : 0));
    // footsteps
    const side = Math.sin(this.phase) > 0 ? 1 : -1;
    if (side !== this.stepSide && hs > 0.8 && this.grounded) { this.stepSide = side; g.audio && g.audio.footstep(hs); }

    // interactions
    if (inp.pressed('KeyF')) this.tryEnterVehicle();
    this.handleWeapons(dt);
    this.animate(dt, hs);
  }

  handleWeapons(dt) {
    const g = this.game, inp = g.input;
    if (g.hud && g.hud.wheelOpen) return;
    for (let k = 0; k < 7; k++) if (inp.pressed('Digit' + (k + 1))) this.selectWeapon(WEAPONS[k].id);
    if (inp.wheel) this.cycleWeapon(inp.wheel);
    if (inp.pressed('KeyR')) this.reload();
    const w = this.weapon;
    const trigger = w.auto ? inp.buttons[0] : inp.btnPressed[0];
    if (trigger && this.fireCd <= 0 && this.reloadT <= 0 && !this.swimming) {
      if (w.melee) { this.punch(); }
      else if (w.throwable) { this.throwGrenade(); }
      else this.fire();
    }
  }

  selectWeapon(id) {
    if (!this.weapons[id] || !this.weapons[id].owned) return;
    if (id !== 'fists' && !WEAPON_BY_ID[id].melee && this.weapons[id].clip + this.weapons[id].ammo <= 0) return;
    this.current = id;
    this.reloadT = 0;
    this.game.audio && this.game.audio.ui('tick');
  }
  cycleWeapon(dir) {
    const owned = WEAPONS.filter((w) => this.weapons[w.id].owned && (w.melee || this.weapons[w.id].clip + this.weapons[w.id].ammo > 0));
    let i = owned.findIndex((w) => w.id === this.current);
    i = (i + (dir > 0 ? 1 : -1) + owned.length) % owned.length;
    this.selectWeapon(owned[i].id);
  }
  reload() {
    const w = this.weapon, s = this.weapons[this.current];
    if (w.melee || w.throwable || s.clip >= w.clip || s.ammo <= 0 || this.reloadT > 0) return;
    this.reloadT = w.id === 'shotgun' ? 1.6 : w.id === 'sniper' ? 2 : 1.2;
    this.game.audio && this.game.audio.reload();
  }
  finishReload() {
    const w = this.weapon, s = this.weapons[this.current];
    const take = Math.min(w.clip - s.clip, s.ammo);
    s.clip += take; s.ammo -= take;
  }

  fire() {
    const g = this.game, w = this.weapon, s = this.weapons[this.current];
    if (s.clip <= 0) {
      if (s.ammo > 0) this.reload();
      else { g.audio && g.audio.ui('empty'); this.fireCd = 0.3; }
      return;
    }
    s.clip--;
    this.fireCd = w.rate;
    this.stats.shots++;
    this.skills.shooting = Math.min(1, this.skills.shooting + 0.0015);
    const muzzle = this.muzzlePos(_o);
    const aim = this.aimPoint(_v);
    const spread = w.spread * (this.aiming ? 1 : 2.2) * (1.4 - this.skills.shooting * 0.6) * (Math.hypot(this.vel.x, this.vel.z) > 3 ? 1.6 : 1);
    _d.subVectors(aim, muzzle).normalize();
    g.combat.fire('player', muzzle, _d, w, spread);
    if (g.cameraCtl) g.cameraCtl.shake(w.id === 'shotgun' || w.id === 'sniper' ? 0.25 : 0.06);
    if (s.clip === 0 && s.ammo > 0) this.reload();
  }

  throwGrenade() {
    const g = this.game, s = this.weapons.grenade;
    if (s.clip <= 0) { if (s.ammo > 0) { s.clip = 1; s.ammo--; } else return; }
    s.clip--;
    if (s.ammo > 0) { s.clip = 1; s.ammo--; }
    this.fireCd = 1;
    const cam = g.cameraCtl;
    const dir = new THREE.Vector3(Math.sin(cam.yaw) * Math.cos(cam.pitch - 0.35), Math.sin(-cam.pitch + 0.35) + 0.25, Math.cos(cam.yaw) * Math.cos(cam.pitch - 0.35)).normalize();
    g.combat.throwGrenade('player', this.position.clone().add(new THREE.Vector3(0, 1.7, 0)), dir.multiplyScalar(17));
    this.punchT = 0.35;
    if (s.clip + s.ammo <= 0) this.current = 'pistol';
  }

  punch() {
    const g = this.game;
    this.fireCd = this.weapon.rate;
    this.punchT = 0.28;
    g.audio && g.audio.whoosh();
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const ped = g.peds.nearestTarget(this.position.x + fx * 1.0, this.position.z + fz * 1.0, 1.3);
    if (ped) {
      g.peds.damage(ped, this.weapon.dmg, 'player', this.position, true);
      g.audio && g.audio.punch();
    }
  }

  muzzlePos(out) {
    this.rig.R.hand.getWorldPosition(out);
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    out.x += fx * 0.35; out.z += fz * 0.35;
    if (this.vehicle) out.set(this.vehicle.pos.x, this.vehicle.pos.y + this.vehicle.type.hgt * 0.8, this.vehicle.pos.z);
    return out;
  }

  aimPoint(out) {
    const g = this.game;
    const cam = g.gfx.camera;
    const o = cam.position, d = new THREE.Vector3();
    cam.getWorldDirection(d);
    const max = 300;
    let best = g.physics.raycast(o.x, o.y, o.z, d.x, d.y, d.z, max);
    const hit = g.combat.raycastEntities(o, d, best, this.vehicle);
    if (hit) best = hit.t;
    out.copy(o).addScaledVector(d, best);
    // never aim behind the shooter
    const toAim = _d.subVectors(out, this.position);
    if (toAim.dot(d) < 0) out.copy(o).addScaledVector(d, 30);
    return out;
  }

  // ------------------------------------------------------------------ vehicles
  tryEnterVehicle() {
    const g = this.game;
    let best = null, bd = 25;
    for (const v of g.vehicles.list) {
      if (v.mode === 'remote' || (v.destroyed && v.exploded)) continue;
      const door = v.doorPos(_v);
      const d1 = door.distanceToSquared(this.position);
      const d2 = (v.pos.x - this.position.x) ** 2 + (v.pos.z - this.position.z) ** 2 - (v.boundR + 1.5) ** 2;
      const d = Math.min(d1, d2 + 9);
      if (d < bd && Math.abs(v.pos.y - this.position.y) < 3) { bd = d; best = v; }
    }
    if (!best) return;
    if (best.destroyed) { g.hud.notify('This vehicle is wrecked.', 'warn'); return; }
    this.state = 'entering';
    this.enterT = 0;
    this.enterTarget = best;
    this.enterFrom = this.position.clone();
  }

  updateEntering(dt) {
    const v = this.enterTarget;
    this.enterT += dt;
    const door = v.doorPos(_v);
    const k = Math.min(1, this.enterT / 0.45);
    this.position.lerpVectors(this.enterFrom, door, k);
    this.heading = dampAngle(this.heading, Math.atan2(v.pos.x - door.x, v.pos.z - door.z), 12, dt);
    this.animate(dt, 3);
    if (this.enterT >= 0.5) this.enterVehicle(v);
  }

  enterVehicle(v) {
    const g = this.game;
    if (v.mode === 'traffic' || (v.driver && v.driver !== 'player')) {
      // carjack
      const wasCop = v.isPolice;
      if (g.traffic) g.traffic.detach(v, false);
      if (v.police) g.police.releaseUnit(v);
      const door = v.doorPos(new THREE.Vector3());
      const ped = g.peds.spawn(wasCop ? 'cop' : 'civ', door.x + 1, door.z + 1);
      if (ped) { ped.state = 'flee'; ped.fleeFrom = this.position.clone(); ped.timer = 12; g.audio && g.audio.voice(ped, 'angry'); }
      g.police.reportCrime(wasCop ? 'stealCop' : 'carjack', v.pos, 1);
    } else if (v.mode === 'parked' && !v.missionTag && Math.random() < 0.25 && v.typeKey !== 'police') {
      g.audio && g.audio.alarm(v);
      g.police.reportCrime('steal', v.pos, 1);
    }
    this.state = 'vehicle';
    this.vehicle = v;
    v.driver = 'player';
    v.mode = 'physics';
    v.engineOn = !v.destroyed;
    v.controls.handbrake = false;
    v.keep = true;
    this.crouching = false; this.aiming = false;
    if (v.isBike) {
      v.model.body.add(this.rig.root);
      this.rig.root.position.set(0, 0.1, -0.35);
      this.rig.root.rotation.set(0, 0, 0);
    } else this.rig.root.visible = false;
    g.hud && g.hud.showVehicleName(v.type.name);
    g.audio && g.audio.enterVehicle(v);
    g.events.emit('enterVehicle', v);
    if (v.isAir) g.hud.notify(v.type.air === 'plane'
      ? 'Plane: <kbd>Shift</kbd>/<kbd>Space</kbd> throttle, <kbd>W</kbd>/<kbd>S</kbd> pitch, <kbd>A</kbd>/<kbd>D</kbd> roll, <kbd>Q</kbd>/<kbd>E</kbd> rudder.'
      : 'Helicopter: <kbd>Shift</kbd> climb, <kbd>Space</kbd> descend, <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> fly, <kbd>Q</kbd>/<kbd>E</kbd> turn.', 'info', 7);
  }

  exitVehicle(instant = false) {
    const g = this.game, v = this.vehicle;
    if (!v) return;
    const fast = v.speed > 9 && !instant;
    v.driver = null;
    v.controls.throttle = 0; v.controls.brake = 0; v.controls.steer = 0;
    v.controls.handbrake = !fast; v.controls.lift = 0; v.controls.pitch = 0; v.controls.roll = 0; v.controls.yaw = 0;
    if (!v.isAir) v.engineOn = false;
    this.vehicle = null;
    this.state = 'foot';
    if (this.rig.root.parent !== g.scene) g.scene.add(this.rig.root);
    this.rig.root.visible = true;
    const door = v.doorPos(_v);
    this.position.copy(door);
    this.position.y = Math.max(v.pos.y, g.physics.groundHeight(door.x, door.z, v.pos.y + 1.5, 1.5));
    g.physics.resolveCircle(this.position, 0.35, 1.8);
    this.heading = v.heading;
    this.vel.set(v.vel.x * 0.8, 0, v.vel.z * 0.8);
    if (fast) this.knockDown(new THREE.Vector3(v.vel.x * 0.7, 3, v.vel.z * 0.7), Math.min(60, v.speed * 2));
    g.audio && g.audio.exitVehicle();
    g.events.emit('exitVehicle', v);
  }

  ejectFromVehicle(v, strength) {
    if (this.vehicle !== v) return;
    this.exitVehicle(true);
    this.knockDown(new THREE.Vector3(v.vel.x * 0.9, 5, v.vel.z * 0.9), strength * 2.5);
  }

  updateVehicle(dt) {
    const g = this.game, inp = g.input, v = this.vehicle, c = v.controls;
    const wheel = g.hud && g.hud.wheelOpen;
    if (v.type.air === 'plane') {
      c.throttle = (inp.isDown('ShiftLeft') ? 1 : 0) - (inp.isDown('Space') ? 1 : 0);
      c.pitch = inp.axis('KeyW', 'KeyS') + inp.axis('ArrowUp', 'ArrowDown');
      c.roll = inp.axis('KeyA', 'KeyD') + inp.axis('ArrowLeft', 'ArrowRight');
      c.yaw = inp.axis('KeyQ', 'KeyE');
      this.skills.flying = Math.min(1, this.skills.flying + dt * 0.0005);
      this.stats.flown += v.vel.length() * dt;
    } else if (v.type.air === 'heli') {
      c.lift = (inp.isDown('ShiftLeft') ? 1 : 0) - (inp.isDown('Space') ? 1 : 0);
      c.pitch = inp.axis('KeyS', 'KeyW');
      c.roll = inp.axis('KeyA', 'KeyD');
      c.yaw = inp.axis('KeyE', 'KeyQ');
      this.stats.flown += v.vel.length() * dt;
    } else {
      c.throttle = inp.isDown('KeyW') || inp.isDown('ArrowUp') ? 1 : 0;
      c.brake = inp.isDown('KeyS') || inp.isDown('ArrowDown') ? 1 : 0;
      c.steer = inp.axis('KeyD', 'KeyA') + inp.axis('ArrowRight', 'ArrowLeft');
      c.steer = clamp(c.steer, -1, 1);
      c.handbrake = inp.isDown('Space');
      this.skills.driving = Math.min(1, this.skills.driving + v.speed * dt * 0.00002);
      this.stats.driven += v.speed * dt;
    }
    if (inp.pressed('KeyH')) g.audio && g.audio.horn(v);
    if (inp.pressed('KeyL')) v.lights = !v.lights;
    if (inp.pressed('KeyG') && v.isPolice) v.siren = !v.siren;
    if (inp.pressed('KeyF')) { this.exitVehicle(); return; }
    // drive-by
    this.aiming = inp.buttons[2] && !wheel && !v.isAir;
    if (this.aiming && inp.buttons[0] && this.fireCd <= 0) {
      const w = this.weapon;
      if (!w.melee && !w.throwable && w.hold === 'pistol') this.fire();
      else if (!w.melee && !w.throwable && this.weapons.pistol.clip + this.weapons.pistol.ammo > 0) { this.current = 'pistol'; }
    }
    if (inp.wheel) this.cycleWeapon(inp.wheel);
    this.position.copy(v.pos);
    this.heading = v.heading;
    if (v.destroyed && v.exploded) { this.exitVehicle(true); this.damage(80, v.pos, 'explosion'); }
    if (v.inWater > 1.5 && !v.isAir) { this.exitVehicle(true); }
    this.animate(dt, 0);
  }

  // ------------------------------------------------------------------ damage
  damage(amount, fromPos, cause, attacker) {
    if (!this.alive || this.game.godMode) return;
    this.lastDamageT = performance.now();
    if (this.armor > 0 && cause !== 'fall' && cause !== 'drown') {
      const a = Math.min(this.armor, amount * 0.7);
      this.armor -= a;
      amount -= a;
    }
    this.health -= amount;
    this.game.hud && this.game.hud.damageFlash(fromPos);
    if (this.health <= 0) { this.health = 0; this.die(cause, attacker); }
  }

  hitByVehicle(v) {
    if (this.state === 'knocked' || !this.alive || v.driver === 'player') return;
    const sp = v.speed;
    if (sp < 4) return;
    this.damage(sp * 4.5, v.pos, 'vehicle');
    this.knockDown(new THREE.Vector3(v.vel.x * 0.7, 3 + sp * 0.15, v.vel.z * 0.7), 0);
  }

  knockDown(vel, dmg) {
    if (dmg) this.damage(dmg, null, 'impact');
    if (!this.alive) return;
    this.state = 'knocked';
    this.knockT = 0;
    this.vel.copy(vel);
    this.aiming = false;
  }

  updateKnocked(dt) {
    const phys = this.game.physics;
    this.knockT += dt;
    this.vel.y -= 20 * dt;
    this.position.addScaledVector(this.vel, dt);
    const gy = phys.groundHeight(this.position.x, this.position.z, this.position.y + 0.3, 0.6);
    if (this.position.y <= gy) {
      this.position.y = gy;
      this.vel.y = 0;
      this.vel.x *= Math.exp(-6 * dt);
      this.vel.z *= Math.exp(-6 * dt);
    }
    phys.resolveCircle(this.position, 0.33, 0.6);
    this.layers.dead = damp(this.layers.dead, this.knockT < 1.8 ? 1 : 0, 6, dt);
    this.animate(dt, 0);
    if (this.knockT > 2.3 && this.alive) this.state = 'foot';
  }

  die(cause) {
    if (!this.alive) return;
    this.alive = false;
    this.state = 'dead';
    this.deadT = 0;
    if (this.vehicle) this.exitVehicle(true);
    this.game.events.emit('playerDied', cause);
  }

  arrest() {
    if (!this.alive || this.state === 'busted') return;
    if (this.vehicle) this.exitVehicle(true);
    this.alive = false;
    this.state = 'busted';
    this.deadT = 0;
    this.game.events.emit('playerBusted');
  }

  respawn(x, z, heading) {
    this.alive = true;
    this.state = 'foot';
    this.health = this.maxHealth;
    this.layers.dead = 0; this.layers.handsUp = 0;
    this.teleport(x, z, null, heading);
  }

  // ------------------------------------------------------------------ anim
  animate(dt, speed) {
    const L = this.layers;
    const inVeh = this.vehicle;
    const s = speed < 1.8 ? speed / 1.8 : speed < 4.7 ? 1 + (speed - 1.8) / 2.9 : 2 + (speed - 4.7) / 2.7;
    poseLocomotion(this.ch, this.phase, this.swimming ? 0 : s, 0);
    const w = this.weapon;
    const dk = 10;
    L.crouch = damp(L.crouch, this.crouching && !inVeh ? 1 : 0, dk, dt);
    L.jump = damp(L.jump, !this.grounded && !this.swimming && !inVeh && this.state === 'foot' ? 1 : 0, 8, dt);
    L.swim = damp(L.swim, this.swimming ? 1 : 0, 5, dt);
    L.swimPhase = this.phase;
    L.ride = damp(L.ride, inVeh && inVeh.isBike ? 1 : 0, 12, dt);
    L.sit = 0;
    const armed = !w.melee && !w.throwable && !this.swimming;
    L.aim = damp(L.aim, (this.aiming || (armed && this.fireCd > -0.5)) && this.state === 'foot' ? 1 : 0, 14, dt);
    L.rifle = w.hold === 'rifle';
    L.aimPitch = clamp(-this.game.cameraCtl.pitch * 0.9, -1, 1);
    L.punch = damp(L.punch, this.punchT > 0 ? 1 : 0, 25, dt);
    if (this.state === 'dead') L.dead = damp(L.dead, 1, 5, dt);
    L.handsUp = damp(L.handsUp, this.state === 'busted' ? 1 : 0, 6, dt);
    applyLayers(this.ch, L);
    this.rig.apply(this.ch);
    if (this.rig.root.parent === this.game.scene) {
      this.rig.root.position.copy(this.position);
      this.rig.root.rotation.set(0, this.heading, 0);
    }
    this.gun.visible = armed && !inVeh && this.state !== 'dead';
    this.gun.scale.set(1, 1, w.hold === 'rifle' ? 2.2 : 1);
    void CH; void wrapAngle; void lerp;
  }
}
