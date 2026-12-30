// Context interactions on the E key: talking to NPCs (dialogue menus, shops,
// directions, tips, robbery), walking through doors into interiors, climbing
// rooftop ladders, and hiding in dumpsters and closets to shake the police.

import * as THREE from 'three';
import { LOT_Y, lotRect, GRID0, BLOCK, N_CELLS, districtAt } from '../world/Layout.js';
import { RNG, clamp, rand, randInt, pick, dampAngle } from '../engine/MathUtils.js';
import { PACKAGE_SPOTS } from '../missions/Missions.js';
import { fullName } from '../world/Interiors.js';

const KBD = '<kbd>E</kbd>';
const TRAITS = ['friendly', 'chatty', 'grumpy', 'nervous', 'guide', 'vendor', 'friendly', 'chatty'];
const GREET = {
  friendly: ['Hey there! Lovely day in Port Solana, isn\'t it?', 'Oh, hi! Need something?'],
  chatty: ['Oh, hello! New in town? Ask me anything, I\'ve lived here forever.', 'Hi hi hi! I was just thinking about talking to someone.'],
  grumpy: ['What? I\'m busy. Make it quick.', 'Yeah? What do you want?'],
  nervous: ['Um... hi. Please don\'t cause any trouble.', 'Oh! You startled me. Hi.'],
  guide: ['Looking for something? I know this city like the back of my hand.', 'Lost? Happens to everyone the first week.'],
  vendor: ['Fresh hot dogs! Best in Port Solana, no contest.', 'Hot dogs, get your hot dogs!'],
};
const GOSSIP = [
  'Cops lose track of you fast if you duck into a dumpster out of their sight. Just don\'t let one walk right past you.',
  'Some of the buildings have ladders round the back that go up to the roof. The view at night is something else.',
  'The hospital and the Vasquez tower both have helipads. Take the elevator from the lobby up to the roof and there is a chopper waiting.',
  'The river is a good place for a boat ride. There are docks along both banks, and the bridges are high enough to sail under.',
  'Stores downtown let you walk right in. The clerks sell first-aid kits and body armor if you\'re low.',
  'Stay away from the island off Coral Bay. The army does not like visitors.',
  'I heard there is a helicopter parked on the hospital roof. No idea how it got there.',
  'If you really need to disappear, get inside a building. The police will not follow you through the door.',
  'The Mako jet at the airport flies like a dream. Pity the airport guys hate it when you borrow it.',
  'The hotel will rent you a room. Eight hours of sleep, and your game gets saved.',
  'Packages get left in strange places around town. Someone will pay good money to know where.',
  'The sergeant at the police station will take a "fine" if you are wanted, but it is not cheap.',
  'My cousin says a vault job at the bank pays big. I say keep your nose clean.',
];
const DESTS = [['Hospital', 'hospital'], ['Police station', 'police'], ['Gas station', 'gas'], ['Bank', 'bank'], ['Arms Depot', 'arms'], ['Safehouse', 'safehouse'], ['Airport', 'airport'], ['Boat dock', 'boat'], ['The pier', 'pier'], ['Taxi depot', 'taxi']];

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Interactions {
  constructor(game) {
    this.game = game;
    this.prompt = null;
    this.ladders = [];
    this.hides = [];
    this.dialog = null;     // { ped, node }
    this.ladder = null;     // active ladder
    this.hideSpot = null;
    this.foundT = 0;
    this.buildDom();
    this.build();
  }

  // ------------------------------------------------------------------ DOM
  buildDom() {
    const css = document.createElement('style');
    css.textContent = `
#dialog{position:absolute;left:50%;bottom:92px;transform:translateX(-50%);width:min(760px,92vw);background:rgba(8,12,18,.9);border-left:5px solid #ffd23f;border-radius:4px;padding:14px 18px 12px;color:#fff;font-family:var(--body-font);z-index:30;box-shadow:0 8px 30px rgba(0,0,0,.5)}
#dialog.hidden{display:none}
#dialog .nm{font-family:var(--hud-font);font-size:24px;letter-spacing:1.5px;color:#ffd23f;line-height:1}
#dialog .ti{font-size:12px;opacity:.6;margin-left:8px;letter-spacing:1px;text-transform:uppercase}
#dialog .tx{font-size:16px;line-height:1.45;margin:8px 0 10px;min-height:46px}
#dialog .op{display:block;width:100%;text-align:left;background:rgba(255,255,255,.07);border:0;color:#fff;font-size:15px;padding:6px 10px;margin:3px 0;border-radius:3px;cursor:pointer;font-family:var(--body-font)}
#dialog .op:hover{background:rgba(255,210,63,.25)}
#dialog .op.off{opacity:.4;cursor:default}
#dialog .op b{display:inline-block;width:22px;color:#ffd23f}
#dialog .op i{float:right;font-style:normal;color:#6ed36a}
#robbar{position:absolute;left:50%;bottom:150px;transform:translateX(-50%);width:min(420px,80vw);background:rgba(8,12,18,.88);border:1px solid #ff5252;border-radius:4px;padding:8px 12px;color:#fff;font-family:var(--hud-font);letter-spacing:1.5px;font-size:17px;z-index:30;display:none}
#robbar .tr{height:8px;background:rgba(255,255,255,.15);margin-top:6px;border-radius:4px;overflow:hidden}
#robbar .fl{height:100%;width:0;background:#ff5252}
#hideov{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .4s;background:radial-gradient(ellipse at center,rgba(0,0,0,.15) 30%,rgba(0,0,0,.88) 100%);z-index:12}`;
    document.head.appendChild(css);
    const root = this.game.root;
    this.el = document.createElement('div');
    this.el.id = 'dialog';
    this.el.className = 'hidden';
    root.appendChild(this.el);
    this.robEl = document.createElement('div');
    this.robEl.id = 'robbar';
    this.robEl.innerHTML = '<div class="lb"></div><div class="tr"><div class="fl"></div></div>';
    root.appendChild(this.robEl);
    this.hideEl = document.createElement('div');
    this.hideEl.id = 'hideov';
    root.appendChild(this.hideEl);
    window.addEventListener('keydown', (e) => {
      if (!this.dialog) return;
      if (e.code === 'Escape' || e.code === 'Backspace') { this.closeDialog(); e.stopImmediatePropagation(); return; }
      const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (m) { this.choose(+m[1] - 1); e.stopImmediatePropagation(); e.preventDefault(); return; }
      if (e.code === 'KeyE') { e.stopImmediatePropagation(); }
    }, true);
  }

  // ------------------------------------------------------------------ world data
  build() {
    const g = this.game, city = g.city;
    const rng = new RNG(31337);
    const fps = city.footprints;
    const cellOf = (x, z) => [Math.floor((x - GRID0) / BLOCK), Math.floor((z - GRID0) / BLOCK)];
    const blocked = (x, z, self, m = 0.8) => {
      for (const f of fps) {
        if (f === self) continue;
        if (x > f[0] - m && x < f[2] + m && z > f[1] - m && z < f[3] + m) return true;
      }
      return false;
    };
    const doors = g.interiors.doors;
    const faceList = (f) => {
      const [ci, cj] = cellOf((f[0] + f[2]) / 2, (f[1] + f[3]) / 2);
      const r = lotRect(clamp(ci, 0, N_CELLS - 1), clamp(cj, 0, N_CELLS - 1));
      return [
        { nx: 0, nz: 1, gap: r.z1 - f[3], L: f[2] - f[0], px: (f[0] + f[2]) / 2, pz: f[3], a0: f[0], a1: f[2] },
        { nx: 0, nz: -1, gap: f[1] - r.z0, L: f[2] - f[0], px: (f[0] + f[2]) / 2, pz: f[1], a0: f[0], a1: f[2] },
        { nx: 1, nz: 0, gap: r.x1 - f[2], L: f[3] - f[1], px: f[2], pz: (f[1] + f[3]) / 2, a0: f[1], a1: f[3] },
        { nx: -1, nz: 0, gap: f[0] - r.x0, L: f[3] - f[1], px: f[0], pz: (f[1] + f[3]) / 2, a0: f[1], a1: f[3] },
      ];
    };
    // ---- ladders on mid-rise rooftops (back alleys, away from the street door)
    const cands = fps.filter((f) => ['mid', 'b', 'ind', 'tower'].includes(f[4]) && f[5] >= 9 && f[5] <= 34 && Math.min(f[2] - f[0], f[3] - f[1]) >= 8);
    for (let i = cands.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [cands[i], cands[j]] = [cands[j], cands[i]]; }
    for (const f of cands) {
      if (this.ladders.length >= 70) break;
      const faces = faceList(f).filter((q) => q.L >= 6).sort((a, b) => b.gap - a.gap);
      for (const fc of faces) {
        const tx = fc.nz, tz = -fc.nx;
        const off = (rng.next() - 0.5) * Math.max(0, fc.L - 5) * 0.8;
        const x = fc.px + tx * off, z = fc.pz + tz * off;
        if (blocked(x + fc.nx * 1.4, z + fc.nz * 1.4, f, 0.5) || blocked(x + fc.nx * 2.4, z + fc.nz * 2.4, f, 0.5)) continue;
        if (doors.some((d) => Math.hypot(d.fx - x, d.fz - z) < 5)) continue;
        if (this.ladders.some((l) => Math.hypot(l.x - x, l.z - z) < 8)) continue;
        this.ladders.push({ x, z, nx: fc.nx, nz: fc.nz, tx, tz, y0: LOT_Y, y1: f[5], topX: x - fc.nx * 1.3, topZ: z - fc.nz * 1.3 });
        break;
      }
    }
    this.buildLadderMesh();
    this.buildRoofHuts();
    // ---- dumpsters in the alleys
    const dc = fps.filter((f) => ['mid', 'ind', 'tower', 'b', 'house'].includes(f[4]));
    for (let i = dc.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [dc[i], dc[j]] = [dc[j], dc[i]]; }
    const dumps = [];
    for (const f of dc) {
      if (dumps.length >= 90) break;
      if (f[4] === 'house' && rng.next() > 0.12) continue;
      const faces = faceList(f).filter((q) => q.L >= 5).sort((a, b) => b.gap - a.gap);
      for (const fc of faces) {
        const tx = fc.nz, tz = -fc.nx;
        const off = (rng.next() - 0.5) * Math.max(0, fc.L - 4) * 0.8;
        const x = fc.px + tx * off + fc.nx * 1.2, z = fc.pz + tz * off + fc.nz * 1.2;
        if (blocked(x, z, f, 1.4) || blocked(x + tx * 1.4, z + tz * 1.4, f, 1.0) || blocked(x - tx * 1.4, z - tz * 1.4, f, 1.0)) continue;
        if (doors.some((d) => Math.hypot(d.fx - x, d.fz - z) < 4)) continue;
        if (this.ladders.some((l) => Math.hypot(l.x - x, l.z - z) < 3.5)) continue;
        if (dumps.some((d) => Math.hypot(d.x - x, d.z - z) < 6)) continue;
        dumps.push({ x, z, nx: fc.nx, nz: fc.nz, tx, tz, yaw: Math.atan2(tx, tz) });
        break;
      }
    }
    this.buildDumpsterMesh(dumps, rng);
  }

  // rooftop elevator huts on the two helipad buildings
  buildRoofHuts() {
    const g = this.game, sp = g.city.spots;
    this.huts = [];
    const mat = new THREE.MeshStandardMaterial({ color: 0x7c848e, roughness: 0.6, metalness: 0.5 });
    const glow = new THREE.MeshBasicMaterial({ color: 0x42ff7a });
    for (const [key, kind, ox, oz] of [['lenaRoof', 'office', 7.0, 7.0], ['hospitalRoof', 'hospital', 12.5, 12.5]]) {
      const s = sp[key];
      if (!s) continue;
      const x = s.x + ox, z = s.z + oz, y = s.y;
      const hut = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.8, 2.4), mat);
      hut.position.set(x, y + 1.4, z);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.05), glow);
      strip.position.set(x - 1.21, y + 2.5, z);
      strip.rotation.y = Math.PI / 2;
      g.scene.add(hut, strip);
      g.physics.addBox(x - 1.2, y, z - 1.2, x + 1.2, y + 2.8, z + 1.2, 'prop');
      // the door faces the roof centre (-x, -z diagonal): stand at the west side
      this.huts.push({ kind, x, z, y, stand: { x: x - 2.2, z: z } });
    }
  }

  buildLadderMesh() {
    const L = this.ladders;
    let rungs = 0;
    for (const l of L) rungs += Math.ceil((l.y1 + 0.9 - l.y0) / 0.34);
    const mat = new THREE.MeshStandardMaterial({ color: 0x6f747c, roughness: 0.45, metalness: 0.7 });
    const rungM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, Math.max(1, rungs));
    const railM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, Math.max(1, L.length * 2));
    let ri = 0, li = 0;
    for (const l of L) {
      const yaw = Math.atan2(-l.tz, l.tx);
      _q.setFromAxisAngle(UP, yaw);
      const top = l.y1 + 1.0, h = top - l.y0;
      for (const s of [-1, 1]) {
        _p.set(l.x + l.nx * 0.16 + l.tx * 0.3 * s, l.y0 + h / 2, l.z + l.nz * 0.16 + l.tz * 0.3 * s);
        _s.set(0.06, h, 0.06);
        railM.setMatrixAt(li++, _m.compose(_p, _q, _s));
        // wall brackets
        for (let y = l.y0 + 1.5; y < top - 0.5; y += 3) {
          // (brackets are folded into the rungs below to save instances)
        }
      }
      for (let y = l.y0 + 0.35; y < top; y += 0.34) {
        _p.set(l.x + l.nx * 0.16, y, l.z + l.nz * 0.16);
        _s.set(0.64, 0.045, 0.045);
        rungM.setMatrixAt(ri++, _m.compose(_p, _q, _s));
      }
    }
    rungM.count = ri; railM.count = li;
    for (const m of [rungM, railM]) { m.castShadow = false; m.receiveShadow = false; m.instanceMatrix.needsUpdate = true; if (m.computeBoundingSphere) m.computeBoundingSphere(); else m.frustumCulled = false; this.game.scene.add(m); }
  }

  buildDumpsterMesh(dumps, rng) {
    const g = this.game;
    const n = Math.max(1, dumps.length);
    const bodyM = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 1.2, 1.25).translate(0, 0.65, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.2 }), n);
    const lidM = new THREE.InstancedMesh(new THREE.BoxGeometry(2.5, 0.1, 1.35).translate(0, 1.3, 0), new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.7, metalness: 0.2 }), n);
    const cols = [0x2e6b3f, 0x2a4f86, 0x6b6f75, 0x7a3b2e];
    dumps.forEach((d, i) => {
      _q.setFromAxisAngle(UP, d.yaw);
      _p.set(d.x, LOT_Y, d.z); _s.set(1, 1, 1);
      _m.compose(_p, _q, _s);
      bodyM.setMatrixAt(i, _m); lidM.setMatrixAt(i, _m);
      bodyM.setColorAt(i, new THREE.Color(rng.pick(cols)));
      // collider (axis-aligned bounds of the rotated box)
      const hx = Math.abs(d.tx) * 1.25 + Math.abs(d.nx) * 0.65, hz = Math.abs(d.tz) * 1.25 + Math.abs(d.nz) * 0.65;
      g.physics.addBox(d.x - hx, 0, d.z - hz, d.x + hx, 1.35, d.z + hz, 'prop');
      this.hides.push({ x: d.x, z: d.z, y: LOT_Y, nx: d.nx, nz: d.nz, kind: 'dumpster', label: 'dumpster' });
    });
    bodyM.count = dumps.length; lidM.count = dumps.length;
    for (const m of [bodyM, lidM]) { m.castShadow = true; m.receiveShadow = true; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; if (m.computeBoundingSphere) m.computeBoundingSphere(); else m.frustumCulled = false; g.scene.add(m); }
  }

  // ------------------------------------------------------------------ per-frame
  update(dt) {
    const g = this.game, pl = g.player;
    if (this.robbery) this.updateRobbery(dt);
    if (!pl.alive) {
      if (this.dialog) this.closeDialog();
      this.ladder = null;
      if (this.hideSpot) this.leaveHide(true);
      pl.hidden = false;
      this.prompt = null;
      this.hideEl.style.opacity = 0;
      return;
    }
    if (g.interiors) g.interiors.guard();
    if (pl.state === 'ladder') { this.updateLadder(dt); return; }
    if (pl.state === 'hiding') { this.updateHide(dt); return; }
    if (pl.hidden) pl.hidden = false;
    if (this.dialog) {
      const p = this.dialog.ped;
      const far = Math.hypot(p.x - pl.position.x, p.z - pl.position.z) > 6;
      if (far || p.state === 'dead' || p.state === 'knocked' || pl.state !== 'foot' || p.state === 'flee' || p.state === 'combat') this.closeDialog();
      else { p.faceTarget = { x: pl.position.x, z: pl.position.z }; if (p.state !== 'idle') p.state = 'idle'; pl.heading = dampAngle(pl.heading, Math.atan2(p.x - pl.position.x, p.z - pl.position.z), 6, dt); }
      this.prompt = null;
      return;
    }
    this.scan();
  }

  scan() {
    const g = this.game, pl = g.player;
    this.prompt = null;
    if (pl.state !== 'foot' || pl.vehicle) return;
    const px = pl.position.x, pz = pl.position.z, py = pl.position.y;
    const best = [];
    const add = (d, html, act) => best.push({ d, html, act });
    const I = g.interiors;
    for (const h of this.huts || []) {
      if (Math.abs(py - h.y) > 1.5) continue;
      const d = Math.hypot(h.stand.x - px, h.stand.z - pz);
      if (d < 2.4) add(d, `${KBD} Take elevator down`, () => this.roofDown(h));
    }
    if (I.current) {
      const r = I.current.room;
      if (r.lift) { const dl = Math.hypot(r.lift.x - px, r.lift.z - pz); if (dl < 2.2) add(dl, `${KBD} Take elevator to the roof`, () => this.roofUp(I.current.door)); }
      const de = Math.hypot(r.exit.x - px, r.exit.z - pz);
      if (de < 2.0) add(de * 0.5, `${KBD} Leave`, () => I.leave());
      for (const h of r.hides) { const d = Math.hypot(h.x - px, h.z - pz); if (d < 1.9) add(d, `${KBD} Hide in ${h.label}`, () => this.enterHide(h)); }
      for (const b of r.beds) { const d = Math.hypot(b.x - px, b.z - pz); if (d < 2.2) add(d, `${KBD} Sleep (6 hours)`, () => this.sleep()); }
    } else {
      const door = I.nearestDoor(px, pz, 1.9);
      if (door && Math.abs(py - LOT_Y) < 1.5) add(Math.hypot(door.x - px, door.z - pz) * 0.5, `${KBD} Enter ${door.kind === 'apartment' ? 'residence' : door.name}`, () => I.enter(door));
      for (const l of this.ladders) {
        if (Math.abs(l.x - px) > 3 || Math.abs(l.z - pz) > 3) continue;
        const bx = l.x + l.nx * 0.9, bz = l.z + l.nz * 0.9;
        const db = Math.hypot(bx - px, bz - pz);
        if (db < 1.5 && Math.abs(py - l.y0) < 1.2) add(db, `${KBD} Climb ladder`, () => this.startLadder(l, false));
        const dt2 = Math.hypot(l.topX - px, l.topZ - pz);
        if (dt2 < 2.0 && Math.abs(py - l.y1) < 1.0) add(dt2, `${KBD} Climb down`, () => this.startLadder(l, true));
      }
      for (const h of this.hides) {
        if (Math.abs(h.x - px) > 2.6 || Math.abs(h.z - pz) > 2.6) continue;
        const d = Math.hypot(h.x - px, h.z - pz);
        if (d < 2.4 && Math.abs(py - LOT_Y) < 1.2) add(d - 0.4, `${KBD} Hide in dumpster`, () => this.enterHide(h));
      }
    }
    // people
    let np = null, nd = 2.9;
    const hx = Math.sin(pl.heading), hz = Math.cos(pl.heading);
    for (const p of g.peds.list) {
      if (p.role !== 'civ' || p.missionTag) continue;
      if (!p.interiorNpc && !['walk', 'wander', 'idle'].includes(p.state)) continue;
      if (p.interiorNpc && p.state !== 'idle') continue;
      const dx = p.x - px, dz = p.z - pz, d = Math.hypot(dx, dz);
      if (d > nd || Math.abs(p.y - py) > 2) continue;
      if (d > 1.2 && (dx * hx + dz * hz) / d < -0.1) continue;
      nd = d; np = p;
    }
    if (np) {
      const nm = np.npcName || (np.npcName = fullName(np.id));
      add(nd - 0.3, `${KBD} Talk to ${nm}${np.npcTitle ? ' <span style="opacity:.6">(' + np.npcTitle + ')</span>' : ''}`, () => this.talk(np));
    }
    if (best.length) {
      best.sort((a, b) => a.d - b.d);
      this.prompt = best[0];
    }
  }

  pressE() {
    const g = this.game;
    if (this.dialog) return true;
    const pl = g.player;
    if (pl.state === 'ladder') { this.ladderE(); return true; }
    if (pl.state === 'hiding') { this.leaveHide(false); return true; }
    if (this.prompt) { const a = this.prompt.act; this.prompt = null; a(); return true; }
    return false;
  }

  // ------------------------------------------------------------------ ladders
  startLadder(l, fromTop) {
    const pl = this.game.player;
    this.ladder = l;
    pl.state = 'ladder';
    pl.vel.set(0, 0, 0);
    pl.crouching = false;
    pl.swimming = false;
    pl.heading = Math.atan2(-l.nx, -l.nz);
    pl.position.set(l.x + l.nx * 0.55, fromTop ? l.y1 - 0.5 : l.y0 + 0.1, l.z + l.nz * 0.55);
    this.game.hud.help('<kbd>W</kbd>/<kbd>S</kbd> climb · <kbd>E</kbd> or <kbd>Space</kbd> let go', 4);
  }

  updateLadder(dt) {
    const g = this.game, pl = g.player, inp = g.input, l = this.ladder;
    if (!l) { pl.state = 'foot'; return; }
    const dir = inp.axis('KeyS', 'KeyW');
    const sp = (inp.isDown('ShiftLeft') ? 3.4 : 2.2) * dir;
    pl.position.y += sp * dt;
    pl.position.x = l.x + l.nx * 0.55;
    pl.position.z = l.z + l.nz * 0.55;
    pl.vel.set(0, 0, 0);
    pl.heading = Math.atan2(-l.nx, -l.nz);
    pl.climbAnim = Math.abs(sp) * 0.9;
    pl.phase += dt * Math.abs(sp) * 2.2;
    pl.grounded = false;
    if (pl.position.y >= l.y1 + 0.15 && dir > 0) {
      // over the lip onto the roof
      pl.state = 'foot';
      pl.position.set(l.topX, l.y1, l.topZ);
      pl.heading = Math.atan2(-l.nx, -l.nz);
      pl.grounded = true; pl.climbAnim = 0;
      this.ladder = null;
      g.cameraCtl.yaw = pl.heading;
    } else if (pl.position.y <= l.y0 && dir < 0) {
      pl.state = 'foot';
      pl.position.set(l.x + l.nx * 1.0, l.y0, l.z + l.nz * 1.0);
      pl.climbAnim = 0; pl.grounded = true;
      this.ladder = null;
    } else if (inp.pressed('Space')) {
      pl.state = 'foot';
      pl.vel.set(l.nx * 3.2, 2.5, l.nz * 3.2);
      pl.position.x += l.nx * 0.3; pl.position.z += l.nz * 0.3;
      pl.grounded = false; pl.climbAnim = 0;
      this.ladder = null;
    }
    this.prompt = null;
  }
  ladderE() {
    const pl = this.game.player, l = this.ladder;
    if (!l) return;
    pl.state = 'foot'; pl.climbAnim = 0; pl.grounded = false;
    pl.vel.set(l.nx * 2, 0, l.nz * 2);
    this.ladder = null;
  }

  roofUp(door) {
    const g = this.game, h = (this.huts || []).find((q) => q.kind === door.kind);
    if (!h) return;
    g.interiors.leaveTo(h.stand.x, h.stand.z, h.y, Math.PI / 2, 'Rooftop helipad. Grab the helicopter to make your escape.');
  }
  roofDown(h) {
    const g = this.game, I = g.interiors;
    const door = I.doors.filter((d) => d.kind === h.kind).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0];
    if (!door) return;
    I.transition(() => {
      g.player.teleport(door.x + door.nx * 0.4, door.z + door.nz * 0.4, null, Math.atan2(door.nx, door.nz));
      g.cameraCtl.yaw = Math.atan2(door.nx, door.nz);
    });
  }

  // ------------------------------------------------------------------ hiding
  enterHide(h) {
    const g = this.game, pl = g.player;
    this.hideSpot = h;
    this.foundT = 0;
    pl.state = 'hiding';
    pl.hidden = true;
    pl.hiddenT = 0;
    pl.vel.set(0, 0, 0);
    pl.crouching = false;
    pl.aiming = false;
    pl.rig.root.visible = false;
    pl.position.set(h.x, g.interiors.current ? g.interiors.current.room.oy : h.y, h.z);
    this.hideEl.style.opacity = 1;
    g.audio && g.audio.ui('confirm');
    g.hud.notify(g.police.level > 0 ? 'You are hidden. Stay out of sight until the heat dies down.' : 'You are hidden.', 'info', 3);
  }

  updateHide(dt) {
    const g = this.game, pl = g.player, h = this.hideSpot;
    if (!h) { pl.state = 'foot'; pl.hidden = false; pl.rig.root.visible = true; return; }
    pl.hiddenT += dt;
    pl.vel.set(0, 0, 0);
    this.prompt = { d: 0, html: `${KBD} Come out`, act: () => this.leaveHide(false) };
    if (g.police.level > 0) {
      // a cop walking right past finds you
      let near = false;
      for (const p of g.peds.list) {
        if ((p.role === 'cop' || p.role === 'swat') && p.state !== 'dead' && (p.x - h.x) ** 2 + (p.z - h.z) ** 2 < 3.2 * 3.2) { near = true; break; }
      }
      this.foundT = near ? this.foundT + dt : Math.max(0, this.foundT - dt);
      if (this.foundT > 1.4) {
        g.hud.notify('<b>Found!</b> A cop spotted you.', 'warn', 3);
        this.leaveHide(true);
        for (const p of g.peds.list) if ((p.role === 'cop' || p.role === 'swat') && Math.hypot(p.x - h.x, p.z - h.z) < 12) { p.state = 'combat'; p.target = 'player'; }
      }
    }
  }

  leaveHide(forced) {
    const g = this.game, pl = g.player, h = this.hideSpot;
    this.hideSpot = null;
    pl.state = 'foot';
    pl.hidden = false;
    pl.rig.root.visible = true;
    if (h) {
      const inRoom = g.interiors.current;
      if (inRoom) pl.position.set(h.x + (h.nx || 0) * 1.4, inRoom.room.oy, h.z + (h.nz || 0) * 1.4);
      else pl.position.set(h.x + h.nx * 2.0, g.physics.groundHeight(h.x + h.nx * 2.0, h.z + h.nz * 2.0, 50, 1), h.z + h.nz * 2.0);
      pl.heading = Math.atan2(h.nx || 0, h.nz || 1);
      g.cameraCtl.yaw = pl.heading;
    }
    pl.vel.set(0, 0, 0);
    this.hideEl.style.opacity = 0;
    void forced;
  }

  sleep() {
    const g = this.game, pl = g.player;
    g.missions.save();
    pl.health = pl.maxHealth;
    g.env.time = (g.env.time + 6) % 24;
    g.hud.banner('SLEPT WELL', `Game saved. It is now ${g.env.hourString()}.`, 'pass', 3);
    g.audio && g.audio.ui('confirm');
    g.interiors.transition(() => {});
  }

  // ------------------------------------------------------------------ dialogue
  talk(ped) {
    const g = this.game;
    ped.talking = true;
    ped.state = 'idle';
    ped.faceTarget = { x: g.player.position.x, z: g.player.position.z };
    if (!ped.npcName) ped.npcName = fullName(ped.id);
    if (!ped.trait) ped.trait = TRAITS[ped.id % TRAITS.length];
    g.input.blockGame = true;
    this.dialog = { ped, node: null };
    g.audio && g.audio.ui('confirm');
    this.show(this.rootNode(ped));
  }

  show(node) {
    const d = this.dialog;
    if (!d) return;
    d.node = node;
    const p = d.ped;
    this.el.classList.remove('hidden');
    const money = this.game.player.money;
    this.el.innerHTML = `<div><span class="nm">${p.npcName}</span><span class="ti">${p.npcTitle || ({ friendly: 'Local', chatty: 'Local', grumpy: 'Local', nervous: 'Local', guide: 'Local guide', vendor: 'Street vendor' }[p.trait] || 'Local')}</span></div>
      <div class="tx">${node.text}</div>` +
      node.opts.map((o, i) => `<button class="op${o.price && money < o.price ? ' off' : ''}" data-i="${i}"><b>${i + 1}</b>${o.label}${o.price ? `<i>$${o.price}</i>` : ''}</button>`).join('');
    this.el.querySelectorAll('.op').forEach((b) => { b.onclick = () => this.choose(+b.dataset.i); });
  }

  choose(i) {
    const d = this.dialog;
    if (!d) return;
    const o = d.node.opts[i];
    if (!o) return;
    const g = this.game;
    if (o.price) {
      if (g.player.money < o.price) { g.hud.notify('Not enough cash.', 'warn', 2); return; }
      g.player.money -= o.price; g.hud.moneyDelta(-o.price); g.audio && g.audio.cash();
    }
    const r = o.fn ? o.fn() : null;
    if (!this.dialog) return;
    if (r === false || r === null || r === undefined) { this.closeDialog(); return; }
    this.show(r);
  }

  closeDialog() {
    const g = this.game, d = this.dialog;
    this.dialog = null;
    this.el.classList.add('hidden');
    g.input.blockGame = false;
    if (d) {
      const p = d.ped;
      p.talking = false;
      if (!p.interiorNpc && p.state === 'idle' && g.peds.resumeWalking) g.peds.resumeWalking(p);
    }
  }

  // helpers to compose nodes
  back(ped) { return { label: 'Anything else?', fn: () => this.rootNode(ped) }; }
  say(ped, text) { return { text, opts: [this.back(ped), { label: 'Goodbye.', fn: () => false }] }; }

  rootNode(ped) {
    if (ped.shopRole) return this.roleNode(ped);
    return this.civNode(ped);
  }

  civNode(ped) {
    const g = this.game, pl = g.player;
    const t = ped.trait;
    ped.greeted = ped.greeted || pick(GREET[t]);
    const opts = [
      { label: 'Can you give me directions?', fn: () => this.directionsNode(ped) },
      { label: 'Heard anything interesting lately?', fn: () => this.gossip(ped) },
      { label: 'I\'ll pay for a tip on hidden packages.', price: 50, fn: () => this.packageTip(ped) },
    ];
    if (t === 'vendor') opts.unshift({ label: 'One hot dog, please.', price: 8, fn: () => { pl.health = Math.min(pl.maxHealth, pl.health + 30); g.hud.notify('Hot dog: +30 health', 'money', 2.5); return this.say(ped, 'Extra mustard, on the house. Enjoy!'); } });
    opts.push({ label: 'Hand over your cash. Now.', fn: () => this.rob(ped) });
    opts.push({ label: 'Goodbye.', fn: () => false });
    return { text: ped.greeted, opts };
  }

  directionsNode(ped) {
    const g = this.game;
    const opts = DESTS.map(([label, type]) => ({ label, fn: () => this.giveDirections(ped, label, type) }));
    opts.push({ label: 'Never mind.', fn: () => this.rootNode(ped) });
    return { text: ped.trait === 'grumpy' ? 'Fine. Where to?' : 'Sure! Where do you need to go?', opts };
  }

  giveDirections(ped, label, type) {
    const g = this.game, pl = g.player;
    let best = null, bd = 1e12;
    for (const p of g.city.pois) {
      if (p.type !== type) continue;
      const d = (p.x - pl.position.x) ** 2 + (p.z - pl.position.z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) return this.say(ped, `Honestly, I have no idea where the ${label.toLowerCase()} is.`);
    const dx = best.x - pl.position.x, dz = best.z - pl.position.z, dist = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, -dz); // 0 = north
    const names = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
    const dir = names[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
    g.hud.waypoint = { x: best.x, z: best.z, color: '#c56cf0', route: true, label };
    g.audio && g.audio.ui('confirm');
    const km = dist >= 900 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist / 10) * 10 + ' m';
    const where = districtAt(best.x, best.z);
    return this.say(ped, `The ${label.toLowerCase()}? Head ${dir}, about ${km}. It is in ${where}. I put a marker on your map.`);
  }

  gossip(ped) {
    const g = this.game, pl = g.player;
    let line = pick(GOSSIP);
    if (ped.trait === 'grumpy' && Math.random() < 0.5) line = 'I don\'t pay attention to rumors. Go bother someone else.';
    if (ped.trait === 'nervous' && g.police.level > 0) line = 'Are the police after you? Please, go away!';
    if (ped.trait === 'chatty') line += ' ' + pick(GOSSIP);
    return this.say(ped, line);
  }

  packageTip(ped) {
    const g = this.game, pl = g.player;
    const spots = PACKAGE_SPOTS(g.city);
    let bi = -1, bd = 1e12;
    spots.forEach((s, i) => {
      if (g.missions.packages.has(i)) return;
      const d = (s.x - pl.position.x) ** 2 + (s.z - pl.position.z) ** 2;
      if (d < bd) { bd = d; bi = i; }
    });
    if (bi < 0) { pl.money += 50; g.hud.moneyDelta(50); return this.say(ped, 'Funny. There are no packages left to find. Here, have your money back.'); }
    const s = spots[bi];
    g.hud.waypoint = { x: s.x, z: s.z, color: '#6ed36a', route: true, label: 'Package' };
    return this.say(ped, `Nearest one I know of is in ${districtAt(s.x, s.z)}, about ${Math.round(Math.sqrt(bd) / 10) * 10} m from here. It is on your map now. Try not to look suspicious.`);
  }

  rob(ped) {
    const g = this.game, pl = g.player;
    const cash = randInt(15, 140);
    pl.money += cash; g.hud.moneyDelta(cash);
    g.hud.notify(`You took $${cash}.`, 'money', 2.5);
    ped.state = 'flee'; ped.timer = 12; ped.fleeFrom = { x: pl.position.x, z: pl.position.z };
    g.audio && g.audio.voice && g.audio.voice(ped, 'scream');
    g.police.reportCrime('assault', { x: ped.x, y: ped.y, z: ped.z }, 1);
    return false;
  }

  // ---- robberies
  armed() {
    const pl = this.game.player, w = pl.weapon, s = pl.weapons[pl.current];
    return !!(w && !w.melee && pl.current !== 'fists' && s && s.clip + s.ammo > 0);
  }

  startRobbery(ped) {
    const g = this.game, I = g.interiors, cur = I.current;
    if (!cur || !cur.room.rob || this.robbery) return false;
    const rob = cur.room.rob, door = cur.door;
    if (!this.armed()) return this.say(ped, 'Ha! With what, your finger? Come back with a gun, tough guy.');
    if (door.robbedT && Date.now() - door.robbedT < 600000) return this.say(ped, 'You already cleaned us out. There is nothing left. Please, just go!');
    const loot = Math.round(rob.loot[0] + Math.random() * (rob.loot[1] - rob.loot[0]));
    this.robbery = { ped, rob, door, t: 0, loot, paid: 0 };
    ped.state = 'surrender'; ped.timer = 999; ped.faceTarget = { x: g.player.position.x, z: g.player.position.z };
    if (g.police.level < rob.heat - 1) g.police.setLevel(rob.heat - 1);
    g.hud.notify('<b>HOLD-UP!</b> Stay inside until the bag is full. A silent alarm has been tripped.', 'warn', 5);
    g.audio && g.audio.voice && g.audio.voice(ped, 'scream');
    this.robEl.style.display = 'block';
    return false;
  }

  updateRobbery(dt) {
    const g = this.game, r = this.robbery, pl = g.player, I = g.interiors;
    if (!r) return;
    const dead = r.ped.state === 'dead' || r.ped.state === 'knocked';
    const gone = !I.current || I.current.door !== r.door;
    if (dead || gone || !pl.alive) { this.finishRobbery(false); return; }
    r.t += dt;
    const k = Math.min(1, r.t / r.rob.dur);
    r.paid = Math.round(r.loot * k);
    this.robEl.querySelector('.lb').textContent = `ROBBING ${r.rob.what.toUpperCase()}  $${r.paid.toLocaleString()}`;
    this.robEl.querySelector('.fl').style.width = (k * 100) + '%';
    if (k >= 1) this.finishRobbery(true);
  }

  finishRobbery(done) {
    const g = this.game, r = this.robbery, pl = g.player;
    this.robbery = null;
    this.robEl.style.display = 'none';
    if (!r) return;
    r.door.robbedT = Date.now();
    if (r.paid > 0) {
      pl.money += r.paid; g.hud.moneyDelta(r.paid); g.audio && g.audio.cash && g.audio.cash();
      pl.stats && (pl.stats.robbed = (pl.stats.robbed || 0) + r.paid);
    }
    if (r.ped.state === 'surrender') { r.ped.state = 'idle'; r.ped.robbed = true; r.ped.timer = 0; }
    if (r.paid > 0 || done) {
      g.police.setLevel(r.rob.heat);
      g.hud.notify(done ? `<b>Score!</b> You got away with $${r.paid.toLocaleString()}. Cops will be waiting outside.` : `You grabbed $${r.paid.toLocaleString()} and bolted. Cops will be waiting outside.`, 'money', 5);
    }
  }

  // ---- role-based talkers inside interiors
  buy(ped, label, price, fn, reply) { return { label, price, fn: () => { fn(); return this.say(ped, reply); } }; }

  roleNode(ped) {
    const g = this.game, pl = g.player;
    const r = ped.shopRole;
    const opts = [];
    const heal = (n) => { pl.health = Math.min(pl.maxHealth, pl.health + n); g.hud.notify(`+${n} health`, 'money', 2); };
    let text = 'Hello. How can I help?';
    switch (r) {
      case 'clerk':
        text = 'Welcome in. Everything is on the shelf, just tell me what you want.';
        opts.push(this.buy(ped, 'Snack bar (+25 health)', 12, () => heal(25), 'Good choice. Stay hydrated.'));
        opts.push(this.buy(ped, 'Energy drink (full stamina)', 10, () => { pl.stamina = 1; g.hud.notify('Stamina restored', 'money', 2); }, 'Cold from the fridge.'));
        opts.push(this.buy(ped, 'First-aid kit (full health)', 150, () => { pl.health = pl.maxHealth; g.hud.notify('Health restored', 'money', 2); }, 'Patch yourself up. You look rough.'));
        opts.push(this.buy(ped, 'Body armor vest', 400, () => { pl.armor = 100; g.hud.notify('Armor: 100', 'money', 2); }, 'Do not ask where it came from.'));
        opts.push(this.buy(ped, 'Pistol ammo (24 rounds)', 60, () => { pl.give('pistol', 24); g.hud.notify('+24 pistol rounds', 'money', 2); }, 'Keep it out of my store, please.'));
        break;
      case 'barista':
        text = 'Hi! What can I get started for you?';
        opts.push(this.buy(ped, 'Coffee (full stamina, +5 health)', 6, () => { pl.stamina = 1; heal(5); }, 'Enjoy, it is fresh.'));
        opts.push(this.buy(ped, 'Pastry (+15 health)', 8, () => heal(15), 'Still warm.'));
        break;
      case 'bartender':
        text = 'What\'ll it be?';
        opts.push(this.buy(ped, 'Beer (+10 health)', 10, () => heal(10), 'Cold one coming up.'));
        opts.push(this.buy(ped, 'Whiskey (+25 health)', 20, () => heal(25), 'That ought to settle your nerves.'));
        break;
      case 'nurse':
        text = pl.health < pl.maxHealth ? 'You look like you could use treatment.' : 'You look fine to me. Anything else?';
        if (pl.health < pl.maxHealth) opts.push(this.buy(ped, 'Full treatment', 200, () => { pl.health = pl.maxHealth; g.hud.notify('Health restored', 'money', 2); }, 'There. Try to stay out of trouble.'));
        opts.push({ label: 'Is there anything unusual here?', fn: () => this.say(ped, 'There is a helicopter pad on the roof. Staff only. Obviously.') });
        break;
      case 'sergeant':
        text = g.police.level > 0 ? 'You have some nerve walking in here.' : 'Anything to report?';
        if (g.police.level > 0) opts.push({ label: `Let's settle this quietly (fine)`, price: 700 * g.police.level, fn: () => { g.police.setLevel(0); g.hud.notify('Wanted level cleared.', 'money', 3); return this.say(ped, 'We never had this conversation.'); } });
        opts.push({ label: 'How do I lose the cops?', fn: () => this.say(ped, 'Break line of sight, change cars or hide: dumpsters, alleys, any building. Stay out of sight long enough and they give up.') });
        break;
      case 'teller':
        text = 'Welcome to Solana Savings & Trust.';
        opts.push({ label: 'Check my balance', fn: () => this.say(ped, `You are carrying $${pl.money.toLocaleString()} in cash. We hold nothing of yours. Yet.`) });
        opts.push({ label: 'Tell me about the vault.', fn: () => this.say(ped, 'The vault? Never heard of it. Please step away from the window.') });
        break;
      case 'concierge':
        text = 'Welcome to the hotel. Can I interest you in a room?';
        opts.push({ label: 'Rent a room (sleep 8 hours, save game)', price: 150, fn: () => { g.missions.save(); pl.health = pl.maxHealth; g.env.time = (g.env.time + 8) % 24; g.interiors.transition(() => {}); g.hud.banner('GAME SAVED', `You slept eight hours. It is ${g.env.hourString()}.`, 'pass', 3); return false; } });
        break;
      case 'jeweler':
        text = 'Welcome. Everything here is insured. Take your time.';
        opts.push(this.buy(ped, 'Silver chain (+10 armor, looks sharp)', 900, () => { pl.armor = Math.min(100, pl.armor + 10); g.hud.notify('+10 armor', 'money', 2); }, 'Beautiful choice.'));
        opts.push({ label: 'Do you have security?', fn: () => this.say(ped, 'A silent alarm under the counter, and the glass is shatterproof. Not that I expect trouble.') });
        break;
      case 'cashier':
        text = 'Welcome to the Golden Palm. Chips, or maybe a spin on the slots?';
        opts.push({ label: 'Spin the slots', price: 100, fn: () => { const w = Math.random(); if (w < 0.08) { pl.money += 1500; g.hud.moneyDelta(1500); g.hud.notify('<b>JACKPOT!</b> +$1,500', 'money', 4); return this.say(ped, 'Jackpot! Lucky you.'); } if (w < 0.4) { pl.money += 200; g.hud.moneyDelta(200); return this.say(ped, 'A small win. Would you like another spin?'); } return this.say(ped, 'No luck this time. The house always wins.'); } });
        opts.push({ label: 'Any big spenders in tonight?', fn: () => this.say(ped, 'Plenty. The cage is full on a Friday. Not that I should be telling you that.') });
        break;
      case 'guard':
        text = 'Vasquez Holdings. Do you have an appointment?';
        opts.push({ label: 'I need to see Mr. Vasquez.', fn: () => this.say(ped, 'Mr. Vasquez does not see walk-ins. Leave your name with the desk and go.') });
        opts.push({ label: 'Is there roof access?', fn: () => this.say(ped, 'Helipad on top. Staff and executives only. Do not even think about it.') });
        break;
      default: break;
    }
    const cur = g.interiors.current;
    if (cur && cur.room.rob && !this.robbery) {
      if (ped.robbed) { text = 'Please... take what you want, just leave. The police are coming.'; opts.length = 0; }
      else opts.push({ label: 'Stick \'em up! Empty it out. Now.', fn: () => this.startRobbery(ped) });
    }
    if (!ped.robbed) opts.push({ label: 'Heard anything interesting?', fn: () => this.gossip(ped) });
    opts.push({ label: 'Goodbye.', fn: () => false });
    return { text, opts };
  }
}
