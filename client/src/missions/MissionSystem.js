// Mission framework: story progression and unlocks, mission-giver NPCs,
// start markers, generator-based mission scripts with objectives,
// checkpoints, blips + GPS routes, timers, fail conditions, rewards,
// completion/failure screens, random world events, hidden packages and saving.

import * as THREE from 'three';
import { MISSIONS, RANDOM_EVENTS, PACKAGE_SPOTS } from './Missions.js';
import { rand, pick, formatMoney, clamp } from '../engine/MathUtils.js';

const SAVE_KEY = 'portsolana.save.v1';

function gradientTexture(color) {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  void color;
  return t;
}
function letterTexture(letter, color) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(64, 64, 58, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#000'; ctx.lineWidth = 6; ctx.stroke();
  ctx.fillStyle = '#111'; ctx.font = 'bold 76px Impact, Arial Black, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(letter, 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Marker {
  constructor(scene, kind, x, y, z, color = 0xffc83a, opts = {}) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.position.set(x, y, z);
    this.kind = kind;
    const grad = Marker.grad || (Marker.grad = gradientTexture());
    const r = opts.radius || (kind === 'start' ? 1.3 : kind === 'small' ? 1.6 : 5);
    const h = kind === 'start' ? 1.8 : kind === 'small' ? 2 : 14;
    if (kind === 'ring') {
      const tor = new THREE.Mesh(new THREE.TorusGeometry(r, 0.5, 8, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, toneMapped: false }));
      tor.rotation.y = opts.heading || 0;
      this.group.add(tor);
      this.ring = tor;
    } else {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 32, 1, true),
        new THREE.MeshBasicMaterial({ color, map: grad, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, opacity: 0.9 }));
      cyl.position.y = h / 2;
      this.group.add(cyl);
      const disc = new THREE.Mesh(new THREE.RingGeometry(r * 0.75, r, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }));
      disc.position.y = 0.08;
      this.group.add(disc);
      if (opts.letter) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: letterTexture(opts.letter, '#' + new THREE.Color(color).getHexString()), depthTest: false, toneMapped: false }));
        s.scale.set(1.2, 1.2, 1);
        s.position.y = h + 1.4;
        s.renderOrder = 5;
        this.group.add(s);
        this.sprite = s;
      }
    }
    scene.add(this.group);
    this.t = Math.random() * 6;
  }
  update(dt) {
    this.t += dt;
    if (this.sprite) this.sprite.position.y = 3.2 + Math.sin(this.t * 2) * 0.15;
    if (this.ring) this.ring.material.opacity = 0.6 + Math.sin(this.t * 4) * 0.2;
    this.group.children[0].rotation.y += dt * 0.5;
  }
  set visible(v) { this.group.visible = v; }
  dispose() { this.scene.remove(this.group); }
}

class MissionContext {
  constructor(sys, def) {
    this.sys = sys;
    this.game = sys.game;
    this.def = def;
    this.vehicles = [];
    this.peds = [];
    this.pickups = [];
    this.markers = [];
    this.blips = [];
    this.fails = [];
    this.deadline = null;
    this.vars = {};
    this.startTime = sys.game.time;
    this.dt = 0;
  }
  get player() { return this.game.player; }
  get city() { return this.game.city; }
  get spots() { return this.game.city.spots; }

  objective(html) { this.game.hud.setObjective(html); }
  help(html, sec = 6) { this.game.hud.notify(html, 'mission', sec); }
  subtitle(who, text, sec) { this.game.hud.subtitle(who, text, sec); }
  *say(lines) {
    for (const [who, text] of lines) {
      const sec = clamp(text.length / 15 + 1.2, 2.5, 7);
      this.subtitle(who, text, sec);
      yield* this.wait(sec);
    }
  }
  *wait(sec) {
    const end = this.game.time + sec;
    while (this.game.time < end) yield;
  }
  *until(fn) { while (!fn()) yield; }

  blip(target, opts = {}) {
    const b = { target, color: opts.color || '#ffd23f', label: opts.label || '', route: opts.route !== false, kind: opts.kind || 'objective', size: opts.size || 8 };
    this.blips.push(b);
    return b;
  }
  unblip(b) { const i = this.blips.indexOf(b); if (i >= 0) this.blips.splice(i, 1); }

  marker(kind, x, y, z, color, opts) {
    const m = new Marker(this.game.scene, kind, x, y, z, color, opts);
    this.markers.push(m);
    return m;
  }
  removeMarker(m) { const i = this.markers.indexOf(m); if (i >= 0) this.markers.splice(i, 1); m.dispose(); }

