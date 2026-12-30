// Map rendering: a pre-rendered top-down city map used by the rotating
// radar-style minimap and the full-screen pause map (with GPS routes,
// blips, police, search areas and waypoints).

import {
  N_LINES, lineX, lineZ, roadWidthX, roadWidthZ, segExistsX, segExistsZ, WORLD_HALF, shoreX,
  CITY_MIN, CITY_MAX, terrainHeight, PIER, AIRPORT, CANYON_ROAD, cellType, N_CELLS, lotRect, ISLAND, BRIDGE, RIVER,
} from '../world/Layout.js';

const MAP_SIZE = 2048;
const SCALE = MAP_SIZE / (WORLD_HALF * 2); // px per metre
export const toMap = (x, z) => [(x + WORLD_HALF) * SCALE, (z + WORLD_HALF) * SCALE];

const POI_STYLE = {
  hospital: ['#ff4757', 'H'], police: ['#3c8dff', 'P'], gas: ['#ffa502', 'G'], arms: ['#ff7f50', 'A'], respray: ['#2ed573', 'R'],
  safehouse: ['#ffffff', 'S'], airport: ['#a4b0be', 'X'], shop: ['#eccc68', '$'], taxi: ['#f7c600', 'T'], pier: ['#70a1ff', 'W'],
  view: ['#c8d6e5', 'V'], aircraft: ['#dfe6e9', '✈'], military: ['#c0392b', '★'], boat: ['#4cc9f0', '⚓'], door: ['#ffd23f', ''], river: null, garage: ['#57606f', 'P'], lena: ['#d6a2e8', ''], bank: ['#f6e58d', '$'], park: null,
};

