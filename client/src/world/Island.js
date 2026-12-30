// Fort Caldera: a restricted military base on an island in the bay.
// Runway, apron, hangars, control tower, barracks, fuel farm, rotating radar,
// watchtowers, perimeter barriers, helipads and a guarded bridge to Coral Bay.
// MilitaryBase handles the restricted zone (instant wanted level) and guards.

import * as THREE from 'three';
import { ISLAND, BRIDGE, islandFactor, inBaseZone, terrainHeight } from './Layout.js';
import { MeshBatch } from './MeshBatch.js';
import { PropSet } from './Props.js';
import { RNG, clamp, rand } from '../engine/MathUtils.js';

const C = (h) => new THREE.Color(h);
const OLIVE = 0x6b7046, SAND = 0xc9bf9a, CONC = 0xb9b6ad;

export const BASE = {
  runwayX: ISLAND.x + 45, runwayZ0: ISLAND.z - 215, runwayZ1: ISLAND.z + 175, runwayW: 40,
  apronX0: ISLAND.x - 25, apronX1: ISLAND.x + 22, apronZ0: ISLAND.z - 200, apronZ1: ISLAND.z + 90,
};

export function buildIsland(city) {
  const { physics } = city;
  const b = new MeshBatch();
  const props = new PropSet();
  const rng = new RNG(777);
  const root = new THREE.Group();
  root.name = 'fort-caldera';
  const Y = ISLAND.h;
  const box = (key, x0, y0, z0, x1, y1, z1, col, o = {}) => {
    b.box(key, x0, y0, z0, x1, y1, z1, { color: C(col), ...o });
    if (o.collide !== false) physics.addBox(x0, y0 - 1, z0, x1, y1, z1, o.tag || 'building');
  };

  // ---------------- runway, taxiway, apron, roads
  const rx0 = BASE.runwayX - BASE.runwayW / 2, rx1 = BASE.runwayX + BASE.runwayW / 2;
  b.flat('asphalt', rx0, BASE.runwayZ0, rx1, BASE.runwayZ1, Y + 0.03, 8, C(0x8a8a8a));
  for (let z = BASE.runwayZ0 + 30; z < BASE.runwayZ1 - 30; z += 28) b.flat('marking', BASE.runwayX - 0.5, z, BASE.runwayX + 0.5, z + 14, Y + 0.04, 4);
  for (const ze of [BASE.runwayZ0 + 6, BASE.runwayZ1 - 26]) for (let k = -16; k <= 16; k += 3) b.flat('marking', BASE.runwayX + k - 0.6, ze, BASE.runwayX + k + 0.6, ze + 20, Y + 0.04, 4);
  b.flat('marking', rx0 + 0.6, BASE.runwayZ0, rx0 + 1.2, BASE.runwayZ1, Y + 0.04, 4);
  b.flat('marking', rx1 - 1.2, BASE.runwayZ0, rx1 - 0.6, BASE.runwayZ1, Y + 0.04, 4);
  b.flat('concrete', BASE.apronX0, BASE.apronZ0, BASE.apronX1, BASE.apronZ1, Y + 0.025, 6, C(CONC));
  for (const z of [BASE.apronZ0 + 20, ISLAND.z - 40, BASE.apronZ1 - 20]) b.flat('asphalt', BASE.apronX1, z - 8, rx0, z + 8, Y + 0.028, 8, C(0x909090));
  for (let z = BASE.apronZ0 + 10; z < BASE.apronZ1; z += 2) if (Math.round(z) % 46 < 2) b.flat('markingYellow', BASE.apronX0, z, BASE.apronX1, z + 0.3, Y + 0.035, 4);
  // road from the bridge gate to the apron
  b.flat('asphalt', ISLAND.x + 60, BRIDGE.z - 6, BRIDGE.x0 + 4, BRIDGE.z + 6, Y + 0.03, 8, C(0x8d8d8d));

  // ---------------- hangars (west of the apron, facing east)
  const hangarZ = [ISLAND.z - 190, ISLAND.z - 140, ISLAND.z - 90];
  for (const hz of hangarZ) {
    const x0 = ISLAND.x - 85, x1 = ISLAND.x - 40, z0 = hz, z1 = hz + 40;
    box('facade_industrial', x0, Y, z0, x0 + 1, Y + 14, z1, OLIVE, { su: 8, sv: 10, top: false });
    box('facade_industrial', x0, Y, z0, x1, Y + 14, z0 + 1, OLIVE, { su: 8, sv: 10, top: false });
    box('facade_industrial', x0, Y, z1 - 1, x1, Y + 14, z1, OLIVE, { su: 8, sv: 10, top: false });
    b.gable('roofTile', x0, Y + 14, z0, x1, z1, 5, true, C(0x5d6340), 0.3);
    b.flat('concrete', x0 + 1, z0 + 1, x1, z1 - 1, Y + 0.03, 6, C(0x9a978f));
    city.footprints.push([x0, z0, x1, z1, 'special', 19]);
  }
  // ---------------- control tower
  const tx = ISLAND.x - 30, tz = ISLAND.z + 115;
  b.geometry('concrete', new THREE.CylinderGeometry(2.8, 3.6, 30, 14).translate(0, 15, 0), new THREE.Matrix4().makeTranslation(tx, Y, tz), C(0xd6d2c6));
  b.geometry('glass', new THREE.CylinderGeometry(6, 5, 5, 14).translate(0, 32.5, 0), new THREE.Matrix4().makeTranslation(tx, Y, tz));
  b.geometry('concrete', new THREE.CylinderGeometry(6.5, 6.5, 0.8, 14).translate(0, 35.4, 0), new THREE.Matrix4().makeTranslation(tx, Y, tz), C(0xffffff));
  physics.addBox(tx - 3.6, Y - 1, tz - 3.6, tx + 3.6, Y + 36, tz + 3.6, 'building');
  city.footprints.push([tx - 4, tz - 4, tx + 4, tz + 4, 'special', 36]);
  // ---------------- barracks & HQ
  const bld = (x0, z0, x1, z1, h, style, col) => {
    box('facade_' + style, x0, Y, z0, x1, Y + h, z1, col, { su: style === 'concrete' ? 12 : 9.6, sv: style === 'concrete' ? 14 : 10.5, top: 'roof', topScale: 8 });
    city.footprints.push([x0, z0, x1, z1, 'special', h]);
  };
  bld(ISLAND.x - 135, ISLAND.z - 30, ISLAND.x - 100, ISLAND.z + 10, 10, 'concrete', 0xc8c3a8);
  bld(ISLAND.x - 135, ISLAND.z + 25, ISLAND.x - 100, ISLAND.z + 45, 7, 'concrete', 0xb8b392);
  bld(ISLAND.x - 135, ISLAND.z + 60, ISLAND.x - 100, ISLAND.z + 80, 7, 'concrete', 0xb8b392);
  bld(ISLAND.x - 80, ISLAND.z + 20, ISLAND.x - 50, ISLAND.z + 60, 12, 'brick', 0x8d8f74);
  const hq = city.sign('caldera-hq', 'FORT CALDERA', { bg: '#2f3b22', fg: '#e8e3c8', border: '#c9bf9a', w: 1024, h: 160 }, 0.8);
  city.signQuad({ detail: b }, hq, ISLAND.x - 65, Y + 8, ISLAND.z + 60.05, 22, 3.4, '+z');
  // ---------------- fuel farm
  for (let k = 0; k < 4; k++) {
    const fx = ISLAND.x - 120 + (k % 2) * 18, fz = ISLAND.z - 175 + Math.floor(k / 2) * 18;
    b.geometry('metal', new THREE.CylinderGeometry(7, 7, 9, 18).translate(0, 4.5, 0), new THREE.Matrix4().makeTranslation(fx, Y, fz), C(0xd6d8d0));
    physics.addBox(fx - 7, Y - 1, fz - 7, fx + 7, Y + 9, fz + 7, 'building');
  }
  // ---------------- helipads
  const pad = city.sign('helipad', 'H', { bg: '#3d4146', fg: '#f5c400', border: '#f5c400', w: 256, h: 256, size: 170 }, 0.3);
  const pads = [[ISLAND.x + 5, ISLAND.z + 120], [ISLAND.x + 5, ISLAND.z + 150]];
  for (const [px, pz] of pads) b.flat(pad, px - 11, pz - 11, px + 11, pz + 11, Y + 0.05, 22);
  // ---------------- perimeter barriers (gap at the bridge gate)
  for (let a = 0; a < Math.PI * 2; a += 0.035) {
    const x = ISLAND.x + Math.cos(a) * ISLAND.rx * 0.84, z = ISLAND.z + Math.sin(a) * ISLAND.rz * 0.84;
    if (Math.abs(z - BRIDGE.z) < 9 && x > ISLAND.x) continue; // gate
    if (Math.abs(x - BASE.runwayX) < 26 && (z < BASE.runwayZ0 + 5 || z > BASE.runwayZ1 - 5)) continue; // runway ends
    box('concrete', x - 1.4, Y, z - 1.4, x + 1.4, Y + 1.6, z + 1.4, 0xb0ab9e, { tag: 'prop', top: 'concrete', topScale: 3 });
  }
  // gate house + boom
  box('facade_concrete', BRIDGE.x0 - 4, Y, BRIDGE.z + 9, BRIDGE.x0 + 4, Y + 4, BRIDGE.z + 15, 0xe0dccf, { su: 12, sv: 14, top: 'roof' });
  b.box('paint', BRIDGE.x0 - 1, Y + 1, BRIDGE.z - 6, BRIDGE.x0 - 0.7, Y + 1.25, BRIDGE.z + 6, { color: C(0xd63031) });
  const gate = city.sign('caldera-gate', 'FORT CALDERA\nRESTRICTED AREA', { bg: '#7a0b0b', fg: '#ffffff', border: '#ffffff', w: 512, h: 256 }, 0.9);
  city.signQuad({ detail: b }, gate, BRIDGE.x0 + 10, Y + 2, BRIDGE.z - 8.5, 6, 3, '+x');
  // watchtowers
  for (const [wx, wz] of [[ISLAND.x + 140, ISLAND.z - 140], [ISLAND.x + 140, ISLAND.z + 100], [ISLAND.x - 140, ISLAND.z - 160], [ISLAND.x - 140, ISLAND.z + 140]]) {
    if (islandFactor(wx, wz) > 0.85) continue;
    for (const [dx, dz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) b.box('metal', wx + dx - 0.15, Y, wz + dz - 0.15, wx + dx + 0.15, Y + 8, wz + dz + 0.15, { color: C(0x55594a) });
    box('facade_industrial', wx - 2, Y + 8, wz - 2, wx + 2, Y + 10.5, wz + 2, OLIVE, { su: 8, sv: 10, top: 'roof' });
    physics.addBox(wx - 1.5, Y - 1, wz - 1.5, wx + 1.5, Y + 8, wz + 1.5, 'prop');
  }
  // sand & palms around the edge
  for (let k = 0; k < 40; k++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(0.87, 0.95);
    const x = ISLAND.x + Math.cos(a) * ISLAND.rx * r, z = ISLAND.z + Math.sin(a) * ISLAND.rz * r;
    const y = terrainHeight(x, z);
    if (y < 0.5) continue;
    props.add('palmTrunk', x, y, z, rng.range(0, 6.28), rng.range(0.8, 1.2));
    const it = props.items.get('palmTrunk').at(-1);
    props.add('palmCrown', x, y, z, it.yaw, it.scale);
  }

  // ---------------- bridge to Coral Bay
  const bz0 = BRIDGE.z - BRIDGE.w / 2, bz1 = BRIDGE.z + BRIDGE.w / 2;
  const deckH = (x) => {
    if (x < BRIDGE.rampStart) return Y;
    const t = clamp((x - BRIDGE.rampStart) / (BRIDGE.x1 - BRIDGE.rampStart), 0, 1);
    return Y + (terrainHeight(BRIDGE.x1, BRIDGE.z) + 0.05 - Y) * t;
  };
  physics.addSurface(BRIDGE.x0 - 4, bz0, BRIDGE.x1, bz1, (x) => deckH(x), 'bridge');
  for (let x = BRIDGE.x0 - 4; x < BRIDGE.x1; x += 8) {
    const ya = deckH(x), yb = deckH(Math.min(BRIDGE.x1, x + 8));
    b.quad('road16', [[x, ya + 0.02, bz1 - 2], [x + 8, yb + 0.02, bz1 - 2], [x + 8, yb + 0.02, bz0 + 2], [x, ya + 0.02, bz0 + 2]], [0, 1, 0],
      [[1, x / 24], [1, (x + 8) / 24], [0, (x + 8) / 24], [0, x / 24]]);
    b.quad('concrete', [[x, ya - 0.6, bz0], [x + 8, yb - 0.6, bz0], [x + 8, yb - 0.6, bz1], [x, ya - 0.6, bz1]], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], C(CONC));
    for (const [za, zb] of [[bz0, bz0 + 2], [bz1 - 2, bz1]]) {
      b.quad('concrete', [[x, ya, zb], [x + 8, yb, zb], [x + 8, yb, za], [x, ya, za]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], C(0xd8d4ca));
    }
    for (const z of [bz0 + 0.3, bz1 - 0.3]) {
      b.box('concrete', x, Math.min(ya, yb), z - 0.25, x + 8, Math.max(ya, yb) + 1.1, z + 0.25, { color: C(0xcfcac0) });
      physics.addBox(x, Math.min(ya, yb) - 0.2, z - 0.25, x + 8, Math.max(ya, yb) + 1.1, z + 0.25, 'rail');
    }
    if (Math.round(x) % 32 === 0 && x < BRIDGE.rampStart) {
      b.geometry('concrete', new THREE.CylinderGeometry(1.2, 1.4, 20, 10).translate(0, -10 + ya - 0.6, 0), new THREE.Matrix4().makeTranslation(x, 0, BRIDGE.z), C(0xbab5aa));
    }
  }

  // ---------------- radar (animated)
  const radar = new THREE.Group();
  radar.position.set(ISLAND.x - 120, Y, ISLAND.z + 120);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 10, 8), city.lib.m.metal);
  mast.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(mast.geometry.attributes.position.count * 3).fill(0.8), 3));
  mast.position.y = 5;
  radar.add(mast);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(4.5, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.35), city.lib.m.metal);
  dish.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(dish.geometry.attributes.position.count * 3).fill(0.92), 3));
  dish.rotation.x = Math.PI / 2 - 0.4;
  dish.position.y = 10.5;
  const spin = new THREE.Group();
  spin.add(dish);
  radar.add(spin);
  root.add(radar);
  physics.addBox(radar.position.x - 1, Y - 1, radar.position.z - 1, radar.position.x + 1, Y + 10, radar.position.z + 1, 'prop');
  city.animated.push({ update(dt, t) { spin.rotation.y = t * 0.8; } });

  const main = b.build((k) => city.mat(k));
  const p = props.build(city.protos);
  root.add(main, p.group);

  // ---------------- parked aircraft & vehicles
  const air = city.aircraftSpots;
  for (let k = 0; k < 4; k++) air.push({ type: 'fighter', x: ISLAND.x + 5, z: BASE.apronZ0 + 25 + k * 32, heading: Math.PI / 2 });
  air.push({ type: 'jet', x: ISLAND.x + 5, z: BASE.apronZ0 + 25 + 4 * 32, heading: Math.PI / 2 });
  for (const [px, pz] of pads) air.push({ type: 'gunship', x: px, z: pz, heading: Math.PI / 2 });
  for (let k = 0; k < 6; k++) city.parking.push({ x: ISLAND.x - 95 + k * 4, y: Y, z: ISLAND.z + 95, heading: 0, kind: 'military' });
  for (let k = 0; k < 3; k++) city.parking.push({ x: ISLAND.x - 70, y: Y, z: ISLAND.z - 30 + k * 6, heading: Math.PI / 2, kind: 'military' });

  city.poi('military', ISLAND.x - 40, ISLAND.z, 'Fort Caldera (restricted)');
  city.spots.fortCaldera = { x: ISLAND.x, z: ISLAND.z };
  return root;
}