  *reach(x, z, r = 6, opts = {}) {
    const g = this.game;
    const y = opts.y ?? g.physics.groundHeight(x, z, opts.ground ?? 500, 1);
    const air = opts.air;
    const m = this.marker(air ? 'ring' : opts.small ? 'small' : 'check', x, air ? opts.y : y, z, opts.color || 0xffc83a, { radius: air ? 9 : r, heading: opts.heading });
    const b = this.blip({ x, z }, { color: opts.blipColor || '#ffd23f', label: opts.label, route: !air });
    if (opts.text) this.objective(opts.text);
    for (;;) {
      const p = g.player;
      const pos = p.vehicle ? p.vehicle.pos : p.position;
      const okVeh = !opts.vehicle || p.vehicle === opts.vehicle;
      const okFoot = !opts.onFoot || !p.vehicle;
      const anyVeh = !opts.inVehicle || !!p.vehicle;
      const d = Math.hypot(pos.x - x, pos.z - z);
      const dy = Math.abs(pos.y - (air ? opts.y : y));
      if (d < (air ? 10 : r) && okVeh && okFoot && anyVeh && dy < (air ? 10 : 6) && (!opts.stop || !p.vehicle || p.vehicle.speed < 2)) break;
      if (opts.ifNot && !okVeh) this.objective(opts.ifNot);
      else if (opts.text) this.objective(opts.text);
      yield;
    }
    this.removeMarker(m);
    this.unblip(b);
    g.audio.checkpoint();
  }

  vehicle(type, x, z, heading = 0, opts = {}) {
    const v = this.game.vehicles.spawn(type, x, z, heading, { mode: opts.mode || 'parked', color: opts.color, y: opts.y });
    v.missionTag = this.def.id;
    v.keep = true;
    this.vehicles.push(v);
    return v;
  }
  ped(role, x, z, opts = {}) {
    const p = this.game.peds.spawn(role, x, z, { ...opts, missionTag: this.def.id, keep: true });
    if (p) this.peds.push(p);
    return p;
  }
  pickup(kind, x, z, opts = {}) {
    const y = this.game.physics.groundHeight(x, z, 500, 1);
    const p = this.game.combat.spawnPickup(kind, x, y, z, opts.amount || 0, opts.weaponId, { permanent: true, onCollect: opts.onCollect });
    this.pickups.push(p);
    return p;
  }
  failIf(fn, reason) { this.fails.push({ fn, reason }); }
  clearFails() { this.fails = []; }
  timer(sec, reason = 'You ran out of time.') { this.deadline = this.game.time + sec; this.deadlineReason = reason; }
  clearTimer() { this.deadline = null; }
  get timeLeft() { return this.deadline === null ? null : this.deadline - this.game.time; }
  wanted(n) { this.game.police.setLevel(n); }
  give(id, ammo) { this.game.player.give(id, ammo); this.game.hud.notify(`Received: ${id.toUpperCase()}`, 'info', 3); }
  cine(pos, target, sec) { this.game.cameraCtl.setCinematic(pos, target, sec); }
  dist(a) { const p = this.game.player; const pos = p.vehicle ? p.vehicle.pos : p.position; return Math.hypot(pos.x - (a.x ?? a.pos.x), pos.z - (a.z ?? a.pos.z)); }

  cleanup(passed) {
    const g = this.game;
    for (const m of this.markers) m.dispose();
    this.markers = [];
    this.blips = [];
    for (const p of this.pickups) g.combat.removePickup(p);
    for (const v of this.vehicles) {
      v.missionTag = null;
      if (v.ai && !v.police) v.ai = null;
      if (!passed && v !== g.player.vehicle) g.vehicles.remove(v);
      else { v.keep = v === g.player.vehicle; if (v.driver === 'mission') v.driver = null; }
    }
    for (const p of this.peds) { p.missionTag = null; p.keep = false; if (!passed || p.role === 'giver') g.peds.remove(p); }
    g.hud.setObjective('');
    g.police.lockLevel = false;
  }
}

export class MissionSystem {
  constructor(game) {
    this.game = game;
    this.defs = MISSIONS;
    this.completed = new Set();
    this.active = null;
    this.gen = null;
    this.startMarkers = new Map();
    this.givers = new Map();
    this.eventT = 90;
    this.event = null;
    this.packages = new Set();
    this.packagePickups = [];
    this.ended = false;
    this.cooldown = 0;
  }