export function renderMapCanvas(city) {
  const c = document.createElement('canvas');
  c.width = c.height = MAP_SIZE;
  const ctx = c.getContext('2d');
  // terrain
  const img = ctx.createImageData(MAP_SIZE, MAP_SIZE);
  const step = 4;
  for (let py = 0; py < MAP_SIZE; py += step) {
    for (let px = 0; px < MAP_SIZE; px += step) {
      const x = px / SCALE - WORLD_HALF, z = py / SCALE - WORLD_HALF;
      let r, g, b;
      if (x > CITY_MIN && x < CITY_MAX && z > CITY_MIN && z < CITY_MAX) { r = 52; g = 57; b = 62; }
      else {
        const h = terrainHeight(x, z);
        if (x < CITY_MIN && x < shoreX(z)) { const d = Math.min(1, (shoreX(z) - x) / 300); r = 46 - d * 20; g = 98 - d * 40; b = 130 - d * 30; }
        else if (x < CITY_MIN && h < 3) { r = 200; g = 184; b = 140; }
        else { const t = Math.min(1, h / 260); r = 74 + t * 60; g = 92 + t * 35; b = 60 + t * 40; }
      }
      for (let yy = 0; yy < step; yy++) for (let xx = 0; xx < step; xx++) {
        const i = ((py + yy) * MAP_SIZE + px + xx) * 4;
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  // lots
  for (let ci = 0; ci < N_CELLS; ci++) {
    for (let cj = 0; cj < N_CELLS; cj++) {
      const r = lotRect(ci, cj);
      const t = cellType(ci, cj);
      ctx.fillStyle = t === 'park' ? '#3f6b3a' : t === 'airport' ? '#5a5e55' : t === 'hills' || t === 'suburbs' || t === 'residential' ? '#4a5048' : '#42464c';
      const [x0, z0] = toMap(r.x0, r.z0), [x1, z1] = toMap(r.x1, r.z1);
      ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
    }
  }
  // river
  {
    const [rx0, rz0] = toMap(RIVER.x0, RIVER.z - RIVER.hw), [rx1, rz1] = toMap(RIVER.x1, RIVER.z + RIVER.hw);
    ctx.fillStyle = '#2d6f93';
    ctx.fillRect(rx0, rz0, rx1 - rx0, rz1 - rz0);
    ctx.fillStyle = '#9aa0a8';
    for (let i = 0; i < N_LINES - 1; i++) {
      const [bx0] = toMap(lineX(i) - roadWidthX(i) / 2, 0), [bx1] = toMap(lineX(i) + roadWidthX(i) / 2, 0);
      ctx.fillRect(bx0, rz0, bx1 - bx0, rz1 - rz0);
    }
  }
  // buildings
  for (const f of city.footprints) {
    const [x0, z0] = toMap(f[0], f[1]), [x1, z1] = toMap(f[2], f[3]);
    const h = f[5] || 10;
    const l = Math.min(1, h / 150);
    ctx.fillStyle = f[4] === 'house' ? '#6b6e68' : `rgb(${92 + l * 70},${96 + l * 70},${104 + l * 70})`;
    ctx.fillRect(x0, z0, Math.max(1, x1 - x0), Math.max(1, z1 - z0));
  }
  // roads
  ctx.fillStyle = '#9aa0a8';
  for (let i = 0; i < N_LINES; i++) {
    for (let j = 0; j < N_LINES - 1; j++) {
      if (!segExistsX(i, j)) continue;
      const w = roadWidthX(i);
      const [x0, z0] = toMap(lineX(i) - w / 2, lineZ(j) - roadWidthZ(j) / 2), [x1, z1] = toMap(lineX(i) + w / 2, lineZ(j + 1) + roadWidthZ(j + 1) / 2);
      ctx.fillStyle = w >= 30 ? '#d9b65e' : '#9aa0a8';
      ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
    }
  }
  for (let j = 0; j < N_LINES; j++) {
    for (let i = 0; i < N_LINES - 1; i++) {
      if (!segExistsZ(j, i)) continue;
      const w = roadWidthZ(j);
      const [x0, z0] = toMap(lineX(i) - roadWidthX(i) / 2, lineZ(j) - w / 2), [x1, z1] = toMap(lineX(i + 1) + roadWidthX(i + 1) / 2, lineZ(j) + w / 2);
      ctx.fillStyle = w >= 30 ? '#d9b65e' : '#9aa0a8';
      ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
    }
  }
  // airport runway
  ctx.fillStyle = '#2f3237';
  { const [x0, z0] = toMap(AIRPORT.runwayX0, AIRPORT.runwayZ - 22), [x1, z1] = toMap(AIRPORT.runwayX1, AIRPORT.runwayZ + 22); ctx.fillRect(x0, z0, x1 - x0, z1 - z0); }
  // Fort Caldera runway + bridge
  ctx.fillStyle = '#2f3237';
  { const [x0, z0] = toMap(ISLAND.x + 25, ISLAND.z - 215), [x1, z1] = toMap(ISLAND.x + 65, ISLAND.z + 175); ctx.fillRect(x0, z0, x1 - x0, z1 - z0); }
  ctx.fillStyle = '#9aa0a8';
  { const [x0, z0] = toMap(BRIDGE.x0, BRIDGE.z - 6), [x1, z1] = toMap(BRIDGE.x1, BRIDGE.z + 6); ctx.fillRect(x0, z0, x1 - x0, z1 - z0); }
  // pier
  ctx.fillStyle = '#8a6a4a';
  { const [x0, z0] = toMap(PIER.x0, PIER.z0), [x1, z1] = toMap(PIER.x1, PIER.z1); ctx.fillRect(x0, z0, x1 - x0, z1 - z0); }
  // canyon road
  ctx.strokeStyle = '#9aa0a8';
  ctx.lineWidth = 18 * SCALE;
  ctx.beginPath();
  CANYON_ROAD.forEach(([x, z], k) => { const [px, py] = toMap(x, z); k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
  ctx.stroke();
  return c;
}

export class MapDrawer {
  constructor(game) {
    this.game = game;
    this.map = renderMapCanvas(game.city);
    this.route = [];
    this.routeT = 0;
    this.routeTarget = null;
  }

  updateRoute(dt, target) {
    const g = this.game;
    this.routeT -= dt;
    if (!target) { this.route = []; return; }
    const p = g.player.vehicle ? g.player.vehicle.pos : g.player.position;
    if (this.routeT > 0 && this.routeTarget && this.routeTarget.x === target.x && this.routeTarget.z === target.z) return;
    this.routeT = 1;
    this.routeTarget = { x: target.x, z: target.z };
    const roads = g.roads;
    const nodes = roads.path(roads.nearestNode(p.x, p.z), roads.nearestNode(target.x, target.z));
    this.route = [{ x: p.x, z: p.z }, ...nodes.map((n) => ({ x: n.x, z: n.z })), { x: target.x, z: target.z }];
  }

  // Draws the rotating minimap into ctx (w x h). zoom = px per metre
  drawMini(ctx, w, h, zoom, blips) {
    const g = this.game;
    const p = g.player.vehicle ? g.player.vehicle.pos : g.player.position;
    const yaw = g.cameraCtl.yaw;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(0, 0, w, h, 6) : ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.fillStyle = '#1f4a63';
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h * 0.62;
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI + yaw);
    const k = zoom / SCALE;
    ctx.scale(k, k);
    const [mx, my] = toMap(p.x, p.z);
    ctx.translate(-mx, -my);
    ctx.drawImage(this.map, 0, 0);
    // search area
    const pol = g.police;
    if (pol.level > 0 && !pol.seen) {
      const [sx, sy] = toMap(pol.lastKnown.x, pol.lastKnown.z);
      ctx.fillStyle = 'rgba(80,140,255,0.18)';
      ctx.strokeStyle = 'rgba(120,170,255,0.6)';
      ctx.lineWidth = 2 / k;
      ctx.beginPath(); ctx.arc(sx, sy, pol.searchR * SCALE, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    // route
    if (this.route.length > 1) {
      ctx.strokeStyle = '#b44dff';
      ctx.lineWidth = 7 / k;
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      this.route.forEach((q, i) => { const [x, y] = toMap(q.x, q.z); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke();
    }
    ctx.restore();
    // blips (screen space, clamped to edge)
    const toScreen = (x, z) => {
      const dx = (x - p.x) * zoom, dz = (z - p.z) * zoom;
      const a = Math.PI + yaw;
      const rx = dx * Math.cos(a) - dz * Math.sin(a), ry = dx * Math.sin(a) + dz * Math.cos(a);
      return [cx + rx, cy + ry];
    };
    const clampEdge = (sx, sy) => {
      const m = 8;
      const inside = sx > m && sx < w - m && sy > m && sy < h - m;
      return [Math.min(w - m, Math.max(m, sx)), Math.min(h - m, Math.max(m, sy)), inside];
    };
    // POIs
    for (const poi of g.city.pois) {
      const st = POI_STYLE[poi.type];
      if (!st || !st[1]) continue;
      const [sx, sy] = toScreen(poi.x, poi.z);
      if (sx < -10 || sx > w + 10 || sy < -10 || sy > h + 10) continue;
      drawIcon(ctx, sx, sy, st[0], st[1], 7);
    }
    // police
    const t = performance.now();
    for (const v of g.vehicles.list) {
      if (!v.police || v.destroyed) continue;
      const [sx, sy, inside] = clampEdge(...toScreen(v.pos.x, v.pos.z));
      ctx.fillStyle = Math.floor(t / 250) % 2 ? '#ff3b3b' : '#3b6bff';
      ctx.beginPath(); ctx.arc(sx, sy, inside ? 4 : 3, 0, Math.PI * 2); ctx.fill();
    }
    for (const ped of g.peds.list) {
      if ((ped.role === 'cop' || ped.role === 'swat') && ped.state === 'combat') {
        const [sx, sy] = toScreen(ped.x, ped.z);
        if (sx > 0 && sx < w && sy > 0 && sy < h) { ctx.fillStyle = '#ff5050'; ctx.fillRect(sx - 2, sy - 2, 4, 4); }
      }
    }
    // remote players
    if (g.net && g.net.connected) {
      for (const rp of g.net.remotes.values()) {
        const [sx, sy] = clampEdge(...toScreen(rp.pos.x, rp.pos.z));
        ctx.fillStyle = rp.color; ctx.strokeStyle = '#000';
        ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    // mission blips
    for (const b of blips) {
      const [sx0, sy0] = toScreen(b.x, b.z);
      const [sx, sy, inside] = clampEdge(sx0, sy0);
      if (b.letter) drawIcon(ctx, sx, sy, b.color, b.letter, 8);
      else {
        ctx.fillStyle = b.color; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(sx, sy, inside ? (b.size || 6) * 0.8 : 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      const dy = (g.player.position.y - (b.y ?? g.player.position.y));
      void dy;
    }
    if (g.hud.waypoint) {
      const [sx, sy] = clampEdge(...toScreen(g.hud.waypoint.x, g.hud.waypoint.z));
      drawIcon(ctx, sx, sy, '#c56cf0', 'W', 7);
    }
    // player arrow
    const ph = g.player.vehicle ? g.player.vehicle.heading : g.player.heading;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-(ph - yaw));
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6.5, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6.5, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    // north
    const [nx, ny] = clampEdge(...toScreen(p.x, p.z - 10000));
    drawIcon(ctx, nx, ny, '#ffffff', 'N', 7, '#000');
    // altimeter for aircraft
    if (g.player.vehicle && g.player.vehicle.isAir) {
      const alt = g.player.vehicle.pos.y;
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(w - 12, 6, 6, h - 12);
      ctx.fillStyle = '#ffd23f'; const hh = Math.min(1, alt / 400) * (h - 12); ctx.fillRect(w - 12, h - 6 - hh, 6, hh);
    }
  }

  drawFull(ctx, w, h, view, blips) {
    // view: {cx, cz, zoom}
    const g = this.game;
    ctx.fillStyle = '#163647';
    ctx.fillRect(0, 0, w, h);
    const k = view.zoom / SCALE;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(k, k);
    const [mx, my] = toMap(view.cx, view.cz);
    ctx.translate(-mx, -my);
    ctx.drawImage(this.map, 0, 0);
    if (this.route.length > 1) {
      ctx.strokeStyle = '#b44dff'; ctx.lineWidth = 6 / k; ctx.lineJoin = 'round';
      ctx.beginPath();
      this.route.forEach((q, i) => { const [x, y] = toMap(q.x, q.z); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke();
    }
    ctx.restore();
    const toS = (x, z) => [w / 2 + (x - view.cx) * view.zoom, h / 2 + (z - view.cz) * view.zoom];
    ctx.font = '12px Segoe UI, Arial';
    for (const poi of g.city.pois) {
      const st = POI_STYLE[poi.type];
      if (!st || !st[1]) continue;
      const [sx, sy] = toS(poi.x, poi.z);
      drawIcon(ctx, sx, sy, st[0], st[1], 8);
      if (view.zoom > 0.5) { ctx.fillStyle = '#fff'; ctx.fillText(poi.label, sx + 11, sy + 4); }
    }
    for (const b of blips) {
      const [sx, sy] = toS(b.x, b.z);
      if (b.letter) drawIcon(ctx, sx, sy, b.color, b.letter, 10);
      else { ctx.fillStyle = b.color; ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.arc(sx, sy, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      if (b.label) { ctx.fillStyle = '#fff'; ctx.fillText(b.label, sx + 13, sy + 4); }
    }
    if (g.hud.waypoint) { const [sx, sy] = toS(g.hud.waypoint.x, g.hud.waypoint.z); drawIcon(ctx, sx, sy, '#c56cf0', 'W', 9); }
    if (g.net && g.net.connected) for (const rp of g.net.remotes.values()) {
      const [sx, sy] = toS(rp.pos.x, rp.pos.z);
      ctx.fillStyle = rp.color; ctx.beginPath(); ctx.arc(sx, sy, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(rp.name, sx + 9, sy + 4);
    }
    const p = g.player.vehicle ? g.player.vehicle.pos : g.player.position;
    const [px, py] = toS(p.x, p.z);
    const ph = g.player.vehicle ? g.player.vehicle.heading : g.player.heading;
    ctx.save(); ctx.translate(px, py); ctx.rotate(-ph + Math.PI);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 9); ctx.lineTo(0, 4); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}

export function drawIcon(ctx, x, y, color, letter, r = 7, fg = '#111') {
  ctx.fillStyle = color;
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (letter) {
    ctx.fillStyle = fg;
    ctx.font = `bold ${Math.round(r * 1.3)}px Arial`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(letter, x, y + 0.5);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }
}
