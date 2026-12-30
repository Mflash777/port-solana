// Multiplayer client: WebSocket session join, 15 Hz state upload,
// interpolated remote players (characters + vehicles with name tags),
// shared time/weather, replicated gunfire, PvP hits and chat.

import * as THREE from 'three';
import { Humanoid, NCH, poseLocomotion, applyLayers } from '../player/Humanoid.js';
import { Vehicle } from '../vehicles/Vehicle.js';
import { clamp, lerp, wrapAngle } from '../engine/MathUtils.js';

const COLORS = ['#ff6b6b', '#4ecdc4', '#ffe66d', '#a29bfe', '#fd79a8', '#55efc4', '#fab1a0', '#74b9ff'];

function nameTag(name, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.font = 'bold 30px Segoe UI, Arial';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  const w = ctx.measureText(name).width + 24;
  ctx.fillRect(128 - w / 2, 10, w, 44);
  ctx.fillStyle = color;
  ctx.fillText(name, 128, 43);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, toneMapped: false }));
  s.scale.set(2.4, 0.6, 1);
  s.renderOrder = 10;
  return s;
}

class RemotePlayer {
  constructor(game, id, name, color) {
    this.game = game;
    this.id = id; this.name = name; this.color = color;
    const c = new THREE.Color(color);
    this.rig = new Humanoid({
      shirt: new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }),
      pants: new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.9 }),
      skin: new THREE.MeshStandardMaterial({ color: 0xc68642, roughness: 0.7 }),
      hair: new THREE.MeshStandardMaterial({ color: 0x111111 }),
      shoes: new THREE.MeshStandardMaterial({ color: 0x111111 }),
    });
    game.scene.add(this.rig.root);
    this.tag = nameTag(name, color);
    game.scene.add(this.tag);
    this.pos = new THREE.Vector3();
    this.heading = 0;
    this.buf = [];
    this.vehicle = null;
    this.vtype = null;
    this.ch = new Float32Array(NCH);
    this.phase = 0;
    this.layers = { aim: 0, dead: 0, ride: 0, crouch: 0, swim: 0 };
  }
  push(s, t) {
    this.buf.push({ t, s });
    if (this.buf.length > 20) this.buf.shift();
  }
  update(dt, now) {
    const g = this.game;
    const rt = now - 120; // interpolation delay (ms)
    let a = null, b = null;
    for (let i = 0; i < this.buf.length - 1; i++) if (this.buf[i].t <= rt && this.buf[i + 1].t >= rt) { a = this.buf[i]; b = this.buf[i + 1]; break; }
    if (!a) { a = b = this.buf[this.buf.length - 1]; }
    if (!a) return;
    const k = b === a ? 0 : clamp((rt - a.t) / (b.t - a.t), 0, 1);
    const sa = a.s, sb = b.s;
    const prev = this.pos.clone();
    this.pos.set(lerp(sa.p[0], sb.p[0], k), lerp(sa.p[1], sb.p[1], k), lerp(sa.p[2], sb.p[2], k));
    this.heading = sa.h + wrapAngle(sb.h - sa.h) * k;
    const speed = prev.distanceTo(this.pos) / Math.max(dt, 1e-3);
    // vehicles
    const vt = sb.v ? sb.v.t : null;
    if (vt !== this.vtype) {
      if (this.vehicle) { g.vehicles.remove(this.vehicle); this.vehicle = null; }
      this.vtype = vt;
      if (vt) {
        const v = new Vehicle(g, vt, sb.v.c);
        v.mode = 'remote';
        v.driver = 'remote';
        v.remote = this;
        g.vehicles.list.push(v);
        this.vehicle = v;
      }
    }
    if (this.vehicle) {
      const v = this.vehicle;
      v.vel.subVectors(this.pos, v.pos).divideScalar(Math.max(dt, 1e-3));
      v.pos.copy(this.pos);
      v.heading = this.heading;
      v.pitch = lerp(sa.v ? sa.v.pi : 0, sb.v.pi, k); v.roll = lerp(sa.v ? sa.v.ro : 0, sb.v.ro, k);
      v.siren = !!sb.v.si; v.rotor = sb.v.ro2 ?? v.rotor; v.engineOn = true;
      v.steerAngle = sb.v.st || 0;
      if (sb.v.d && !v.destroyed) { v.destroyed = true; v.explode(null); }
    }
    this.rig.root.visible = !this.vehicle || this.vehicle.isBike;
    if (this.vehicle && this.vehicle.isBike) {
      this.rig.root.position.copy(this.pos);
      this.rig.root.rotation.set(0, this.heading, 0);
    } else {
      this.rig.root.position.copy(this.pos);
      this.rig.root.rotation.set(0, this.heading, 0);
    }
    const L = this.layers;
    this.phase += dt * speed * 2.4;
    const s = speed < 1.8 ? speed / 1.8 : speed < 4.7 ? 1 + (speed - 1.8) / 2.9 : 2 + (speed - 4.7) / 2.7;
    poseLocomotion(this.ch, this.phase, this.vehicle ? 0 : s, 0);
    L.aim = lerp(L.aim, sb.a ? 1 : 0, 0.2);
    L.dead = lerp(L.dead, sb.dead ? 1 : 0, 0.1);
    L.ride = this.vehicle && this.vehicle.isBike ? 1 : 0;
    L.crouch = sb.c ? 1 : 0;
    L.swim = sb.sw ? 1 : 0; L.swimPhase = this.phase;
    applyLayers(this.ch, L);
    this.rig.apply(this.ch);
    this.tag.position.set(this.pos.x, this.pos.y + (this.vehicle ? this.vehicle.type.hgt + 1.6 : 2.3), this.pos.z);
  }
  dispose() {
    const g = this.game;
    g.scene.remove(this.rig.root);
    g.scene.remove(this.tag);
    if (this.vehicle) g.vehicles.remove(this.vehicle);
  }
}