  init() {
    this.load();
    for (const def of this.defs) {
      const s = def.start(this.game.city);
      def._pos = s;
      const color = def.type === 'main' ? 0xffc83a : 0x5fb8ff;
      const m = new Marker(this.game.scene, 'start', s.x, this.game.physics.groundHeight(s.x, s.z, 500, 1), s.z, color, { letter: def.letter });
      this.startMarkers.set(def.id, m);
    }
    PACKAGE_SPOTS(this.game.city).forEach((p, i) => {
      if (this.packages.has(i)) return;
      const y = this.game.physics.groundHeight(p.x, p.z, p.y ?? 500, 1);
      const pk = this.game.combat.spawnPickup('package', p.x, y, p.z, 0, null, { permanent: true, onCollect: () => this.collectPackage(i) });
      this.packagePickups.push(pk);
    });
    this.refreshMarkers();
  }

  available(def) {
    if (this.completed.has(def.id) && !def.repeatable) return false;
    return (def.requires || []).every((r) => this.completed.has(r));
  }

  refreshMarkers() {
    for (const def of this.defs) {
      const m = this.startMarkers.get(def.id);
      m.visible = !this.active && this.available(def);
    }
  }

  blips() {
    const out = [];
    if (this.active) {
      for (const b of this.active.blips) {
        const t = b.target;
        const x = t.pos ? t.pos.x : t.x, z = t.pos ? t.pos.z : t.z;
        if (t.state === 'dead' || t.destroyed) continue;
        out.push({ x, z, color: b.color, route: b.route, label: b.label, size: b.size });
      }
    } else {
      for (const def of this.defs) {
        if (!this.available(def)) continue;
        out.push({ x: def._pos.x, z: def._pos.z, color: def.type === 'main' ? '#ffc83a' : '#5fb8ff', letter: def.letter, label: def.title, route: false, size: 9 });
      }
    }
    if (this.event && this.event.blip) out.push(this.event.blip());
    return out;
  }

  start(def) {
    const g = this.game;
    if (this.active) return;
    const ctx = new MissionContext(this, def);
    this.active = ctx;
    this.gen = def.run(ctx);
    this.refreshMarkers();
    g.hud.missionTitle(def.title, def.type === 'main' ? 'MAIN MISSION' : 'SIDE MISSION');
    g.audio.missionStart();
    g.events.emit('missionStart', def);
    this.giversVisible(false);
  }

