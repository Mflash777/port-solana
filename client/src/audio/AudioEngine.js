// Fully synthesized audio (Web Audio API) — no external files:
// engine loops per vehicle class, tyre squeal, sirens, gunshots, explosions,
// impacts, footsteps, city/beach/night ambience, rain & thunder, wind,
// UI sounds, mission stingers and two generative in-car radio stations.

import * as THREE from 'three';
import { clamp, rand, pick } from '../engine/MathUtils.js';

const _v = new THREE.Vector3();

export class AudioEngine {
  constructor(game) {
    this.game = game;
    this.ctx = null;
    this.ready = false;
    this.radioIdx = 1;
    this.stations = ['OFF', 'NEON FM 98.4', 'COASTLINE LO-FI'];
  }
  get radioName() { return this.game.player && this.game.player.vehicle && this.ready && this.radioIdx ? this.stations[this.radioIdx] : ''; }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    comp.connect(this.master);
    this.bus = comp;
    this.sfx = ctx.createGain(); this.sfx.connect(comp);
    this.music = ctx.createGain(); this.music.connect(comp);
    this.amb = ctx.createGain(); this.amb.connect(comp);
    // noise buffer
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // brown noise
    this.brownBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = this.brownBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    this.buildLoops();
    this.applyVolumes();
    this.game.settings.onChange(() => this.applyVolumes());
    this.ready = true;
    this.radioNext = 0;
    this.step = 0;
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = this.game.settings;
    this.master.gain.value = s.get('master');
    this.sfx.gain.value = s.get('sfx');
    this.music.gain.value = s.get('music') * 0.55;
    this.amb.gain.value = s.get('ambient');
  }

  noise(buf = this.noiseBuf) {
    const n = this.ctx.createBufferSource();
    n.buffer = buf; n.loop = true;
    n.start(0, Math.random());
    return n;
  }

  buildLoops() {
    const ctx = this.ctx;
    // engine: saw + square through lowpass with waveshaper growl
    const eng = (this.eng = {});
    eng.o1 = ctx.createOscillator(); eng.o1.type = 'sawtooth';
    eng.o2 = ctx.createOscillator(); eng.o2.type = 'square';
    eng.sub = ctx.createOscillator(); eng.sub.type = 'sine';
    eng.f = ctx.createBiquadFilter(); eng.f.type = 'lowpass'; eng.f.Q.value = 3;
    eng.g = ctx.createGain(); eng.g.gain.value = 0;
    const ws = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = (i / 128) - 1; curve[i] = Math.tanh(x * 2.5); }
    ws.curve = curve;
    const g1 = ctx.createGain(); g1.gain.value = 0.35;
    const g2 = ctx.createGain(); g2.gain.value = 0.2;
    const g3 = ctx.createGain(); g3.gain.value = 0.5;
    eng.o1.connect(g1).connect(ws); eng.o2.connect(g2).connect(ws); eng.sub.connect(g3).connect(eng.f);
    ws.connect(eng.f); eng.f.connect(eng.g); eng.g.connect(this.sfx);
    // turbine / rotor noise layer
    eng.n = this.noise(); eng.nf = ctx.createBiquadFilter(); eng.nf.type = 'bandpass'; eng.nf.Q.value = 0.8;
    eng.ng = ctx.createGain(); eng.ng.gain.value = 0;
    eng.lfo = ctx.createGain(); eng.lfo.gain.value = 1;
    eng.n.connect(eng.nf).connect(eng.ng).connect(eng.lfo).connect(this.sfx);
    for (const o of [eng.o1, eng.o2, eng.sub]) o.start();
    // tyres
    this.tyre = { n: this.noise(), f: ctx.createBiquadFilter(), g: ctx.createGain() };
    this.tyre.f.type = 'bandpass'; this.tyre.f.frequency.value = 1400; this.tyre.f.Q.value = 6;
    this.tyre.g.gain.value = 0;
    this.tyre.n.connect(this.tyre.f).connect(this.tyre.g).connect(this.sfx);
    // siren (nearest police vehicle)
    this.siren = { o: ctx.createOscillator(), g: ctx.createGain(), pan: ctx.createStereoPanner(), lfo: ctx.createOscillator(), lg: ctx.createGain() };
    this.siren.o.type = 'square';
    this.siren.o.frequency.value = 900;
    this.siren.lfo.frequency.value = 0.5;
    this.siren.lg.gain.value = 320;
    this.siren.lfo.connect(this.siren.lg).connect(this.siren.o.frequency);
    const sf = ctx.createBiquadFilter(); sf.type = 'lowpass'; sf.frequency.value = 2200;
    this.siren.g.gain.value = 0;
    this.siren.o.connect(sf).connect(this.siren.g).connect(this.siren.pan).connect(this.sfx);
    this.siren.o.start(); this.siren.lfo.start();
    // ambience: city hum, waves, wind, rain
    const mk = (buf, type, freq, q = 0.7) => {
      const n = this.noise(buf), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
      n.connect(f).connect(g).connect(this.amb);
      return { n, f, g };
    };
    this.city = mk(this.brownBuf, 'lowpass', 420);
    this.traffic = mk(this.brownBuf, 'bandpass', 180, 0.6);
    this.waves = mk(this.brownBuf, 'lowpass', 700);
    this.wind = mk(this.noiseBuf, 'bandpass', 500, 0.5);
    this.rain = mk(this.noiseBuf, 'highpass', 2500);
    this.ambT = 2;
  }

  // ------------------------------------------------------------ helpers
  env(node, a, d, peak, t0 = this.ctx.currentTime) {
    node.gain.setValueAtTime(0.0001, t0);
    node.gain.exponentialRampToValueAtTime(peak, t0 + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }
  spatial(pos, maxD = 250) {
    // returns [gain, pan]
    if (!pos) return [1, 0];
    const cam = this.game.gfx.camera;
    const dx = pos.x - cam.position.x, dz = pos.z - cam.position.z, dy = (pos.y ?? 0) - cam.position.y;
    const d = Math.hypot(dx, dy, dz);
    const gain = clamp(1 / (1 + d * d / 900), 0, 1) * (d > maxD ? 0 : 1);
    cam.getWorldDirection(_v);
    const rx = -_v.z, rz = _v.x; // camera right
    const pan = clamp((dx * rx + dz * rz) / (d + 1e-3), -1, 1) * Math.min(1, d / 6);
    return [gain, pan];
  }
  osc(type, freq, dur, vol, opts = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + (opts.delay || 0);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
    this.env(g, opts.a || 0.005, dur, vol, t);
    let out = g;
    if (opts.pan !== undefined) { const p = ctx.createStereoPanner(); p.pan.value = opts.pan; g.connect(p); out = p; }
    o.connect(g); out.connect(opts.bus || this.sfx);
    o.start(t); o.stop(t + dur + 0.1);
  }
  burst(dur, vol, filter, freq, opts = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + (opts.delay || 0);
    const n = ctx.createBufferSource(); n.buffer = opts.brown ? this.brownBuf : this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = filter; f.frequency.setValueAtTime(freq, t); f.Q.value = opts.q || 0.8;
    if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
    const g = ctx.createGain();
    this.env(g, opts.a || 0.002, dur, vol, t);
    let out = g;
    if (opts.pan !== undefined) { const p = ctx.createStereoPanner(); p.pan.value = opts.pan; g.connect(p); out = p; }
    n.connect(f).connect(g); out.connect(opts.bus || this.sfx);
    n.start(t, Math.random()); n.stop(t + dur + 0.2);
  }

  // ------------------------------------------------------------ one-shots
  ui(kind) {
    if (!this.ready) return;
    const m = {
      hover: () => this.osc('sine', 1200, 0.04, 0.03, { bus: this.master }),
      tick: () => this.osc('square', 900, 0.03, 0.04, { bus: this.master }),
      confirm: () => { this.osc('triangle', 660, 0.08, 0.12, { bus: this.master }); this.osc('triangle', 990, 0.12, 0.1, { delay: 0.07, bus: this.master }); },
      empty: () => this.osc('square', 220, 0.04, 0.08),
      notify: () => { this.osc('sine', 880, 0.12, 0.1); this.osc('sine', 1320, 0.18, 0.08, { delay: 0.1 }); },
      go: () => this.osc('square', 1320, 0.4, 0.12),
      lose: () => { [523, 659, 784].forEach((f, i) => this.osc('triangle', f, 0.2, 0.1, { delay: i * 0.1 })); },
    }[kind];
    if (m) m();
  }
  missionStart() { [392, 523, 659].forEach((f, i) => this.osc('triangle', f, 0.25, 0.1, { delay: i * 0.12 })); }
  missionPass() {
    const notes = [523, 659, 784, 1046, 784, 1046];
    notes.forEach((f, i) => { this.osc('sawtooth', f, 0.35, 0.06, { delay: i * 0.12 }); this.osc('triangle', f / 2, 0.4, 0.08, { delay: i * 0.12 }); });
    this.burst(0.8, 0.08, 'highpass', 6000, { delay: 0.6 });
  }
  missionFail() { [392, 330, 262, 196].forEach((f, i) => this.osc('sawtooth', f, 0.4, 0.07, { delay: i * 0.18 })); }
  wantedUp() { this.osc('square', 700, 0.12, 0.08); this.osc('square', 1050, 0.2, 0.08, { delay: 0.12 }); }
  checkpoint() { this.osc('sine', 1046, 0.15, 0.12); this.osc('sine', 1568, 0.2, 0.1, { delay: 0.08 }); }
  cash() { this.osc('square', 1567, 0.06, 0.06); this.osc('square', 2093, 0.18, 0.06, { delay: 0.06 }); }
  pickup() { this.osc('sine', 600, 0.15, 0.1, { to: 1400 }); }
  reload() { this.burst(0.05, 0.12, 'bandpass', 2500, { q: 3 }); this.burst(0.05, 0.12, 'bandpass', 1800, { q: 3, delay: 0.35 }); }
  whoosh() { this.burst(0.18, 0.08, 'bandpass', 600, { to: 2400, q: 1.5 }); }
  punch() { this.burst(0.08, 0.35, 'lowpass', 400); this.osc('sine', 120, 0.1, 0.3, { to: 50 }); }
  splash() { this.burst(0.6, 0.25, 'lowpass', 1800, { to: 300 }); }
  footstep(speed) { if (!this.ready) return; this.burst(0.05, 0.03 + Math.min(0.05, speed * 0.006), 'bandpass', 900 + Math.random() * 400, { q: 2 }); }
  enterVehicle(v) { this.burst(0.08, 0.2, 'lowpass', 600); this.burst(0.08, 0.25, 'lowpass', 400, { delay: 0.25 }); if (!v.isAir) this.osc('sawtooth', 60, 0.6, 0.12, { to: 120, delay: 0.3 }); }
  exitVehicle() { this.burst(0.08, 0.25, 'lowpass', 400); }
  thunder() { this.burst(3.5, 0.6, 'lowpass', 300, { brown: true, a: 0.05, to: 80 }); }

  gunshot(kind, pos) {
    if (!this.ready) return;
    const [g, pan] = this.spatial(pos, 600);
    if (g < 0.003) return;
    const P = { pistol: [0.12, 1800, 0.5], smg: [0.08, 2200, 0.35], shotgun: [0.3, 900, 0.8], rifle: [0.14, 2600, 0.55], sniper: [0.45, 1200, 0.9] }[kind] || [0.12, 1800, 0.5];
    this.burst(P[0], P[2] * g, 'lowpass', P[1], { pan, to: 300 });
    this.osc('sine', 140, P[0] * 0.8, P[2] * 0.6 * g, { to: 40, pan });
    if (g < 0.3) this.burst(P[0] * 3, P[2] * 0.15, 'lowpass', 500, { pan, delay: 0.08 }); // distant echo
  }
  ricochet(pos) { const [g, pan] = this.spatial(pos); this.osc('triangle', rand(2500, 4000), 0.06, 0.05 * g, { pan, to: 1500 }); }
  explosion(pos) {
    if (!this.ready) return;
    const [g, pan] = this.spatial(pos, 1500);
    const v = Math.max(0.15, g);
    this.burst(1.8, 0.9 * v, 'lowpass', 900, { pan, to: 60, brown: false });
    this.burst(2.5, 0.6 * v, 'lowpass', 200, { brown: true, a: 0.01 });
    this.osc('sine', 80, 0.8, 0.7 * v, { to: 25 });
  }
  impact(strength, pos) {
    if (!this.ready) return;
    const [g, pan] = this.spatial(pos);
    const v = clamp(strength / 25, 0.15, 1) * g;
    this.burst(0.35, 0.7 * v, 'lowpass', 1200, { pan, to: 200 });
    this.burst(0.25, 0.25 * v, 'bandpass', 3500, { pan, q: 2, delay: 0.02 }); // glass/metal
  }
  thud(pos, sp) { const [g, pan] = this.spatial(pos); this.burst(0.2, clamp(sp / 20, 0.2, 0.8) * g, 'lowpass', 300, { pan }); }
  horn(v) {
    if (!this.ready) return;
    const [g, pan] = this.spatial(v.pos);
    const base = v.type.mass > 4000 ? 220 : v.isBike ? 600 : 390;
    this.osc('square', base, 0.45, 0.06 * g, { pan, a: 0.02 });
    this.osc('square', base * 1.26, 0.45, 0.05 * g, { pan, a: 0.02 });
  }
  alarm(v) {
    for (let i = 0; i < 8; i++) this.osc('square', i % 2 ? 1100 : 800, 0.22, 0.04, { delay: i * 0.25 });
    void v;
  }
  voice(ped, kind) {
    if (!this.ready) return;
    const [g, pan] = this.spatial({ x: ped.x, y: ped.y + 1.6, z: ped.z }, 80);
    if (g < 0.02) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const base = (ped.id % 3 === 0 ? 220 : 150) * (kind === 'scream' ? 2.2 : 1);
    o.frequency.setValueAtTime(base, t);
    o.frequency.linearRampToValueAtTime(base * (kind === 'scream' ? 1.4 : kind === 'angry' ? 0.8 : 1.2), t + 0.3);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = kind === 'scream' ? 1100 : 700; f1.Q.value = 6;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = kind === 'scream' ? 2600 : 1200; f2.Q.value = 8;
    const gg = ctx.createGain(); this.env(gg, 0.02, kind === 'scream' ? 0.6 : 0.3, 0.25 * g, t);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    o.connect(f1); o.connect(f2); f1.connect(gg); f2.connect(gg); gg.connect(p).connect(this.sfx);
    o.start(t); o.stop(t + 0.8);
  }

  nextStation() {
    this.radioIdx = (this.radioIdx + 1) % this.stations.length;
    this.game.hud.notify(`Radio: <b>${this.stations[this.radioIdx]}</b>`, 'info', 2);
    this.osc('sine', 1500, 0.05, 0.03);
  }

  // ------------------------------------------------------------ per-frame
  update(dt) {
    if (!this.ready) return;
    const g = this.game, ctx = this.ctx, t = ctx.currentTime;
    const pl = g.player, v = pl.vehicle;
    const set = (param, val, k = 0.08) => param.setTargetAtTime(val, t, k);
    // engine
    const e = this.eng;
    if (v && v.engineOn && !v.destroyed && !g.paused) {
      const type = v.type.engine;
      const rpm = v.rpm ?? 0.3;
      if (type === 'heli') {
        set(e.g.gain, 0.0);
        set(e.ng.gain, 0.35 * v.rotor);
        set(e.nf.frequency, 300 + v.rotor * 200);
        set(e.lfo.gain, 0.5 + 0.5 * Math.abs(Math.sin(t * 2 * Math.PI * (4 + v.rotor * 14))));
        set(e.sub.frequency, 40); set(e.o1.frequency, 30); set(e.o2.frequency, 30);
      } else if (type === 'jet') {
        set(e.g.gain, 0.05); set(e.ng.gain, 0.25 + v.throttleLevel * 0.35); set(e.nf.frequency, 1200 + v.throttleLevel * 2500); set(e.lfo.gain, 1);
        set(e.o1.frequency, 200 + v.throttleLevel * 400); set(e.o2.frequency, 100); set(e.sub.frequency, 50); set(e.f.frequency, 800);
      } else if (type === 'prop') {
        const f = 40 + v.throttleLevel * 70;
        set(e.g.gain, 0.16); set(e.ng.gain, 0.04); set(e.lfo.gain, 1);
        set(e.o1.frequency, f); set(e.o2.frequency, f * 2); set(e.sub.frequency, f / 2); set(e.f.frequency, 500 + v.throttleLevel * 800);
      } else {
        const P = { sport: [55, 190], super: [65, 240], sedan: [40, 120], suv: [35, 105], truck: [25, 75], bike: [70, 280] }[type] || [40, 140];
        const f = P[0] + (P[1] - P[0]) * rpm;
        const load = v.controls.throttle;
        set(e.o1.frequency, f, 0.03); set(e.o2.frequency, f * 0.5, 0.03); set(e.sub.frequency, f * 0.5, 0.03);
        set(e.f.frequency, 300 + rpm * 1800 + load * 600, 0.05);
        set(e.g.gain, 0.09 + load * 0.08);
        set(e.ng.gain, 0.01 + v.speed * 0.0015); set(e.nf.frequency, 600); set(e.lfo.gain, 1);
      }
      set(this.tyre.g.gain, v.onGround && !v.isAir && v.slip > 3.5 && v.speed > 3 ? clamp((v.slip - 3) * 0.04, 0, 0.18) : 0, 0.05);
      set(this.wind.g.gain, clamp(v.speed / 80, 0, 0.25) + (v.isAir ? 0.05 : 0));
    } else {
      set(e.g.gain, 0); set(e.ng.gain, 0); set(this.tyre.g.gain, 0);
      set(this.wind.g.gain, 0.02 + (pl.position.y > 60 ? 0.08 : 0));
    }
    // siren: loudest active police vehicle
    let best = null, bd = 1e9;
    for (const q of g.vehicles.list) {
      if (!q.siren || q.destroyed) continue;
      const d = q.pos.distanceTo(g.gfx.camera.position);
      if (d < bd) { bd = d; best = q; }
    }
    if (best && !g.paused) {
      const [gain, pan] = this.spatial(best.pos, 400);
      set(this.siren.g.gain, (best === v ? 0.05 : 0.09) * Math.max(gain, 0.05), 0.1);
      set(this.siren.pan.pan, pan, 0.1);
    } else set(this.siren.g.gain, 0, 0.2);
    // ambience
    const env = g.env, night = env.night, pp = pl.position;
    const inCity = g.city && pp.x > -780 && pp.z > -780;
    set(this.city.g.gain, g.paused ? 0 : (inCity ? 0.14 : 0.04) * (1 - night * 0.5), 0.5);
    let near = 0;
    for (const q of g.vehicles.list) if (q.mode === 'traffic' && q.pos.distanceTo(pp) < 60) near += q.vel.length();
    set(this.traffic.g.gain, g.paused ? 0 : clamp(near / 300, 0, 0.25), 0.4);
    const beachD = Math.max(0, pp.x - (-905));
    set(this.waves.g.gain, g.paused ? 0 : clamp(1 - beachD / 220, 0, 1) * (0.25 + 0.15 * Math.sin(t * 0.6)), 0.3);
    set(this.rain.g.gain, g.paused ? 0 : env.w.rain * 0.35 * (v && !v.isBike ? 0.5 : 1), 0.5);
    this.ambT -= dt;
    if (this.ambT <= 0 && !g.paused) {
      this.ambT = rand(2, 6);
      if (night < 0.5 && Math.random() < 0.5 && !inCity === false) this.birds();
      if (night > 0.6) this.crickets();
      if (inCity && Math.random() < 0.35) this.distantHorn();
      if (inCity && Math.random() < 0.12 && g.police.level === 0) this.distantSiren();
    }
    // radio
    if (v && this.radioIdx > 0 && !g.paused && !v.isAir) this.radio();
    if (g.input.pressed('Period') && v) this.nextStation();
  }

  birds() { const n = Math.floor(rand(2, 5)); for (let i = 0; i < n; i++) this.osc('sine', rand(2500, 4200), 0.07, 0.015, { delay: i * 0.12, to: rand(3000, 5000), bus: this.amb }); }
  crickets() { for (let i = 0; i < 6; i++) this.osc('sine', 4300, 0.03, 0.01, { delay: i * 0.06, bus: this.amb }); }
  distantHorn() { const f = rand(300, 450); this.osc('square', f, 0.3, 0.012, { bus: this.amb, pan: rand(-1, 1) }); }
  distantSiren() { for (let i = 0; i < 4; i++) this.osc('square', i % 2 ? 960 : 720, 0.45, 0.008, { delay: i * 0.45, bus: this.amb, pan: rand(-1, 1) }); }

  // generative radio
  radio() {
    const ctx = this.ctx;
    const lofi = this.radioIdx === 2;
    const bpm = lofi ? 78 : 104;
    const stepDur = 60 / bpm / 4;
    if (this.radioNext < ctx.currentTime) this.radioNext = ctx.currentTime + 0.05;
    const prog = lofi ? [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]] : [[45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59], [40, 47, 52, 55]];
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    while (this.radioNext < ctx.currentTime + 0.2) {
      const t = this.radioNext, s = this.step % 16, bar = Math.floor(this.step / 16) % 4;
      const chord = prog[bar];
      const play = (type, freq, dur, vol, opts = {}) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
        o.type = type; o.frequency.value = freq;
        f.type = 'lowpass'; f.frequency.value = opts.cut || 2000;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (opts.a || 0.01)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(f).connect(g).connect(this.music);
        if (opts.detune) o.detune.value = opts.detune;
        o.start(t); o.stop(t + dur + 0.05);
      };
      const drum = (filter, freq, dur, vol, pitch) => {
        if (pitch) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(pitch, t); o.frequency.exponentialRampToValueAtTime(40, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(this.music); o.start(t); o.stop(t + dur); return; }
        const n = ctx.createBufferSource(); n.buffer = this.noiseBuf; const f = ctx.createBiquadFilter(); f.type = filter; f.frequency.value = freq; const g = ctx.createGain();
        g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.connect(f).connect(g).connect(this.music); n.start(t, Math.random()); n.stop(t + dur);
      };
      if (s % 4 === 0) drum(null, 0, 0.3, 0.5, 120);
      if (s === 4 || s === 12) drum('bandpass', lofi ? 1500 : 2200, 0.18, 0.25);
      if (!lofi && s % 2 === 1) drum('highpass', 8000, 0.04, 0.06);
      if (lofi && s % 4 === 2) drum('highpass', 6000, 0.05, 0.05);
      if (s % (lofi ? 8 : 4) === 0) play(lofi ? 'triangle' : 'sawtooth', mtof(chord[0] - 12), stepDur * (lofi ? 7 : 3.5), 0.12, { cut: lofi ? 600 : 500 });
      if (s === 0) for (const n of chord) { play(lofi ? 'sine' : 'sawtooth', mtof(n), stepDur * 15, lofi ? 0.04 : 0.025, { a: 0.3, cut: lofi ? 1200 : 1600, detune: rand(-8, 8) }); }
      if (!lofi && s % 2 === 0) play('square', mtof(chord[(s / 2) % 4] + 12), stepDur * 1.5, 0.018, { cut: 3000 });
      if (lofi && (s === 6 || s === 14) && Math.random() < 0.7) play('sine', mtof(pick(chord) + 12), stepDur * 3, 0.05, { cut: 2500 });
      this.radioNext += stepDur;
      this.step++;
    }
  }
}