export class NetClient {
  constructor(game) {
    this.game = game;
    this.ws = null;
    this.connected = false;
    this.id = null;
    this.room = null;
    this.remotes = new Map();
    this.names = new Map();
    this.sendT = 0;
    this.error = null;
    this.color = COLORS[Math.floor(Math.random() * COLORS.length)];
  }

  defaultUrl() {
    if (location.protocol === 'http:' || location.protocol === 'https:') return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
    return 'ws://localhost:3000/ws';
  }

  async listRooms(url) {
    try {
      const http = url.replace(/^ws/, 'http').replace(/\/ws$/, '/api/sessions');
      const r = await fetch(http);
      return await r.json();
    } catch { return null; }
  }

  connect(url, name, room, onOk, onErr) {
    this.disconnect();
    this.error = null;
    let ws;
    try { ws = new WebSocket(url || this.defaultUrl()); } catch (e) { onErr && onErr('Invalid server address'); return; }
    this.ws = ws;
    const timeout = setTimeout(() => { if (!this.connected) { ws.close(); this.error = 'Server did not respond'; onErr && onErr(this.error); } }, 5000);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', name, room, color: this.color }));
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === 'welcome') {
        clearTimeout(timeout);
        this.connected = true;
        this.id = m.id; this.room = m.room;
        for (const p of m.players) if (p.id !== this.id) this.names.set(p.id, p);
        this.applyWorld(m.tod, m.weather);
        this.game.hud.notify(`Joined online session <b>${m.room}</b>`, 'money', 4);
        onOk && onOk();
      } else this.handle(m);
    };
    ws.onerror = () => { this.error = 'Could not connect. Is the server running (npm start)?'; onErr && onErr(this.error); };
    ws.onclose = () => {
      clearTimeout(timeout);
      if (this.connected) this.game.hud.notify('Disconnected from session.', 'warn', 4);
      this.connected = false;
      this.cleanup();
    };
  }

  disconnect() {
    if (this.ws) { try { this.ws.close(); } catch { /* ignore */ } }
    this.ws = null;
    this.connected = false;
    this.cleanup();
  }
  cleanup() {
    for (const r of this.remotes.values()) r.dispose();
    this.remotes.clear();
    this.game.env.locked = false;
  }

  applyWorld(tod, weather) {
    const env = this.game.env;
    env.locked = true;
    if (tod !== undefined && Math.abs(env.time - tod) > 0.05) env.time = tod;
    if (weather) env.setWeather(weather);
  }

  handle(m) {
    const now = performance.now();
    switch (m.t) {
      case 'join':
        this.names.set(m.p.id, m.p);
        this.game.hud.notify(`<b style="color:${m.p.color}">${m.p.name}</b> joined`, 'info', 3);
        break;
      case 'leave': {
        const r = this.remotes.get(m.id);
        if (r) { this.game.hud.notify(`<b>${r.name}</b> left`, 'info', 3); r.dispose(); this.remotes.delete(m.id); }
        this.names.delete(m.id);
        break;
      }
      case 'snap':
        this.applyWorld(m.tod, m.weather);
        for (const p of m.players) {
          if (p.id === this.id) continue;
          let r = this.remotes.get(p.id);
          if (!r) {
            const info = this.names.get(p.id) || { name: 'Player ' + p.id, color: '#ffffff' };
            r = new RemotePlayer(this.game, p.id, info.name, info.color);
            this.remotes.set(p.id, r);
          }
          r.push(p.s, now);
        }
        break;
      case 'chat': {
        const info = this.names.get(m.id);
        this.game.hud.chat(m.name, m.msg, m.id === this.id ? '#ffd23f' : info ? info.color : '#9fd0ff');
        break;
      }
      case 'shot':
        if (m.a && m.b) {
          this.game.fx.tracer(m.a[0], m.a[1], m.a[2], m.b[0], m.b[1], m.b[2]);
          this.game.audio.gunshot('pistol', new THREE.Vector3(m.a[0], m.a[1], m.a[2]));
        }
        break;
      case 'hit': {
        const info = this.names.get(m.from);
        this.game.player.damage(m.dmg, null, 'pvp');
        if (!this.game.player.alive && info) this.game.hud.notify(`Taken down by <b style="color:${info.color}">${info.name}</b>`, 'warn', 4);
        break;
      }
    }
  }

  send(obj) { if (this.ws && this.connected && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); }
  sendChat(msg) { this.send({ t: 'chat', msg }); }
  sendShot(a, b) { this.send({ t: 'shot', a: [a.x, a.y, a.z], b: [b.x, b.y, b.z] }); }
  sendHit(target, dmg) { this.send({ t: 'hit', target, dmg }); }

  update(dt) {
    if (!this.connected) return;
    const g = this.game, pl = g.player;
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = 1 / 15;
      const v = pl.vehicle;
      const p = v ? v.pos : pl.position;
      const s = { p: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], h: +(v ? v.heading : pl.heading).toFixed(3), a: pl.aiming ? 1 : 0, c: pl.crouching ? 1 : 0, sw: pl.swimming ? 1 : 0, dead: pl.alive ? 0 : 1 };
      if (v) s.v = { t: v.typeKey, c: v.color, pi: +v.pitch.toFixed(3), ro: +v.roll.toFixed(3), si: v.siren ? 1 : 0, ro2: +v.rotor.toFixed(2), st: +v.steerAngle.toFixed(2), d: v.destroyed ? 1 : 0 };
      this.send({ t: 'state', s });
    }
    const now = performance.now();
    for (const r of this.remotes.values()) r.update(dt, now);
  }
}
