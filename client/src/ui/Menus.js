// Front-end screens: loading, title menu, pause menu (map with waypoints,
// missions, character & stats, settings, online, controls) and the shop.

import { QUALITY_PRESETS } from '../engine/Settings.js';
import { WEAPONS } from '../combat/Weapons.js';
import { formatMoney, clamp } from '../engine/MathUtils.js';
import { CITY_NAME } from '../world/Layout.js';

const CONTROLS = [
  ['On foot', ''],
  ['Move', 'W A S D'], ['Look', 'Mouse'], ['Sprint', 'Shift'], ['Jump', 'Space'], ['Crouch', 'C'], ['Walk toggle', 'X'],
  ['Aim / Fire', 'Right mouse / Left mouse'], ['Reload', 'R'], ['Weapon wheel', 'Hold Tab'], ['Select weapon', '1-7 / Mouse wheel'],
  ['Enter / exit vehicle', 'F'], ['Interact: talk, enter doors, ladders, hide', 'E'], ['Ladder: climb / let go', 'W S / Space'], ['Camera mode', 'V'],
  ['Driving', ''],
  ['Throttle / Brake & reverse', 'W / S'], ['Steer', 'A / D'], ['Handbrake', 'Space'], ['Horn', 'H'], ['Headlights', 'L'],
  ['Siren (police cars)', 'G'], ['Radio station', '. (period)'], ['Drive-by', 'Right mouse + Left mouse'],
  ['Helicopter', ''],
  ['Climb / Descend', 'Shift / Space'], ['Pitch & strafe', 'W S A D'], ['Turn', 'Q / E'],
  ['Plane', ''],
  ['Throttle up / down', 'Shift / Space'], ['Pitch', 'W / S (or arrows)'], ['Roll', 'A / D'], ['Rudder', 'Q / E'],
  ['General', ''],
  ['Pause menu / map', 'Esc / M'], ['Chat (online)', 'T'], ['Toggle FPS', 'F3'], ['Quick save', 'F5'],
];

export class Menus {
  constructor(game, root) {
    this.game = game;
    this.root = root;
    this.tab = 'map';
    this.view = { cx: 200, cz: 200, zoom: 0.45 };
    this.build();
  }

  build() {
    const r = this.root;
    r.insertAdjacentHTML('beforeend', `
      <div id="loading" class="screen"><div class="logo"><div class="l1">${CITY_NAME.split(' ')[0].toUpperCase()}<br>${CITY_NAME.split(' ')[1].toUpperCase()}</div><div class="l2">OPEN CITY</div></div>
        <div class="bar-out"><div class="bar-in"></div></div><div class="msg">Loading…</div></div>
      <div id="title" class="screen hidden"><div class="col">
        <div class="logo"><div class="l1">PORT<br>SOLANA</div><div class="l2">OPEN CITY</div></div>
        <div class="menu" id="title-menu"></div>
        <div id="title-sub" class="panel hidden" style="margin-top:16px"></div>
        <div class="foot">An original open-world game built with Three.js.<br>Click a menu item to start. The game locks your mouse while you play; press Esc to pause.</div>
      </div></div>
      <div id="pause" class="screen hidden">
        <div class="ptop"><div class="logo"><div class="l1" style="font-size:60px">PORT SOLANA</div></div><div class="stats" id="pause-stats"></div></div>
        <div class="tabs" id="pause-tabs"></div>
        <div class="pbody" id="pause-body"></div>
        <div class="pfoot"><button class="btn small" id="btn-resume">Resume</button><button class="btn small" id="btn-save">Save game</button><button class="btn small" id="btn-quit">Quit to title</button></div>
      </div>
      <div id="shop" class="screen hidden"><div class="box"><h3 class="sec">ARMS DEPOT</h3><div id="shop-items"></div>
        <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center"><span id="shop-money"></span><button class="btn small" id="shop-close">Leave (Esc)</button></div></div></div>`);
    const $ = (s) => r.querySelector(s);
    this.$ = $;
    $('#btn-resume').onclick = () => this.game.resume();
    $('#btn-save').onclick = () => { this.game.missions.save(); this.game.audio.ui('confirm'); this.game.hud.notify('Game saved.', 'money', 2); this.renderTab(); };
    $('#btn-quit').onclick = () => { this.game.missions.save(); location.reload(); };
    $('#shop-close').onclick = () => this.closeShop();
    const tabs = [['map', 'Map'], ['missions', 'Missions'], ['character', 'Character'], ['settings', 'Settings'], ['online', 'Online'], ['controls', 'Controls']];
    const tb = $('#pause-tabs');
    for (const [id, label] of tabs) {
      const b = document.createElement('button');
      b.className = 'tab';
      b.textContent = label;
      b.dataset.tab = id;
      b.onclick = () => { this.tab = id; this.game.audio.ui('tick'); this.renderTab(); };
      tb.appendChild(b);
    }
    for (const b of r.querySelectorAll('.btn, .tab')) b.addEventListener('mouseenter', () => this.game.audio && this.game.audio.ui('hover'));
  }

