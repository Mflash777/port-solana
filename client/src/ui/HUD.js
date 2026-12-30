// In-game HUD: minimap with health/armour/stamina, wanted stars, money,
// weapon + ammo, objectives, subtitles, notifications, area/vehicle names,
// speedometer, crosshair, mission timer, banners, weapon wheel and chat.

import { MapDrawer } from './Minimap.js';
import { WEAPONS, WEAPON_BY_ID } from '../combat/Weapons.js';
import { districtAt } from '../world/Layout.js';
import { formatMoney, clamp, damp } from '../engine/MathUtils.js';

const STAR_SVG = '<svg viewBox="0 0 24 24" class="star"><path fill="#fff" stroke="#000" stroke-width="1" d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 21l1.6-7L2 9.2l7.1-.6z"/></svg>';

export class HUD {
  constructor(game, root) {
    this.game = game;
    const el = (this.el = document.createElement('div'));
    el.id = 'hud';
    el.className = 'hidden';
    el.innerHTML = `
      <div id="cine-bars" class="off"></div>
      <div id="minimap-wrap"><canvas id="minimap" width="270" height="172"></canvas>
        <div class="bars"><div class="bar health"><i></i></div><div class="bar armor"><i></i></div><div class="bar stamina"><i></i></div></div></div>
      <div id="topright" class="hud-text">
        <div id="wanted">${STAR_SVG.repeat(5)}</div>
        <div id="money">$0<span class="delta"></span></div>
        <div id="weapon"><span class="wname"></span> <span class="ammo"></span></div>
      </div>
      <div id="help" class="hidden"></div>
      <div id="mission-panel" class="hidden"><div class="mp-head"></div><div class="mp-body"></div></div>
      <div id="notify"></div>
      <div id="timer" class="hidden"></div>
      <div id="racepos" class="hud-text hidden" style="position:absolute;right:26px;top:240px;font-family:var(--hud-font);font-size:48px"></div>
      <div id="objective" class="hud-text"></div>
      <div id="subtitle" class="hud-text"></div>
      <div id="interact" class="hidden"></div>
      <div id="area" class="hud-text" style="opacity:0"><div class="area-name"></div><div class="veh-name"></div></div>
      <div id="speedo" class="hidden hud-text"><canvas width="230" height="150"></canvas><div class="gear"></div><div class="spd">0</div><div class="unit">MPH</div><div class="extra"></div></div>
      <div id="crosshair" class="hidden"></div>
      <div id="flash"></div>
      <div id="banner"></div>
      <div id="bigcount" class="hud-text" style="position:absolute;left:0;right:0;top:30%;text-align:center;font-family:var(--hud-font);font-size:140px;opacity:0;transition:opacity .3s"></div>
      <div id="wheel" class="hidden"><div class="ring"></div><div class="center"></div></div>
      <div id="chat" class="hidden"><div class="log"></div><input maxlength="140" placeholder="Say something... (Enter)" class="hidden"/></div>
      <div id="mpstatus" class="hidden"></div>
      <div id="fps" class="hidden"></div>`;
    root.appendChild(el);
    const $ = (s) => el.querySelector(s);
    this.$ = $;
    this.mini = $('#minimap').getContext('2d');
    this.speedo = $('#speedo canvas').getContext('2d');
    this.mapDrawer = new MapDrawer(game);
    this.notifs = [];
    this.subT = 0; this.areaT = 0; this.vehT = 0; this.bannerT = 0; this.bannerOpen = false;
    this.currentArea = '';
    this.moneyShown = 0;
    this.deltaT = 0;
    this.flashT = 0;
    this.hitT = 0;
    this.wheelOpen = false;
    this.wheelSel = null;
    this.wheelVec = { x: 0, y: 0 };
    this.waypoint = null;
    this.fpsT = 0; this.frames = 0;
    this.miniZoom = 1.4;
    this.chatLog = [];
    // weapon wheel segments
    const wheel = $('#wheel');
    this.wheelSegs = WEAPONS.map((w, i) => {
      const a = (i / WEAPONS.length) * Math.PI * 2 - Math.PI / 2;
      const d = document.createElement('div');
      d.className = 'seg';
      d.style.left = 210 + Math.cos(a) * 150 + 'px';
      d.style.top = 210 + Math.sin(a) * 150 + 'px';
      d.innerHTML = `<div class="ic">${w.icon}</div><div>${w.name}</div><div class="am"></div>`;
      wheel.appendChild(d);
      return { w, d, a };
    });
    const chatInput = $('#chat input');
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const msg = chatInput.value.trim();
        if (msg && game.net) game.net.sendChat(msg);
        chatInput.value = '';
        this.closeChat();
        e.preventDefault();
      } else if (e.key === 'Escape') { this.closeChat(); }
      e.stopPropagation();
    });
  }

  show(v) { this.el.classList.toggle('hidden', !v); }

  // ------------------------------------------------------------- messages
  setObjective(html) { if (this._obj !== html) { this._obj = html; this.$('#objective').innerHTML = html || ''; } }
  subtitle(who, text, sec = 4) {
    this.$('#subtitle').innerHTML = who ? `<span class="who">${who}:</span>${text}` : text;
    this.subT = sec;
  }
  notify(html, kind = 'info', sec = 4) {
    const d = document.createElement('div');
    d.className = 'toast ' + kind;
    d.innerHTML = html;
    this.$('#notify').appendChild(d);
    this.notifs.push({ d, t: sec });
    if (this.notifs.length > 4) { const o = this.notifs.shift(); o.d.remove(); }
    if (kind === 'mission') this.game.audio && this.game.audio.ui('notify');
  }
  help(html, sec = 4) {
    const h = this.$('#help');
    h.innerHTML = html;
    h.classList.remove('hidden');
    this.helpT = sec;
  }
  missionTitle(title, kind) {
    const b = this.$('#banner');
    b.innerHTML = `<div class="stripe"><div class="sub" style="color:#ffcf3a;font-size:22px;letter-spacing:4px">${kind}</div><div class="big">${title.toUpperCase()}</div></div>`;
    this.bannerT = 3.5;
    this.bannerOpen = false;
  }
  banner(title, sub, kind = 'pass', sec = 5, buttons = null) {
    const b = this.$('#banner');
    b.innerHTML = `<div class="stripe"><div class="big ${kind}">${title}</div><div class="sub">${sub || ''}</div>${buttons ? '<div class="btns"></div>' : ''}</div>`;
    if (buttons) {
      const bt = b.querySelector('.btns');
      for (const x of buttons) {
        const btn = document.createElement('button');
        btn.className = 'btn small';
        btn.textContent = x.label;
        btn.onclick = () => { x.fn(); this.clearBanner(); };
        bt.appendChild(btn);
      }
    }
    this.bannerT = sec;
    this.bannerOpen = true;
  }
  clearBanner() { this.$('#banner').innerHTML = ''; this.bannerOpen = false; this.bannerT = 0; }
  setTimer(sec) {
    const t = this.$('#timer');
    if (sec === null || sec === undefined) { t.classList.add('hidden'); return; }
    t.classList.remove('hidden');
    const s = Math.max(0, sec);
    t.textContent = `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    t.classList.toggle('warn', s < 10);
  }
  setRacePos(pos, total) {
    const r = this.$('#racepos');
    if (!pos) { r.classList.add('hidden'); return; }
    r.classList.remove('hidden');
    r.innerHTML = `${pos}<small style="font-size:24px">/${total}</small>`;
  }
  bigCount(text) {
    const b = this.$('#bigcount');
    b.textContent = text;
    b.style.opacity = 1;
    clearTimeout(this._bc);
    this._bc = setTimeout(() => (b.style.opacity = 0), 800);
  }
  moneyDelta(n) {
    const d = this.$('#money .delta');
    d.textContent = (n >= 0 ? '+' : '-') + formatMoney(Math.abs(n));
    d.style.color = n >= 0 ? '' : '#e5453c';
    this.deltaT = 3;
  }
  showVehicleName(name) {
    this.$('#area .veh-name').textContent = name;
    this.vehT = 3;
  }
  damageFlash() { this.flashT = 0.5; }
  hitMarker() { this.hitT = 0.12; }
  cinematic(on) { this.$('#cine-bars').classList.toggle('off', !on); }

  // ------------------------------------------------------------- chat
  openChat() {
    const c = this.$('#chat'), i = this.$('#chat input');
    c.classList.remove('hidden');
    i.classList.remove('hidden');
    this.game.input.blockGame = true;
    this.game.input.exitLock();
    this.chatOpen = true;
    setTimeout(() => i.focus(), 10);
  }
  closeChat() {
    this.$('#chat input').classList.add('hidden');
    this.game.input.blockGame = false;
    this.chatOpen = false;
    this.game.input.requestLock();
  }
  chat(name, msg, color = '#ffd23f') {
    const c = this.$('#chat');
    c.classList.remove('hidden');
    const d = document.createElement('div');
    const safe = String(msg).replace(/[<>&]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[ch]));
    d.innerHTML = `<b style="color:${color}">${name}:</b> ${safe}`;
    const log = c.querySelector('.log');
    log.appendChild(d);
    while (log.children.length > 8) log.firstChild.remove();
    this.chatT = 12;
  }

  // ------------------------------------------------------------- weapon wheel
  updateWheel(dt) {
    const g = this.game, inp = g.input, pl = g.player;
    const open = inp.isDown('Tab') && pl.alive && !pl.vehicle;
    const wheel = this.$('#wheel');
    if (open && !this.wheelOpen) {
      this.wheelOpen = true;
      this.wheelVec = { x: 0, y: 0 };
      wheel.classList.remove('hidden');
      g.timeScaleTarget = 0.25;
    }
    if (!this.wheelOpen) return;
    // mouse picks a segment (camera does not rotate while wheel is open)
    const [mx, my] = [inp.mdx, inp.mdy];
    inp.mdx = 0; inp.mdy = 0;
    this.wheelVec.x = clamp(this.wheelVec.x + mx, -120, 120);
    this.wheelVec.y = clamp(this.wheelVec.y + my, -120, 120);
    if (Math.hypot(this.wheelVec.x, this.wheelVec.y) > 30) {
      const a = Math.atan2(this.wheelVec.y, this.wheelVec.x);
      let best = null, bd = 9;
      for (const s of this.wheelSegs) {
        const d = Math.abs(Math.atan2(Math.sin(a - s.a), Math.cos(a - s.a)));
        if (d < bd) { bd = d; best = s; }
      }
      this.wheelSel = best;
    }
    for (const s of this.wheelSegs) {
      const st = pl.weapons[s.w.id];
      const usable = st.owned && (s.w.melee || st.clip + st.ammo > 0);
      s.d.classList.toggle('locked', !usable);
      s.d.classList.toggle('sel', this.wheelSel === s);
      s.d.querySelector('.am').textContent = s.w.melee ? '' : st.owned ? `${st.clip} / ${st.ammo}` : 'LOCKED';
    }
    const cur = this.wheelSel ? this.wheelSel.w : pl.weapon;
    this.$('#wheel .center').innerHTML = `${cur.name}<small>${cur.melee ? '' : (pl.weapons[cur.id].clip + ' / ' + pl.weapons[cur.id].ammo)}</small>`;
    if (!open) {
      this.wheelOpen = false;
      wheel.classList.add('hidden');
      g.timeScaleTarget = 1;
      if (this.wheelSel) pl.selectWeapon(this.wheelSel.w.id);
      this.wheelSel = null;
    }
  }

  // ------------------------------------------------------------- per-frame
  update(dt, rdt) {
    const g = this.game, pl = g.player, $ = this.$;
    // bars
    $('.bar.health i').style.width = `${(pl.health / pl.maxHealth) * 100}%`;
    $('.bar.health').classList.toggle('low', pl.health < pl.maxHealth * 0.25);
    $('.bar.armor i').style.width = `${pl.armor}%`;
    $('.bar.stamina i').style.width = `${pl.stamina * 100}%`;
    // stars
    const lvl = g.police.level;
    const stars = $('#wanted').children;
    for (let i = 0; i < 5; i++) stars[i].classList.toggle('on', i < lvl);
    $('#wanted').classList.toggle('flash', g.police.flash);
    $('#wanted').style.visibility = lvl > 0 || this.starsT > 0 ? 'visible' : 'hidden';
    // money (animated counter)
    this.moneyShown = Math.abs(this.moneyShown - pl.money) < 1 ? pl.money : damp(this.moneyShown, pl.money, 8, rdt);
    $('#money').firstChild.nodeValue = formatMoney(this.moneyShown);
    this.deltaT -= rdt;
    if (this.deltaT <= 0) $('#money .delta').textContent = '';
    // weapon
    const w = pl.weapon, st = pl.weapons[pl.current];
    $('#weapon .wname').textContent = w.name;
    $('#weapon .ammo').innerHTML = w.melee ? '' : pl.reloadT > 0 ? 'RELOADING' : `${st.clip} <small>/ ${st.ammo}</small>`;
    // crosshair
    const ch = $('#crosshair');
    const showCross = pl.alive && (pl.aiming || (!pl.vehicle && !w.melee && pl.fireCd > -0.3));
    ch.classList.toggle('hidden', !showCross);
    ch.classList.toggle('dot', !pl.aiming);
    this.hitT -= rdt;
    ch.classList.toggle('hit', this.hitT > 0);
    // speedo
    const v = pl.vehicle;
    $('#speedo').classList.toggle('hidden', !v);
    if (v) this.drawSpeedo(v);
    // area name
    const area = districtAt(pl.position.x, pl.position.z);
    if (area !== this.currentArea) { this.currentArea = area; $('#area .area-name').textContent = area; this.areaT = 4; }
    this.areaT -= rdt; this.vehT -= rdt;
    if (this.vehT <= 0) $('#area .veh-name').textContent = '';
    $('#area').style.opacity = (this.areaT > 0 || this.vehT > 0) && !v ? 1 : (this.vehT > 0 ? 1 : 0);
    $('#area').style.bottom = v ? '190px' : '30px';
    // subtitles, notifications, help
    this.subT -= rdt;
    if (this.subT <= 0) $('#subtitle').innerHTML = '';
    for (let i = this.notifs.length - 1; i >= 0; i--) {
      const n = this.notifs[i];
      n.t -= rdt;
      if (n.t <= 0) { n.d.remove(); this.notifs.splice(i, 1); }
    }
    if (this.helpT !== undefined) { this.helpT -= rdt; if (this.helpT <= 0) { $('#help').classList.add('hidden'); this.helpT = undefined; } }
    this.bannerT -= rdt;
    if (this.bannerT <= 0 && $('#banner').innerHTML) { $('#banner').innerHTML = ''; this.bannerOpen = false; }
    this.flashT -= rdt;
    $('#flash').style.opacity = Math.max(0, this.flashT * 1.6);
    g.gfx.grade.uniforms.uLowHealth.value = pl.alive ? clamp(1 - pl.health / (pl.maxHealth * 0.3), 0, 1) * 0.8 : 1;
    if (this.chatT !== undefined && !this.chatOpen) { this.chatT -= rdt; if (this.chatT <= 0) { $('#chat').classList.add('hidden'); this.chatT = undefined; } }
    // interaction prompt
    this.updateInteract();
    // minimap
    const blips = g.missions.blips();
    const routeB = blips.find((b) => b.route) || (this.waypoint && !g.missions.active ? this.waypoint : null);
    this.mapDrawer.updateRoute(rdt, routeB);
    const sp = v ? (v.isAir ? v.vel.length() : v.speed) : 0;
    this.miniZoom = damp(this.miniZoom, v ? (v.isAir ? 0.35 : clamp(1.3 - sp / 60, 0.55, 1.3)) : 1.5, 2, rdt);
    if (this.waypoint && Math.hypot(this.waypoint.x - pl.position.x, this.waypoint.z - pl.position.z) < 20) { this.waypoint = null; g.audio.ui('confirm'); }
    this.mapDrawer.drawMini(this.mini, 270, 172, this.miniZoom, blips);
    // fps
    this.frames++; this.fpsT += rdt;
    if (this.fpsT > 0.5) {
      const f = $('#fps');
      f.classList.toggle('hidden', !g.settings.get('showFps'));
      const info = g.gfx.renderer.info.render;
      f.textContent = `${Math.round(this.frames / this.fpsT)} FPS · ${info.calls} draws · ${(info.triangles / 1000).toFixed(0)}k tris · peds ${g.peds.list.length} · cars ${g.vehicles.list.length}`;
      this.frames = 0; this.fpsT = 0;
    }
    // mp status
    const mp = $('#mpstatus');
    if (g.net && g.net.connected) {
      mp.classList.remove('hidden');
      mp.innerHTML = `ONLINE · ${g.net.room} · ${g.net.remotes.size + 1} players<br>` + [...g.net.remotes.values()].map((r) => `<span class="pl" style="color:${r.color}">${r.name}</span>`).join(' ');
    } else mp.classList.add('hidden');
  }

  updateInteract() {
    const g = this.game, pl = g.player, it = this.$('#interact');
    let text = '';
    if (pl.alive && !pl.vehicle && pl.state === 'foot') {
      const veh = g.vehicles.nearest(pl.position.x, pl.position.z, 4.5, (v) => v.mode !== 'remote' && !v.exploded);
      if (veh) text = `<kbd>F</kbd> ${veh.mode === 'traffic' || (veh.driver && veh.driver !== 'player') ? 'Carjack' : 'Enter'} ${veh.type.name}`;
      const s = g.city.spots;
      if (s.arms && Math.hypot(pl.position.x - s.arms.x, pl.position.z - s.arms.z) < 3.5) { text = '<kbd>E</kbd> Shop at Arms Depot'; this.interact = 'shop'; }
      else if (s.safehouse && Math.hypot(pl.position.x - s.safehouse.x, pl.position.z - s.safehouse.z) < 3) { text = '<kbd>E</kbd> Save game & rest'; this.interact = 'save'; }
      else if (s.hospital && Math.hypot(pl.position.x - s.hospital.x, pl.position.z - s.hospital.z) < 3 && pl.health < pl.maxHealth) { text = '<kbd>E</kbd> Treatment ($200)'; this.interact = 'heal'; }
      else this.interact = null;
    } else if (pl.vehicle && !pl.vehicle.isAir) {
      const s = g.city.spots.respray;
      if (s && Math.hypot(pl.vehicle.pos.x - s.x, pl.vehicle.pos.z - s.z) < 7) {
        text = `<kbd>E</kbd> Repair & respray ($${g.police.level > 0 ? 1000 : 300})`;
        this.interact = 'respray';
      } else this.interact = null;
    } else this.interact = null;
    const ip = g.interactions && g.interactions.prompt;
    if (ip && !this.interact) text = text ? text + '&nbsp;&nbsp;·&nbsp;&nbsp;' + ip.html : ip.html;
    if (pl.state === 'ladder') text = '<kbd>W</kbd>/<kbd>S</kbd> climb &nbsp;·&nbsp; <kbd>Space</kbd> jump off';
    if (text !== this._int) { this._int = text; it.innerHTML = text; it.classList.toggle('hidden', !text); }
  }

  drawSpeedo(v) {
    const ctx = this.speedo, W = 230, H = 150, $ = this.$;
    const kmh = this.game.settings.get('units') === 'kmh';
    const sp = v.isAir ? v.vel.length() : Math.abs(v.forwardSpeed);
    const val = sp * (kmh ? 3.6 : 2.237);
    const max = (v.type.maxSpeed || 60) * (kmh ? 3.6 : 2.237) * 1.1;
    ctx.clearRect(0, 0, W, H);
    const cx = W - 85, cy = 92, R = 68;
    const a0 = Math.PI * 0.8, a1 = Math.PI * 2.2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(cx, cy, R, a0, a1); ctx.stroke();
    const t = clamp(val / max, 0, 1);
    const grad = ctx.createLinearGradient(cx - R, 0, cx + R, 0);
    grad.addColorStop(0, '#7be07b'); grad.addColorStop(0.7, '#ffd23f'); grad.addColorStop(1, '#ff4d4d');
    ctx.strokeStyle = grad; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(cx, cy, R, a0, a0 + (a1 - a0) * t); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2;
    for (let k = 0; k <= 10; k++) {
      const a = a0 + ((a1 - a0) * k) / 10;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * (R - 12), cy + Math.sin(a) * (R - 12)); ctx.lineTo(cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6)); ctx.stroke();
    }
    // rpm bar
    const gearSpan = (v.type.maxSpeed || 60) / 6;
    const gear = v.isAir ? 0 : v.forwardSpeed < -0.5 ? -1 : Math.min(6, Math.floor(sp / gearSpan) + 1);
    const rpm = v.isAir ? (v.throttleLevel || v.rotor || 0) : v.engineOn ? clamp(((sp % gearSpan) / gearSpan) * 0.75 + 0.2 + v.controls.throttle * 0.05, 0, 1) : 0;
    v.rpm = rpm; v.gear = gear;
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(14, H - 22, 90, 6);
    ctx.fillStyle = rpm > 0.85 ? '#ff4d4d' : '#ffffff'; ctx.fillRect(14, H - 22, 90 * rpm, 6);
    // damage
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(14, H - 12, 90, 4);
    ctx.fillStyle = v.health > 500 ? '#7be07b' : v.health > 250 ? '#ffd23f' : '#ff4d4d'; ctx.fillRect(14, H - 12, 90 * clamp(v.health / 1000, 0, 1), 4);
    $('#speedo .spd').textContent = Math.round(val);
    $('#speedo .unit').textContent = v.isAir ? (kmh ? 'KM/H' : 'KTS') : kmh ? 'KM/H' : 'MPH';
    if (v.isAir) $('#speedo .spd').textContent = Math.round(kmh ? val : sp * 1.944);
    $('#speedo .gear').textContent = v.isAir ? '' : gear === -1 ? 'R' : sp < 0.5 ? 'N' : gear;
    $('#speedo .extra').textContent = v.isAir
      ? `ALT ${Math.round(v.pos.y)} m · ${v.type.air === 'plane' ? 'THR ' + Math.round(v.throttleLevel * 100) + '%' : 'ROTOR ' + Math.round(v.rotor * 100) + '%'}`
      : `${v.type.name.toUpperCase()}${v.lights ? ' · LIGHTS' : ''}${v.siren ? ' · SIREN' : ''}${this.game.audio && this.game.audio.radioName ? ' · ' + this.game.audio.radioName : ''}`;
  }
}

export { WEAPON_BY_ID };