// Restricted zone + guards
export class MilitaryBase {
  constructor(game) {
    this.game = game;
    this.guards = [];
    this.inside = false;
    this.guardPoints = [
      [BRIDGE.x0 + 2, BRIDGE.z + 9], [BRIDGE.x0 - 6, BRIDGE.z - 9], [ISLAND.x - 40, ISLAND.z - 60], [ISLAND.x - 40, ISLAND.z + 10],
      [ISLAND.x - 90, ISLAND.z + 15], [ISLAND.x + 20, ISLAND.z - 150], [ISLAND.x + 20, ISLAND.z + 60], [ISLAND.x - 110, ISLAND.z - 150],
      [ISLAND.x - 20, ISLAND.z + 110], [ISLAND.x + 70, ISLAND.z - 40],
    ];
  }

  update(dt) {
    const g = this.game, pl = g.player;
    const p = pl.vehicle ? pl.vehicle.pos : pl.position;
    const d = islandFactor(p.x, p.z);
    // guards appear when the player approaches
    if (d < 2.2 && this.guards.length === 0) {
      const olive = { shirt: new THREE.Color(0x4b5320), pants: new THREE.Color(0x3b4224), hair: new THREE.Color(0x111111), shoes: new THREE.Color(0x1a1a1a) };
      for (const [x, z] of this.guardPoints) {
        const ped = g.peds.spawn('swat', x, z, { state: 'idle', hostile: true, keep: true, weapon: 'rifle', alertR: 45, accuracy: 0.5,
          colors: { ...olive, skin: new THREE.Color([0xc68642, 0x8d5524, 0xf1c27d, 0xe0ac69][Math.floor(rand(0, 4))]) } });
        if (ped) { ped.yaw = rand(0, 6.28); this.guards.push(ped); }
      }
    } else if (d > 3 && this.guards.length) {
      for (const q of this.guards) if (q.state !== 'combat') g.peds.remove(q); else q.keep = false;
      this.guards = [];
    }
    // restricted zone: entering puts the military (and police) on you
    const inside = inBaseZone(p.x, p.z) && pl.alive;
    if (inside && !this.inside) {
      g.hud.notify('<b>RESTRICTED AREA</b>: Fort Caldera. Leave immediately!', 'warn', 5);
      g.audio && g.audio.wantedUp();
      for (const q of this.guards) if (q.state !== 'dead') { q.state = 'combat'; q.target = 'player'; }
    }
    if (inside && g.police.level < 3 && !g.passive) g.police.setLevel(3);
    this.inside = inside;
  }
}