  // ----------------------------------------------------------- loading
  setLoading(p, msg) {
    this.$('#loading .bar-in').style.width = `${Math.round(p * 100)}%`;
    if (msg) this.$('#loading .msg').textContent = msg;
  }
  hideLoading() { this.$('#loading').classList.add('hidden'); }

  // ----------------------------------------------------------- title
  showTitle(hasSave) {
    const g = this.game;
    this.$('#title').classList.remove('hidden');
    const m = this.$('#title-menu');
    m.innerHTML = '';
    const add = (label, fn, dis) => {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = label;
      b.disabled = !!dis;
      b.onclick = () => { g.audio.unlock(); g.audio.ui('confirm'); fn(); };
      b.onmouseenter = () => g.audio && g.audio.ui('hover');
      m.appendChild(b);
    };
    if (hasSave) add('Continue story', () => g.startGame('continue'));
    add('New story', () => g.startGame('new'));
    add('Free roam', () => g.startGame('free'));
    add('Multiplayer', () => this.titleSub('online'));
    add('Settings', () => this.titleSub('settings'));
    add('Controls', () => this.titleSub('controls'));
  }
  titleSub(kind) {
    const sub = this.$('#title-sub');
    sub.classList.remove('hidden');
    sub.style.maxHeight = '52vh';
    sub.style.overflow = 'auto';
    sub.style.width = kind === 'controls' ? '520px' : '560px';
    sub.innerHTML = '';
    if (kind === 'settings') this.settingsPanel(sub);
    if (kind === 'controls') this.controlsPanel(sub);
    if (kind === 'online') this.onlinePanel(sub, true);
  }
  hideTitle() { this.$('#title').classList.add('hidden'); }

  // ----------------------------------------------------------- pause
  openPause(tab) {
    if (tab) this.tab = tab;
    const g = this.game;
    const p = g.player.vehicle ? g.player.vehicle.pos : g.player.position;
    this.view.cx = p.x; this.view.cz = p.z;
    this.$('#pause').classList.remove('hidden');
    this.renderTab();
  }
  closePause() { this.$('#pause').classList.add('hidden'); if (this.mapRAF) cancelAnimationFrame(this.mapRAF); this.mapRAF = null; }
  get pauseOpen() { return !this.$('#pause').classList.contains('hidden'); }

  renderTab() {
    const g = this.game, $ = this.$;
    for (const b of $('#pause-tabs').children) b.classList.toggle('on', b.dataset.tab === this.tab);
    const pl = g.player;
    $('#pause-stats').innerHTML = `${g.env.hourString()} · ${g.env.weather.toUpperCase()}<br><span style="color:var(--money)">${formatMoney(pl.money)}</span> · ${g.missions.completed.size} missions done`;
    const body = $('#pause-body');
    body.innerHTML = '';
    if (this.mapRAF) { cancelAnimationFrame(this.mapRAF); this.mapRAF = null; }
    if (this.tab === 'map') this.mapPanel(body);
    if (this.tab === 'missions') this.missionsPanel(body);
    if (this.tab === 'character') this.characterPanel(body);
    if (this.tab === 'settings') { const p = document.createElement('div'); p.className = 'panel'; p.style.maxWidth = '760px'; body.appendChild(p); this.settingsPanel(p); }
    if (this.tab === 'online') { const p = document.createElement('div'); p.className = 'panel'; p.style.maxWidth = '640px'; body.appendChild(p); this.onlinePanel(p); }
    if (this.tab === 'controls') { const p = document.createElement('div'); p.className = 'panel'; p.style.maxWidth = '760px'; body.appendChild(p); this.controlsPanel(p); }
  }

