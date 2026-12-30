// Out-of-grid landmarks: Coral Bay pier with Ferris wheel, beach dressing,
// the SOLANA hillside sign and the winding Canyon Drive.

import * as THREE from 'three';
import { PIER, HILL_SIGN, CANYON_ROAD, VIEWPOINT, terrainHeight, shoreX, CITY_MIN, LOT_Y } from './Layout.js';
import { MeshBatch } from './MeshBatch.js';
import { PropSet } from './Props.js';
import { RNG, clamp } from '../engine/MathUtils.js';

const C = (h) => new THREE.Color(h);

const FONT = {
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
};

export function buildLandmarks(city) {
  const { physics, lib } = city;
  const b = new MeshBatch();
  const props = new PropSet();
  const rng = new RNG(4242);
  const root = new THREE.Group();
  root.name = 'landmarks';

  // ---------------- pier
  const P = PIER;
  const deckH = (x) => (x > P.x1 - 22 ? P.deckY - (P.deckY - LOT_Y) * clamp((x - (P.x1 - 22)) / 22, 0, 1) : P.deckY);
  physics.addSurface(P.x0, P.z0, P.x1, P.z1, (x) => deckH(x), 'pier');
  const wood = C(0x8a6a4a);
  for (let x = P.x0; x < P.x1 - 22; x += 6) {
    b.box('concrete', x, P.deckY - 0.4, P.z0, x + 6, P.deckY, P.z1, { color: wood, bottom: true, su: 2 });
  }
  b.quad('concrete', [[P.x1 - 22, P.deckY, P.z1], [P.x1, LOT_Y, P.z1], [P.x1, LOT_Y, P.z0], [P.x1 - 22, P.deckY, P.z0]], [0.1, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], wood);
  for (let x = P.x0 + 2; x < P.x1 - 10; x += 8) {
    for (const z of [P.z0 + 1, P.z1 - 1]) {
      b.geometry('concrete', new THREE.CylinderGeometry(0.35, 0.35, 16, 6).translate(0, -8 + P.deckY - 0.4, 0), new THREE.Matrix4().makeTranslation(x, 0, z), C(0x5a4632));
    }
  }
  for (const z of [P.z0, P.z1]) {
    b.box('white', P.x0, P.deckY, z - 0.1, P.x1 - 22, P.deckY + 1.1, z + 0.1, { color: C(0xf0f0f0), top: false });
    physics.addBox(P.x0, P.deckY, z - 0.15, P.x1 - 22, P.deckY + 1.1, z + 0.15, 'rail');
  }
  physics.addBox(P.x0 - 0.3, P.deckY, P.z0, P.x0, P.deckY + 1.1, P.z1, 'rail');
  // arcade booths
  for (let k = 0; k < 5; k++) {
    const x = P.x1 - 60 - k * 18;
    b.box('facade_storefront', x, P.deckY, P.z0 + 1, x + 10, P.deckY + 4.5, P.z0 + 7, { su: 10, sv: 4.5, top: 'roof' });
    physics.addBox(x, P.deckY, P.z0 + 1, x + 10, P.deckY + 4.5, P.z0 + 7, 'building');
  }
  // Ferris wheel (animated)
  const wheel = new THREE.Group();
  const wx = P.x0 + 40, wz = P.z1 - 3, wy = P.deckY + 26;
  wheel.position.set(wx, wy, wz);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(22, 0.35, 6, 64), lib.m.metal);
  rim.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(rim.geometry.attributes.position.count * 3).fill(0.95), 3));
  wheel.add(rim);
  const spokeGeo = new THREE.BoxGeometry(0.2, 44, 0.2);
  spokeGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(spokeGeo.attributes.position.count * 3).fill(0.9), 3));
  for (let k = 0; k < 12; k++) {
    const s = new THREE.Mesh(spokeGeo, lib.m.metal);
    s.rotation.z = (k / 12) * Math.PI;
    wheel.add(s);
  }
  const bulbGeo = new THREE.SphereGeometry(0.35, 6, 4);
  const bulbMat = lib.m.neon;
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, 48);
  const m = new THREE.Matrix4();
  const colors = [0xff3b6b, 0xffd23f, 0x3bceac, 0x5f9dff];
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2;
    m.makeTranslation(Math.cos(a) * 22, Math.sin(a) * 22, 0.4);
    bulbs.setMatrixAt(k, m);
    bulbs.setColorAt(k, C(colors[k % 4]));
  }
  wheel.add(bulbs);
  const gondolas = [];
  const gGeo = new THREE.BoxGeometry(2.2, 2, 2.2);
  gGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(gGeo.attributes.position.count * 3).fill(1), 3));
  for (let k = 0; k < 12; k++) {
    const g = new THREE.Mesh(gGeo, lib.m.paint.clone());
    g.material.color = C(colors[k % 4]);
    g.material.vertexColors = false;
    root.add(g);
    gondolas.push({ mesh: g, a: (k / 12) * Math.PI * 2 });
  }
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 30, 6), lib.m.metal);
    leg.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(leg.geometry.attributes.position.count * 3).fill(0.85), 3));
    leg.position.set(wx + s * 7, P.deckY + 13, wz + 1.5);
    leg.rotation.z = s * 0.27;
    root.add(leg);
  }
  physics.addBox(wx - 9, P.deckY, wz - 1, wx + 9, P.deckY + 4, wz + 3, 'building');
  root.add(wheel);
  city.animated.push({
    update(dt, t) {
      wheel.rotation.z = t * 0.05;
      for (const g of gondolas) {
        const a = g.a + t * 0.05;
        g.mesh.position.set(wx + Math.cos(a) * 22, wy + Math.sin(a) * 22 - 1.5, wz + 1.2);
      }
    },
  });
  city.poi('pier', P.x0 + 60, (P.z0 + P.z1) / 2, 'Coral Bay Pier');
  city.spots.pier = { x: P.x0 + 30, z: (P.z0 + P.z1) / 2, y: P.deckY };

  // ---------------- beach dressing
  for (let z = -740; z < 1140; z += 26) {
    const sx = shoreX(z);
    const xb = (CITY_MIN + sx) / 2;
    if (z > P.z0 - 10 && z < P.z1 + 10) continue;
    if (rng.chance(0.55)) props.add('umbrella', xb + rng.range(-20, 20), terrainHeight(xb, z), z + rng.range(-8, 8), 0, 1, C(rng.pick([0xff5e5b, 0x00cecb, 0xffed66, 0xffffff, 0x5f9dff])));
    if (rng.chance(0.5)) {
      const x = CITY_MIN - 3;
      props.add('palmTrunk', x, terrainHeight(x, z), z, rng.range(0, 6.28), rng.range(0.9, 1.3));
      const it = props.items.get('palmTrunk').at(-1);
      props.add('palmCrown', x, it.y, z, it.yaw, it.scale);
    }
  }
  for (let k = 0; k < 6; k++) {
    const z = -600 + k * 300 + 40;
    const x = shoreX(z) + 38;
    const y = terrainHeight(x, z);
    b.box('paint', x - 2, y + 2.4, z - 2, x + 2, y + 4.6, z + 2, { color: C(0x74b9ff) });
    b.box('paint', x - 2.4, y + 4.6, z - 2.4, x + 2.4, y + 4.9, z + 2.4, { color: C(0xff6b6b) });
    for (const [dx, dz] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]]) b.box('paint', x + dx - 0.12, y, z + dz - 0.12, x + dx + 0.12, y + 2.4, z + dz + 0.12, { color: C(0xffffff) });
    physics.addBox(x - 2, y, z - 2, x + 2, y + 4.9, z + 2, 'building');
  }

  // ---------------- hillside sign
  const word = 'SOLANA';
  const cell = 3.2, letterW = 5 * cell, gap = 5;
  const total = word.length * (letterW + gap) - gap;
  for (let li = 0; li < word.length; li++) {
    const glyph = FONT[word[li]];
    const lx0 = HILL_SIGN.x - total / 2 + li * (letterW + gap);
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] !== '1') continue;
        const x = lx0 + c * cell;
        const z = HILL_SIGN.z + r * 0.9;
        const base = terrainHeight(x + cell / 2, z) - 1;
        const top = base + 1 + (6 - r) * cell + cell;
        b.box('white', x, base + (6 - r) * cell, z, x + cell, top, z + 0.8, { color: C(0xffffff) });
      }
    }
    physics.addBox(lx0, terrainHeight(lx0, HILL_SIGN.z) - 2, HILL_SIGN.z, lx0 + letterW, terrainHeight(lx0, HILL_SIGN.z) + 7 * cell + 3, HILL_SIGN.z + 6, 'building');
  }
  city.poi('view', VIEWPOINT.x, VIEWPOINT.z, 'Solana Sign Viewpoint');
  city.spots.viewpoint = { x: VIEWPOINT.x, z: VIEWPOINT.z };

  // ---------------- canyon road ribbon
  const pts = CANYON_ROAD.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(pts);
  const N = 120, W = 9;
  const pos = [], uv = [], idx = [], nor = [], col = [];
  for (let k = 0; k <= N; k++) {
    const t = k / N;
    const p = curve.getPointAt(t), tg = curve.getTangentAt(t);
    const rx = -tg.z, rz = tg.x;
    const rl = Math.hypot(rx, rz) || 1;
    for (const s of [-1, 1]) {
      const x = p.x + (rx / rl) * s * W, z = p.z + (rz / rl) * s * W;
      pos.push(x, terrainHeight(x, z) + 0.25, z);
      uv.push(s < 0 ? 0 : 1, (t * curve.getLength()) / 24);
      nor.push(0, 1, 0); col.push(1, 1, 1);
    }
    if (k < N) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  rg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  rg.setIndex(idx);
  rg.computeVertexNormals();
  // make sure faces point up
  const nz = rg.attributes.normal;
  if (nz.getY(0) < 0) { rg.index.array.reverse(); rg.computeVertexNormals(); }
  const road = new THREE.Mesh(rg, lib.m.road16);
  road.receiveShadow = true;
  root.add(road);
  city.canyonCurve = curve;

  const main = b.build((k) => city.mat(k));
  const p = props.build(city.protos);
  root.add(main, p.group);
  return root;
}