  pass() {
    const g = this.game, ctx = this.active, def = ctx.def;
    ctx.cleanup(true);
    this.active = null; this.gen = null;
    this.completed.add(def.id);
    const reward = typeof def.reward === 'function' ? def.reward(ctx) : def.reward;
    g.player.money += reward;
    g.hud.moneyDelta(reward);
    if (def.onPass) def.onPass(g);
    const t = g.time - ctx.startTime;
    g.hud.banner('MISSION COMPLETE', `${def.title}  ·  ${formatMoney(reward)}  ·  ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, 'pass');
    g.audio.missionPass();
    const unlocked = this.defs.filter((d) => (d.requires || []).includes(def.id) && this.available(d));
    for (const u of unlocked) g.hud.notify(`New mission available: <b>${u.title}</b> (${u.giverName})`, 'mission', 7);
    this.cooldown = 4;
    this.refreshMarkers();
    this.save();
    g.events.emit('missionPassed', def);
    if (def.final && !this.ended) {
      this.ended = true;
      setTimeout(() => g.hud.banner('PORT SOLANA', 'Story complete. The city is yours. Keep exploring, racing and taking side jobs.', 'pass', 9), 5500);
    }
  }

  fail(reason) {
    const g = this.game, ctx = this.active;
    if (!ctx) return;
    const def = ctx.def;
    ctx.cleanup(false);
    this.active = null; this.gen = null;
    g.hud.banner('MISSION FAILED', reason, 'fail', 6, [{ label: 'Retry (Enter)', key: 'Enter', fn: () => this.retry(def) }]);
    g.audio.missionFail();
    this.lastFailed = def;
    this.cooldown = 5;
    this.refreshMarkers();
    g.events.emit('missionFailed', def);
  }

  retry(def) {
    const g = this.game;
    if (this.active || !g.player.alive) return;
    const s = def._pos;
    g.player.teleport(s.x + 3, s.z + 3);
    g.police.clearAll();
    this.start(def);
  }

  giversVisible(v) {
    if (v) return;
    for (const p of this.givers.values()) if (p) this.game.peds.remove(p);
    this.givers.clear();
  }

  manageGivers() {
    const g = this.game, pp = g.player.position;
    for (const def of this.defs) {
      if (!def.giverName || !def.giverColors) continue;
      const key = def.giverName;
      const near = Math.hypot(def._pos.x - pp.x, def._pos.z - pp.z) < 120 && !this.active && this.available(def);
      const cur = this.givers.get(key);
      if (near && !cur) {
        const p = g.peds.spawn('giver', def._pos.x + 1.8, def._pos.z - 1.2, { state: 'idle', keep: true, colors: def.giverColors(g.peds.c) });
        if (p) { p.faceTarget = g.player.position; p.health = 9999; this.givers.set(key, p); }
      } else if (!near && cur && (!this.available(def) || Math.hypot(def._pos.x - pp.x, def._pos.z - pp.z) > 150 || this.active)) {
        g.peds.remove(cur);
        this.givers.delete(key);
      }
    }
  }

  update(dt) {
    const g = this.game;
    this.cooldown -= dt;
    for (const m of this.startMarkers.values()) if (m.group.visible) m.update(dt);
    if (this.active) {
      for (const m of this.active.markers) m.update(dt);
      const ctx = this.active;
      ctx.dt = dt;
      if (!g.player.alive) { this.fail(g.player.state === 'busted' ? 'You were arrested.' : 'You were taken down.'); return; }
      for (const f of ctx.fails) if (f.fn()) { this.fail(f.reason); return; }
      if (ctx.deadline !== null && g.time > ctx.deadline) { this.fail(ctx.deadlineReason); return; }
      g.hud.setTimer(ctx.timeLeft);
      let r;
      try { r = this.gen.next(); }
      catch (e) { console.error('Mission script error', e); this.fail('Mission error.'); return; }
      if (r.done && this.active === ctx) {
        if (r.value === 'fail') this.fail(ctx.vars.failReason || 'Mission failed.');
        else this.pass();
      }
    } else {
      g.hud.setTimer(null);
      this.manageGivers();
      // start markers
      if (this.cooldown <= 0 && g.player.alive) {
        const p = g.player;
        const pos = p.vehicle ? p.vehicle.pos : p.position;
        for (const def of this.defs) {
          if (!this.available(def)) continue;
          const d = Math.hypot(pos.x - def._pos.x, pos.z - def._pos.z);
          if (d < 2.4 && (!p.vehicle || p.vehicle.speed < 2)) {
            if (g.police.level > 0) { g.hud.help('Lose the cops before starting a mission.'); continue; }
            this.start(def);
            break;
          }
        }
      }
      this.updateEvents(dt);
    }
    if (g.input.pressed('Enter') && this.lastFailed && !this.active && g.hud.bannerOpen) this.retry(this.lastFailed);
  }

  updateEvents(dt) {
    const g = this.game;
    if (this.event) {
      const r = this.event.update(dt);
      if (r !== undefined) { this.event.cleanup(); this.event = null; this.eventT = rand(70, 140); }
      return;
    }
    this.eventT -= dt;
    if (this.eventT <= 0 && g.police.level === 0) {
      const ev = pick(RANDOM_EVENTS);
      this.event = ev(g);
      if (!this.event) this.eventT = 20;
    }
  }

  collectPackage(i) {
    const g = this.game;
    this.packages.add(i);
    g.player.stats.packages = this.packages.size;
    const total = PACKAGE_SPOTS(g.city).length;
    g.player.money += 500;
    g.hud.moneyDelta(500);
    g.hud.notify(`Hidden package ${this.packages.size}/${total} found`, 'money', 4);
    if (this.packages.size === total) {
      g.player.money += 25000;
      g.player.give('sniper', 30);
      g.hud.banner('ALL PACKAGES FOUND', '+$25,000 and the Longshot .50', 'pass');
    }
    this.save();
  }

  // ----------------------------------------------------------- persistence
  save() {
    const p = this.game.player;
    const data = {
      money: p.money, completed: [...this.completed], packages: [...this.packages],
      weapons: Object.fromEntries(Object.entries(p.weapons).map(([k, v]) => [k, { owned: v.owned, clip: v.clip, ammo: v.ammo }])),
      stats: p.stats, skills: p.skills, armor: p.armor, time: this.game.env.time,
    };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* ignore */ }
  }
  load() {
    if (this.game.mode === 'new') return;
    let d = null;
    try { d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch { d = null; }
    if (!d) return;
    const p = this.game.player;
    p.money = d.money ?? p.money;
    (d.completed || []).forEach((id) => this.completed.add(id));
    (d.packages || []).forEach((i) => this.packages.add(i));
    if (d.weapons) for (const [k, v] of Object.entries(d.weapons)) if (p.weapons[k]) Object.assign(p.weapons[k], v);
    if (d.stats) Object.assign(p.stats, d.stats);
    if (d.skills) Object.assign(p.skills, d.skills);
    p.armor = d.armor || 0;
    if (d.time !== undefined) this.game.env.time = d.time;
  }
  static hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } }
  static wipe() { try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ } }
}