  mapPanel(body) {
    const g = this.game;
    body.innerHTML = `<div id="bigmap-wrap"><canvas id="bigmap"></canvas><div id="bigmap-legend" class="panel">
      <b>LEGEND</b><br><div class="lg"><span class="dot" style="background:#ffc83a"></span>Main mission</div>
      <div class="lg"><span class="dot" style="background:#5fb8ff"></span>Side mission</div>
      <div class="lg"><span class="dot" style="background:#ff4757"></span>Hospital</div><div class="lg"><span class="dot" style="background:#3c8dff"></span>Police</div>
      <div class="lg"><span class="dot" style="background:#ff7f50"></span>Arms Depot</div><div class="lg"><span class="dot" style="background:#2ed573"></span>Repair shop</div>
      <div class="lg"><span class="dot" style="background:#ffffff"></span>Safehouse</div><div class="lg"><span class="dot" style="background:#b25dff"></span>Hidden package (${g.missions.packages.size} found)</div>
      <div class="lg"><span class="dot" style="background:#dfe6e9"></span>Flyable aircraft</div>
      <div class="lg"><span class="dot" style="background:#4cc9f0"></span>Boat dock (river)</div>
      <div class="lg"><span class="dot" style="background:#c0392b"></span>Fort Caldera (restricted)</div>
      <div class="lg"><span class="dot" style="background:#c56cf0"></span>Your waypoint</div>
      <p style="opacity:.7;margin-top:10px">Drag to pan, scroll to zoom.<br>Click to set a waypoint. Right-click to clear it.</p></div></div>`;
    const c = body.querySelector('#bigmap');
    const fit = () => { c.width = c.clientWidth; c.height = Math.max(420, c.clientHeight); };
    fit();
    let drag = null, moved = false;
    c.onmousedown = (e) => { drag = { x: e.clientX, y: e.clientY }; moved = false; };
    c.onmousemove = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      this.view.cx -= dx / this.view.zoom; this.view.cz -= dy / this.view.zoom;
      drag = { x: e.clientX, y: e.clientY };
    };
    c.onmouseup = (e) => {
      if (!moved && e.button === 0) {
        const r = c.getBoundingClientRect();
        const x = this.view.cx + (e.clientX - r.left - c.width / 2) / this.view.zoom;
        const z = this.view.cz + (e.clientY - r.top - c.height / 2) / this.view.zoom;
        g.hud.waypoint = { x, z, color: '#c56cf0', route: true };
        g.audio.ui('confirm');
      }
      drag = null;
    };
    c.oncontextmenu = (e) => { e.preventDefault(); g.hud.waypoint = null; };
    c.onwheel = (e) => { e.preventDefault(); this.view.zoom = clamp(this.view.zoom * (e.deltaY > 0 ? 0.85 : 1.18), 0.15, 3); };
    const ctx = c.getContext('2d');
    const loop = () => {
      if (c.clientWidth && c.width !== c.clientWidth) fit();
      const blips = g.missions.blips();
      g.hud.mapDrawer.drawFull(ctx, c.width, c.height, this.view, blips);
      this.mapRAF = requestAnimationFrame(loop);
    };
    loop();
  }

  missionsPanel(body) {
    const g = this.game, ms = g.missions;
    const list = document.createElement('div');
    list.className = 'panel mlist';
    list.style.maxWidth = '820px';
    list.innerHTML = '<h3 class="sec">STORY</h3>';
    const row = (d) => {
      const done = ms.completed.has(d.id), avail = ms.available(d);
      const st = done && !d.repeatable ? '<span class="st done">COMPLETE</span>' : avail ? '<span class="st avail">AVAILABLE</span>' : '<span class="st lock">LOCKED</span>';
      const div = document.createElement('div');
      div.className = 'mi';
      div.innerHTML = `<div><b>${d.title}</b> <span class="giver">· ${d.giverName || ''}${d.repeatable ? ' · repeatable' : ''}</span></div>${st}`;
      if (avail) {
        div.style.cursor = 'pointer';
        div.title = 'Set waypoint';
        div.onclick = () => { g.hud.waypoint = { x: d._pos.x, z: d._pos.z, color: '#c56cf0', route: true }; g.audio.ui('confirm'); g.hud.notify(`Waypoint set: ${d.title}`, 'info', 2); };
      }
      return div;
    };
    for (const d of ms.defs.filter((x) => x.type === 'main')) list.appendChild(row(d));
    const h = document.createElement('h3'); h.className = 'sec'; h.style.marginTop = '18px'; h.textContent = 'SIDE JOBS'; list.appendChild(h);
    for (const d of ms.defs.filter((x) => x.type !== 'main')) list.appendChild(row(d));
    const ex = document.createElement('div');
    ex.className = 'mi';
    ex.innerHTML = `<div><b>Hidden packages</b> <span class="giver">· exploration</span></div><span class="st avail">${ms.packages.size} FOUND</span>`;
    list.appendChild(ex);
    const tip = document.createElement('p');
    tip.style.opacity = 0.7;
    tip.textContent = 'Click an available mission to set a waypoint. Random events (thieves, stranded drivers) happen around the city.';
    list.appendChild(tip);
    body.appendChild(list);
  }

  characterPanel(body) {
    const g = this.game, p = g.player, s = p.stats, k = p.skills;
    const t = Math.floor(s.time);
    const bar = (label, v) => `<div>${label}</div><div class="statbar"><i style="width:${Math.round(v * 100)}%"></i></div>`;
    body.innerHTML = `<div class="grid2" style="max-width:1000px"><div class="panel char-card"><canvas width="180" height="240" id="portrait"></canvas><div>
      <h3 class="sec">MARCO REYES</h3><p style="opacity:.8;line-height:1.5;max-width:360px">Former getaway driver, back in ${CITY_NAME} after six years away.
      Owes Dez a favour, owes Lena his future, owes Detective Hale nothing at all.</p>
      ${bar('Driving', k.driving)}${bar('Shooting', k.shooting)}${bar('Stamina', k.stamina)}${bar('Flying', k.flying)}</div></div>
      <div class="panel"><h3 class="sec">STATISTICS</h3><table class="ctrl-table">
      <tr><td>Time played</td><td>${Math.floor(t / 3600)}h ${Math.floor((t % 3600) / 60)}m</td></tr>
      <tr><td>Missions complete</td><td>${g.missions.completed.size} / ${g.missions.defs.length}</td></tr>
      <tr><td>Money</td><td>${formatMoney(p.money)}</td></tr>
      <tr><td>Distance driven</td><td>${(s.driven / 1609).toFixed(1)} mi</td></tr>
      <tr><td>Distance on foot</td><td>${(s.walked / 1609).toFixed(1)} mi</td></tr>
      <tr><td>Distance flown</td><td>${(s.flown / 1609).toFixed(1)} mi</td></tr>
      <tr><td>Shots fired / hit</td><td>${s.shots} / ${s.hits}</td></tr>
      <tr><td>Takedowns</td><td>${s.kills} (${s.copKills} police)</td></tr>
      <tr><td>Highest wanted level</td><td>${'★'.repeat(s.maxWanted) || '—'}</td></tr>
      <tr><td>Police escapes</td><td>${s.escapes}</td></tr>
      <tr><td>Hidden packages</td><td>${g.missions.packages.size}</td></tr></table></div></div>`;
    const c = body.querySelector('#portrait').getContext('2d');
    const gr = c.createLinearGradient(0, 0, 0, 240); gr.addColorStop(0, '#f3a26b'); gr.addColorStop(1, '#3b2a4a');
    c.fillStyle = gr; c.fillRect(0, 0, 180, 240);
    c.fillStyle = '#9a6a50'; c.beginPath(); c.ellipse(90, 82, 30, 36, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#1a1410'; c.beginPath(); c.ellipse(90, 60, 32, 20, 0, Math.PI, Math.PI * 2); c.fill();
    c.fillStyle = '#2b3a4f'; c.beginPath(); c.moveTo(30, 240); c.quadraticCurveTo(40, 130, 90, 125); c.quadraticCurveTo(140, 130, 150, 240); c.fill();
    c.fillStyle = '#e8e8e8'; c.beginPath(); c.moveTo(78, 126); c.lineTo(90, 150); c.lineTo(102, 126); c.fill();
  }

  settingsPanel(el) {
    const g = this.game, s = g.settings;
    el.innerHTML = '';
    const sec = (t) => { const h = document.createElement('h3'); h.className = 'sec'; h.textContent = t; el.appendChild(h); };
    const row = (label, ctrl) => { const d = document.createElement('div'); d.className = 'setrow'; const l = document.createElement('span'); l.textContent = label; d.append(l, ctrl); el.appendChild(d); };
    const select = (key, opts, fn) => {
      const sel = document.createElement('select');
      for (const [v, l] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = l; sel.appendChild(o); }
      sel.value = String(s.get(key));
      sel.onchange = () => { (fn || ((v) => s.set(key, v)))(sel.value); g.audio.ui('tick'); this.settingsPanel(el); };
      return sel;
    };
    const range = (key, min, max, step, fmt = (v) => v) => {
      const w = document.createElement('span');
      const inp = document.createElement('input');
      inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = s.get(key);
      const val = document.createElement('span'); val.className = 'val'; val.textContent = fmt(s.get(key));
      inp.oninput = () => { val.textContent = fmt(Number(inp.value)); };
      inp.onchange = () => { s.set(key, Number(inp.value)); };
      w.append(inp, val);
      return w;
    };
    const toggle = (key) => {
      const sel = document.createElement('select');
      for (const [v, l] of [['true', 'On'], ['false', 'Off']]) { const o = document.createElement('option'); o.value = v; o.textContent = l; sel.appendChild(o); }
      sel.value = String(!!s.get(key));
      sel.onchange = () => s.set(key, sel.value === 'true');
      return sel;
    };
    sec('GRAPHICS');
    row('Quality preset', select('quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra'], ['custom', 'Custom']], (v) => { if (QUALITY_PRESETS[v]) s.applyPreset(v); }));
    row('View distance', range('viewDistance', 400, 1600, 50, (v) => v + ' m'));
    row('Shadow quality', select('shadows', [['off', 'Off'], ['low', 'Low'], ['high', 'High'], ['ultra', 'Ultra']]));
    row('Anti-aliasing', select('antialias', [['off', 'Off'], ['fxaa', 'FXAA'], ['msaa', 'MSAA 4x']]));
    row('Bloom', toggle('bloom'));
    row('Car paint flakes', toggle('flakes'));
    row('Rooms behind windows', toggle('interiors'));
    row('Sunlit leaves', toggle('leafGlow'));
    row('Heat haze', toggle('heatHaze'));
    row('God rays', toggle('godRays'));
    row('Resolution scale', range('pixelRatio', 0.5, 2, 0.25, (v) => Math.round(v * 100) + '%'));
    row('Field of view', range('fov', 55, 95, 1, (v) => v + '°'));
    row('Show FPS counter', toggle('showFps'));
    sec('WORLD');
    row('Traffic density', range('trafficDensity', 0.2, 1.6, 0.1, (v) => Math.round(v * 100) + '%'));
    row('Pedestrian density', range('pedDensity', 0.2, 1.6, 0.1, (v) => Math.round(v * 100) + '%'));
    row('Weather', select('weather', [['dynamic', 'Dynamic'], ['clear', 'Clear'], ['cloudy', 'Cloudy'], ['rain', 'Rain'], ['storm', 'Storm'], ['fog', 'Fog']]));
    row('Time speed', range('timeScale', 0, 10, 0.5, (v) => (v === 0 ? 'frozen' : v + 'x')));
    row('Speed units', select('units', [['mph', 'MPH'], ['kmh', 'KM/H']]));
    sec('CONTROLS & CAMERA');
    row('Mouse sensitivity', range('sensitivity', 0.2, 3, 0.1, (v) => v.toFixed(1)));
    row('Invert Y axis', toggle('invertY'));
    row('Camera shake', toggle('cameraShake'));
    sec('AUDIO');
    row('Master volume', range('master', 0, 1, 0.05, (v) => Math.round(v * 100)));
    row('Effects', range('sfx', 0, 1, 0.05, (v) => Math.round(v * 100)));
    row('Radio & music', range('music', 0, 1, 0.05, (v) => Math.round(v * 100)));
    row('Ambience', range('ambient', 0, 1, 0.05, (v) => Math.round(v * 100)));
    const reset = document.createElement('button');
    reset.className = 'btn small';
    reset.style.marginTop = '12px';
    reset.textContent = 'Reset to defaults';
    reset.onclick = () => { s.reset(); this.settingsPanel(el); };
    el.appendChild(reset);
  }

  controlsPanel(el) {
    el.innerHTML = '<h3 class="sec">CONTROLS</h3>' + '<table class="ctrl-table">' + CONTROLS.map(([a, b]) => (b ? `<tr><td>${a}</td><td><b>${b}</b></td></tr>` : `<tr><td colspan="2" style="color:var(--accent);padding-top:12px;font-family:var(--hud-font);font-size:20px">${a.toUpperCase()}</td></tr>`)).join('') + '</table>';
  }

  onlinePanel(el, fromTitle = false) {
    const g = this.game, s = g.settings, net = g.net;
    const defUrl = net.defaultUrl();
    el.innerHTML = `<h3 class="sec">ONLINE SESSIONS</h3>
      <div class="setrow"><span>Your name</span><input type="text" id="mp-name" maxlength="16" value="${s.get('playerName') || 'Player' + Math.floor(Math.random() * 900 + 100)}"></div>
      <div class="setrow"><span>Session name</span><input type="text" id="mp-room" maxlength="16" value="public"></div>
      <div class="setrow"><span>Server</span><input type="text" id="mp-url" value="${s.get('serverUrl') || defUrl}"></div>
      <div class="setrow"><span>Status</span><span id="mp-status">${net.connected ? `Connected to <b>${net.room}</b> as #${net.id}` : net.error ? '<span style="color:#ff6b5e">' + net.error + '</span>' : 'Offline'}</span></div>
      <div style="margin-top:10px;display:flex;gap:8px"><button class="btn small" id="mp-go">${net.connected ? 'Disconnect' : fromTitle ? 'Join & play' : 'Connect'}</button><button class="btn small" id="mp-list">List sessions</button></div>
      <div id="mp-rooms" style="margin-top:10px;font-size:14px;opacity:.85"></div>
      <p style="opacity:.65;font-size:13px;margin-top:12px">Run <b>npm start</b> on any machine and share its address. Everyone who joins the same session sees each other's characters and vehicles, shares time of day and weather, and can chat (T) or shoot it out.</p>`;
    const $ = (q) => el.querySelector(q);
    $('#mp-go').onclick = () => {
      g.audio.unlock();
      if (net.connected) { net.disconnect(); this.onlinePanel(el, fromTitle); return; }
      const name = $('#mp-name').value.trim() || 'Player';
      s.set('playerName', name);
      s.set('serverUrl', $('#mp-url').value.trim());
      net.connect($('#mp-url').value.trim(), name, $('#mp-room').value.trim() || 'public', () => {
        if (fromTitle) g.startGame('free');
        else this.onlinePanel(el, fromTitle);
      }, (err) => { $('#mp-status').innerHTML = `<span style="color:#ff6b5e">${err}</span>`; });
      $('#mp-status').textContent = 'Connecting…';
    };
    $('#mp-list').onclick = async () => {
      const rooms = await net.listRooms($('#mp-url').value.trim());
      $('#mp-rooms').innerHTML = rooms === null ? 'Could not reach the server.' : rooms.length ? rooms.map((r) => `• <b>${r.name}</b> — ${r.count}/${r.max} players`).join('<br>') : 'No active sessions. Be the first!';
    };
  }

  // ----------------------------------------------------------- shop
  openShop() {
    const g = this.game;
    this.shopOpen = true;
    g.input.exitLock();
    this.$('#shop').classList.remove('hidden');
    this.renderShop();
  }
  renderShop() {
    const g = this.game, p = g.player;
    const items = this.$('#shop-items');
    items.innerHTML = '';
    const add = (name, desc, price, can, fn) => {
      const d = document.createElement('div');
      d.className = 'item';
      d.innerHTML = `<div><div class="nm">${name}</div><div class="ds">${desc}</div></div>`;
      const b = document.createElement('button');
      b.className = 'btn small';
      b.textContent = price ? formatMoney(price) : '—';
      b.disabled = !can || p.money < price;
      b.onclick = () => { p.money -= price; g.hud.moneyDelta(-price); fn(); g.audio.cash(); this.renderShop(); };
      d.appendChild(b);
      items.appendChild(d);
    };
    for (const w of WEAPONS) {
      if (w.melee) continue;
      const st = p.weapons[w.id];
      if (!st.owned) add(w.name, `Buy weapon (+${w.ammoPack} rounds)`, w.price, true, () => p.give(w.id, w.ammoPack));
      else add(`${w.name} ammo`, `+${w.ammoPack} · you have ${st.clip + st.ammo}`, w.ammoPrice, true, () => p.give(w.id, w.ammoPack));
    }
    add('Body armor', 'Full vest (absorbs 70% of damage)', 750, p.armor < 100, () => { p.armor = 100; });
    this.$('#shop-money').innerHTML = `Cash: <b style="color:var(--money)">${formatMoney(p.money)}</b>`;
  }
  closeShop() {
    this.shopOpen = false;
    this.$('#shop').classList.add('hidden');
    this.game.input.requestLock();
  }
}
