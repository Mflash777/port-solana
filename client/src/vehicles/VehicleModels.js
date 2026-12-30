// Procedural vehicle models: extruded side profiles with wheel arches,
// glass cabins, clear-coat paint, working head/brake lights, police light
// bars, motorcycles, planes and helicopters.

import * as THREE from 'three';
import { patchFlakes } from '../engine/Effects.js';

const geoCache = new Map();
const paintCache = new Map();
let glassMat, tireMat, rimMat, darkMat, chromeMat, headMat, beamMat, plasticMat;

function shared() {
  if (glassMat) return;
  glassMat = new THREE.MeshStandardMaterial({ color: 0x0c131a, roughness: 0.04, metalness: 0.9, envMapIntensity: 1.6 });
  tireMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.92 });
  rimMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.25, metalness: 0.95 });
  darkMat = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.7 });
  chromeMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.15, metalness: 1 });
  plasticMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.6 });
  headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4dd, emissiveIntensity: 0.6, roughness: 0.1 });
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 20, 0, 32, 32, 34);
  g.addColorStop(0, 'rgba(255,240,210,0.9)'); g.addColorStop(1, 'rgba(255,240,210,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  beamMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
}
export function vehicleSharedMaterials() { shared(); return { headMat, beamMat }; }

export function paint(color) {
  if (!paintCache.has(color)) {
    paintCache.set(color, patchFlakes(new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.2 })));
  }
  return paintCache.get(color);
}

const PROFILES = {
  sports: { clear: 0.2, nose: 0.5, belt: 0.82, tail: 0.86, hoodRise: 0.55, cab: [-0.36, -0.14, 0.12, 0.3], roof: 1.2, inset: 0.32 },
  super: { clear: 0.17, nose: 0.38, belt: 0.74, tail: 0.84, hoodRise: 0.6, cab: [-0.28, -0.12, 0.05, 0.3], roof: 1.08, inset: 0.36 },
  sedan: { clear: 0.22, nose: 0.62, belt: 0.92, tail: 0.95, hoodRise: 0.5, cab: [-0.3, -0.18, 0.12, 0.26], roof: 1.44, inset: 0.24 },
  police: { clear: 0.22, nose: 0.62, belt: 0.93, tail: 0.95, hoodRise: 0.5, cab: [-0.3, -0.18, 0.12, 0.26], roof: 1.46, inset: 0.24 },
  taxi: { clear: 0.22, nose: 0.62, belt: 0.92, tail: 0.95, hoodRise: 0.5, cab: [-0.3, -0.18, 0.12, 0.26], roof: 1.44, inset: 0.24 },
  suv: { clear: 0.32, nose: 0.85, belt: 1.15, tail: 1.18, hoodRise: 0.55, cab: [-0.46, -0.42, 0.14, 0.26], roof: 1.8, inset: 0.18 },
  van: { clear: 0.3, nose: 0.8, belt: 1.15, tail: 2.15, hoodRise: 0.7, cab: [0.2, 0.22, 0.3, 0.4], roof: 2.25, inset: 0.15, box: true },
};

function arcPts(pts, xc, cy, ra, clear) {
  const s = Math.max(-1, Math.min(1, (clear - cy) / ra));
  const t0 = Math.asin(s);
  for (let k = 0; k <= 10; k++) {
    const t = Math.PI - t0 - (k / 10) * (Math.PI - 2 * t0);
    pts.push([xc + ra * Math.cos(t), cy + ra * Math.sin(t)]);
  }
}

function extrude(pts, width, bevel = 0.07) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const depth = Math.max(0.05, width - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 4 });
  g.rotateY(-Math.PI / 2);
  g.translate(depth / 2, 0, 0);
  g.computeVertexNormals();
  return g;
}

function carGeometry(type) {
  const key = type.model + ':' + type.len + ':' + type.wid;
  if (geoCache.has(key)) return geoCache.get(key);
  const P = PROFILES[type.model];
  const L = type.len, W = type.wid, hl = L / 2, R = type.wheelR, wb = type.wb;
  const ra = R + 0.07, cy = R * 0.98;
  const pts = [];
  pts.push([-hl, P.clear + 0.14]);
  pts.push([-hl + 0.12, P.clear]);
  arcPts(pts, -wb / 2, cy, ra, P.clear);
  arcPts(pts, wb / 2, cy, ra, P.clear);
  pts.push([hl - 0.15, P.clear]);
  pts.push([hl, P.clear + 0.18]);
  pts.push([hl, P.nose]);
  pts.push([hl - 0.18, P.nose + 0.06]);
  if (P.box) {
    pts.push([hl - 0.55, P.belt]);
    pts.push([hl * P.cab[3], P.tail - 0.05]);
    pts.push([hl * P.cab[3] - 0.25, P.tail]);
    pts.push([-hl + 0.1, P.tail]);
    pts.push([-hl, P.tail - 0.1]);
  } else {
    pts.push([hl * P.hoodRise, P.belt]);
    pts.push([-hl + 0.35, P.belt + 0.02]);
    pts.push([-hl + 0.05, P.tail]);
    pts.push([-hl, P.tail - 0.12]);
  }
  const body = extrude(pts, W, 0.08);
  let cabin = null;
  if (!P.box) {
    const c = P.cab;
    const cp = [[hl * c[0] - 0.2, P.belt], [hl * c[3] + 0.6, P.belt], [hl * c[2], P.roof], [hl * c[1] - 0.05, P.roof]];
    // reorder CCW: rear-bottom, front-bottom, front-top, rear-top
    cabin = extrude([[cp[0][0], cp[0][1] - 0.02], [cp[1][0], cp[1][1] - 0.02], cp[2], cp[3]], W - P.inset, 0.06);
  } else {
    // van: windscreen + side windows as a glass band
    cabin = new THREE.BoxGeometry(W - 0.06, 0.55, 0.9).translate(0, P.belt + 0.4, hl * 0.62);
  }
  const res = { body, cabin, P };
  geoCache.set(key, res);
  return res;
}

function addWheels(group, type, out, xs) {
  const R = type.wheelR;
  const w = type.bike ? 0.16 : Math.max(0.22, R * 0.65);
  const tire = new THREE.CylinderGeometry(R, R, w, 18).rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(R * 0.62, R * 0.62, w + 0.02, 12).rotateZ(Math.PI / 2);
  for (const [x, z, front] of xs) {
    const pivot = new THREE.Group();
    pivot.position.set(x, R, z);
    const spin = new THREE.Group();
    pivot.add(spin);
    const t = new THREE.Mesh(tire, tireMat);
    t.castShadow = true;
    spin.add(t);
    if (!type.bike) {
      const r = new THREE.Mesh(rim, rimMat);
      spin.add(r);
    }
    group.add(pivot);
    out.push({ pivot, spin, front, x, z, baseY: R });
  }
}

function lightBoxes(group, type, P, tailMat) {
  const W = type.wid, hl = type.len / 2;
  const hy = P ? P.nose - 0.06 : 0.8;
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.08), headMat);
    h.position.set(s * (W / 2 - 0.33), hy, hl - 0.02);
    group.add(h);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.06), tailMat);
    t.position.set(s * (W / 2 - 0.3), P ? P.tail - 0.2 : 0.8, -hl + 0.01);
    group.add(t);
  }
}

export function buildVehicleModel(type, color) {
  shared();
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const out = { group, body, wheels: [], details: [], tailMat: null, sirens: null, rotor: null, tailRotor: null, prop: null, bodyMesh: null, beam: null };
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a10, emissiveIntensity: 0.3, roughness: 0.3 });
  out.tailMat = tailMat;
  const pmat = paint(color);

  if (type.air === 'plane') return buildPlane(type, out, pmat, tailMat);
  if (type.air === 'heli') return buildHeli(type, out, pmat, tailMat);
  if (type.bike) return buildBike(type, out, pmat, tailMat);
  if (type.boat) return buildBoat(type, out, pmat, tailMat);

  const hl = type.len / 2, W = type.wid, wb = type.wb;
  if (type.model === 'truck' || type.model === 'bus') {
    const R = type.wheelR;
    if (type.model === 'truck') {
      const cabG = carGeometry({ ...type, model: 'van', len: 2.6, wb: 1.2, wheelR: R });
      const cab = new THREE.Mesh(cabG.body, pmat);
      cab.position.z = hl - 1.3;
      cab.scale.set(W / 2.05, 1.25, 1);
      body.add(cab);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.7, 0.6), glassMat);
      glass.position.set(0, 2.05, hl - 0.6);
      body.add(glass);
      const box = new THREE.Mesh(new THREE.BoxGeometry(W, 2.6, type.len - 2.9), new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.6 }));
      box.position.set(0, 0.6 + 1.3 + 0.15, -1.3);
      box.castShadow = true;
      body.add(box);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(W - 0.4, 0.3, type.len - 0.6), darkMat);
      frame.position.set(0, 0.6, -0.2);
      body.add(frame);
      out.bodyMesh = cab;
    } else {
      const b = new THREE.Mesh(new THREE.BoxGeometry(W, type.hgt - 0.45, type.len), pmat);
      b.position.y = 0.45 + (type.hgt - 0.45) / 2;
      b.castShadow = true;
      body.add(b);
      const band = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 1.1, type.len - 1.4), glassMat);
      band.position.set(0, 2.1, -0.4);
      body.add(band);
      const ws = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 1.5, 0.06), glassMat);
      ws.position.set(0, 2.0, hl + 0.01);
      body.add(ws);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 0.3, 0.25, type.len - 2), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
      roof.position.set(0, type.hgt + 0.1, -0.3);
      body.add(roof);
      out.bodyMesh = b;
    }
    lightBoxes(body, type, { nose: 0.95, tail: 1.2 }, tailMat);
    addWheels(group, type, out.wheels, [[W / 2 - 0.3, hl - 1.3, true], [-(W / 2 - 0.3), hl - 1.3, true], [W / 2 - 0.3, hl - 1.3 - wb, false], [-(W / 2 - 0.3), hl - 1.3 - wb, false]]);
  } else {
    const g = carGeometry(type);
    const bm = new THREE.Mesh(g.body, pmat);
    bm.castShadow = true;
    body.add(bm);
    out.bodyMesh = bm;
    const cab = new THREE.Mesh(g.cabin, glassMat);
    cab.castShadow = true;
    body.add(cab);
    if (!g.P.box) {
      // roof panel in body colour
      const c = g.P.cab;
      const rl = (c[2] - c[1]) * hl;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(W - g.P.inset - 0.02, 0.05, Math.max(0.3, rl - 0.1)), pmat);
      roof.position.set(0, g.P.roof + 0.04, ((c[1] + c[2]) / 2) * hl);
      body.add(roof);
    }
    // grille + bumpers
    const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.5, 0.16, 0.05), darkMat);
    grille.position.set(0, g.P.nose - 0.22, hl + 0.04);
    body.add(grille);
    const rb = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.16, 0.08), plasticMat);
    rb.position.set(0, g.P.clear + 0.18, -hl - 0.02);
    body.add(rb);
    out.details = [grille, rb];
    for (const s of [-1, 1]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.14), pmat);
      mirror.position.set(s * (W / 2 + 0.04), g.P.belt + 0.08, hl * g.P.cab[3] + 0.3);
      body.add(mirror);
      out.details.push(mirror);
    }
    lightBoxes(body, type, g.P, tailMat);
    if (type.police) {
      for (const s of [-1, 1]) {
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.02, g.P.belt - g.P.clear - 0.4, type.wb * 0.75), new THREE.MeshPhysicalMaterial({ color: 0xf4f4f4, clearcoat: 1, roughness: 0.3 }));
        door.position.set(s * (W / 2 + 0.005), (g.P.belt + g.P.clear) / 2 + 0.1, 0.05);
        body.add(door);
      }
      const bar = new THREE.Group();
      const red = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff0a0a, emissiveIntensity: 0 });
      const blue = new THREE.MeshStandardMaterial({ color: 0x000a40, emissive: 0x1a40ff, emissiveIntensity: 0 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.32), darkMat);
      bar.add(base);
      const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.13, 0.28), red); l1.position.set(0.33, 0.09, 0); bar.add(l1);
      const l2 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.13, 0.28), blue); l2.position.set(-0.33, 0.09, 0); bar.add(l2);
      bar.position.set(0, g.P.roof + 0.1, ((g.P.cab[1] + g.P.cab[2]) / 2) * hl);
      body.add(bar);
      out.sirens = { red, blue };
    }
    if (type.taxi) {
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.25), new THREE.MeshStandardMaterial({ color: 0xffee88, emissive: 0xffcc33, emissiveIntensity: 1.2 }));
      sign.position.set(0, g.P.roof + 0.15, ((g.P.cab[1] + g.P.cab[2]) / 2) * hl);
      body.add(sign);
    }
    const fx = wb / 2;
    addWheels(group, type, out.wheels, [[W / 2 - 0.2, fx, true], [-(W / 2 - 0.2), fx, true], [W / 2 - 0.2, -fx, false], [-(W / 2 - 0.2), -fx, false]]);
  }
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 12).rotateX(-Math.PI / 2).translate(0, 0.05, hl + 6), beamMat);
  group.add(beam);
  out.beam = beam;
  group.traverse((o) => { if (o.isMesh && o !== beam) { o.castShadow = true; } });
  return out;
}

function buildBike(type, out, pmat, tailMat) {
  const body = out.body;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 1.1), pmat);
  frame.position.set(0, 0.72, 0.05); frame.rotation.x = -0.15;
  body.add(frame);
  const tank = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 8).scale(0.9, 0.7, 1.5), pmat);
  tank.position.set(0, 0.92, 0.25);
  body.add(tank);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.62), darkMat);
  seat.position.set(0, 0.9, -0.35);
  body.add(seat);
  const tailc = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.4), pmat);
  tailc.position.set(0, 0.92, -0.75); tailc.rotation.x = 0.3;
  body.add(tailc);
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.32, 0.45), chromeMat);
  engine.position.set(0, 0.45, 0.05);
  body.add(engine);
  const fairing = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8).scale(0.9, 1, 1.2), pmat);
  fairing.position.set(0, 0.98, 0.72);
  body.add(fairing);
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6), chromeMat);
  fork.position.set(0, 0.62, 0.78); fork.rotation.x = 0.4;
  body.add(fork);
  const bars = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 0.04), darkMat);
  bars.position.set(0, 1.08, 0.55);
  body.add(bars);
  const h = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), headMat);
  h.position.set(0, 0.98, 0.98);
  body.add(h);
  const t = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.04), tailMat);
  t.position.set(0, 0.98, -0.96);
  body.add(t);
  out.bodyMesh = frame;
  addWheels(body, type, out.wheels, [[0, type.wb / 2, true], [0, -type.wb / 2, false]]);
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(3, 10).rotateX(-Math.PI / 2).translate(0, 0.05, 6), beamMat);
  out.group.add(beam);
  out.beam = beam;
  out.group.traverse((o) => { if (o.isMesh && o !== beam) o.castShadow = true; });
  return out;
}

function buildPlane(type, out, pmat, tailMat) {
  const body = out.body;
  const jet = type.model === 'jet';
  const L = type.len;
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(jet ? 0.85 : 0.72, jet ? 0.5 : 0.35, L * 0.78, 14).rotateX(Math.PI / 2), pmat);
  fus.position.set(0, 1.6, -0.3);
  body.add(fus);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(jet ? 0.85 : 0.72, 14, 10).scale(1, 1, jet ? 2.2 : 1.3), pmat);
  nose.position.set(0, 1.6, L * 0.39 - 0.3);
  body.add(nose);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 8).scale(1, 0.8, jet ? 2.4 : 1.6), glassMat);
  canopy.position.set(0, jet ? 2.25 : 2.05, L * 0.22);
  body.add(canopy);
  const span = type.wid;
  if (jet) {
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(span / 2, 0.14, 2.6), pmat);
      w.position.set(s * span / 4, 1.35, -0.6);
      w.rotation.y = s * 0.45;
      body.add(w);
      const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 2.2, 12).rotateX(Math.PI / 2), darkMat);
      eng.position.set(s * 1.05, 1.6, -L * 0.36);
      body.add(eng);
    }
  } else {
    const w = new THREE.Mesh(new THREE.BoxGeometry(span, 0.12, 1.5), pmat);
    w.position.set(0, 2.45, 0.6);
    body.add(w);
    for (const s of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.3, 0.12), darkMat);
      strut.position.set(s * 1.6, 1.85, 0.6); strut.rotation.z = s * -0.6;
      body.add(strut);
    }
    const prop = new THREE.Group();
    prop.position.set(0, 1.6, L * 0.39 + 0.62);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.1, 0.05), darkMat);
    prop.add(blade);
    const hub = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 10).rotateX(Math.PI / 2), chromeMat);
    prop.add(hub);
    body.add(prop);
    out.prop = prop;
  }
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, jet ? 2.2 : 1.5, 1.4), pmat);
  fin.position.set(0, jet ? 2.9 : 2.5, -L * 0.42);
  fin.rotation.x = 0.3;
  body.add(fin);
  const stab = new THREE.Mesh(new THREE.BoxGeometry(jet ? 4.4 : 3.4, 0.09, 1), pmat);
  stab.position.set(0, jet ? 1.9 : 1.75, -L * 0.42);
  body.add(stab);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.25, L * 0.6), new THREE.MeshStandardMaterial({ color: jet ? 0xff6f00 : 0x1565c0 }));
  for (const s of [-1, 1]) { const m = stripe.clone(); m.position.set(s * (jet ? 0.86 : 0.73), 1.5, -0.3); body.add(m); }
  for (const s of [-1, 1]) {
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 4), new THREE.MeshBasicMaterial({ color: s > 0 ? 0xff2020 : 0x20ff40 }));
    nav.position.set(s * span / 2, jet ? 1.4 : 2.45, jet ? -1.6 : 0.6);
    body.add(nav);
  }
  addWheels(body, { ...type, wheelR: 0.3, wid: 2 }, out.wheels, [[0.9, -0.4, false], [-0.9, -0.4, false], [0, L * 0.3, true]]);
  for (const w of out.wheels) w.pivot.position.y = 0.3;
  out.bodyMesh = fus;
  out.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return out;
}

function buildHeli(type, out, pmat, tailMat) {
  const body = out.body;
  const cab = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12).scale(1.15, 1.05, 1.9), pmat);
  cab.position.set(0, 1.55, 0.3);
  body.add(cab);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1.12, 1, 1.4), glassMat);
  glass.rotation.x = Math.PI / 2 - 0.3;
  glass.position.set(0, 1.75, 1.2);
  body.add(glass);
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 5.2, 10).rotateX(Math.PI / 2), pmat);
  boom.position.set(0, 1.8, -3.6);
  body.add(boom);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.4, 0.9), pmat);
  fin.position.set(0, 2.4, -6.1);
  body.add(fin);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.6, 8), darkMat);
  mast.position.set(0, 2.75, 0.2);
  body.add(mast);
  const rotor = new THREE.Group();
  rotor.position.set(0, 3.05, 0.2);
  for (let k = 0; k < 4; k++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 5), darkMat);
    b.position.z = 2.5;
    const arm = new THREE.Group();
    arm.rotation.y = (k / 4) * Math.PI * 2;
    arm.add(b);
    rotor.add(arm);
  }
  body.add(rotor);
  out.rotor = rotor;
  const tr = new THREE.Group();
  tr.position.set(0.16, 2.5, -6.2);
  const tb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.3, 0.18), darkMat);
  tr.add(tb);
  const tb2 = tb.clone(); tb2.rotation.x = Math.PI / 2; tr.add(tb2);
  body.add(tr);
  out.tailRotor = tr;
  for (const s of [-1, 1]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 6).rotateX(Math.PI / 2), darkMat);
    skid.position.set(s * 0.9, 0.08, 0.3);
    body.add(skid);
    for (const z of [-0.6, 1.2]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.75, 6), darkMat);
      leg.position.set(s * 0.8, 0.45, z); leg.rotation.z = s * 0.3;
      body.add(leg);
    }
  }
  if (type.police) {
    const red = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff0a0a, emissiveIntensity: 0 });
    const blue = new THREE.MeshStandardMaterial({ color: 0x000a40, emissive: 0x1a40ff, emissiveIntensity: 0 });
    const a = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), red); a.position.set(0.3, 0.6, -0.5); body.add(a);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), blue); b.position.set(-0.3, 0.6, -0.5); body.add(b);
    out.sirens = { red, blue };
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.25, 2), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    band.position.set(0, 1.25, 0.3);
    body.add(band);
  }
  out.bodyMesh = cab;
  out.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return out;
}

// Boats: origin at the waterline, +Z is the bow. Hull = tapered extrusion.
function buildBoat(type, out, pmat, tailMat) {
  const { body } = out;
  const L = type.len, W = type.wid, fast = type.model === 'speedboat';
  const sh = new THREE.Shape();
  sh.moveTo(-W / 2, -L / 2);
  sh.lineTo(W / 2, -L / 2);
  sh.lineTo(W / 2, L * 0.12);
  sh.quadraticCurveTo(W * 0.38, L * 0.36, 0, L / 2);
  sh.quadraticCurveTo(-W * 0.38, L * 0.36, -W / 2, L * 0.12);
  sh.closePath();
  const hullH = fast ? 0.95 : 1.1;
  const hg = new THREE.ExtrudeGeometry(sh, { depth: hullH, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 1, steps: 1 });
  hg.rotateX(-Math.PI / 2);
  hg.translate(0, -0.55, 0);
  const hull = new THREE.Mesh(hg, pmat);
  hull.castShadow = true;
  body.add(hull);
  out.bodyMesh = hull;
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.45 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a7a52, roughness: 0.8 });
  // deck, keeping the paint on the hull sides
  const sg = new THREE.Shape();
  const iw = W / 2 - 0.12, il = L / 2 - 0.12;
  sg.moveTo(-iw, -il); sg.lineTo(iw, -il); sg.lineTo(iw, L * 0.1); sg.quadraticCurveTo(iw * 0.75, L * 0.34, 0, il); sg.quadraticCurveTo(-iw * 0.75, L * 0.34, -iw, L * 0.1); sg.closePath();
  const dg = new THREE.ShapeGeometry(sg); dg.rotateX(-Math.PI / 2); dg.translate(0, hullH - 0.55 + 0.1, 0);
  body.add(new THREE.Mesh(dg, wood));
  // windshield + console
  const wsY = hullH - 0.45;
  const ws = new THREE.Mesh(new THREE.BoxGeometry(W - 0.5, 0.55, 0.06), glassMat);
  ws.position.set(0, wsY + 0.3, L * (fast ? 0.02 : 0.08)); ws.rotation.x = -0.35;
  body.add(ws);
  const cons = new THREE.Mesh(new THREE.BoxGeometry(W - 0.9, 0.5, 0.55), white);
  cons.position.set(0, wsY, L * (fast ? -0.04 : 0.0));
  body.add(cons);
  if (!fast) {
    // little cabin
    const cab = new THREE.Mesh(new THREE.BoxGeometry(W - 0.7, 1.0, L * 0.3), white);
    cab.position.set(0, hullH - 0.55 + 0.6, L * 0.2);
    body.add(cab);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(W - 0.6, 0.4, L * 0.31), glassMat);
    glass.position.set(0, hullH - 0.55 + 0.78, L * 0.2);
    body.add(glass);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 0.5, 0.08, L * 0.34), white);
    roof.position.set(0, hullH - 0.55 + 1.14, L * 0.2);
    body.add(roof);
  }
  // bench seats
  for (const z of [-L * 0.28, -L * 0.14]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(W - 0.8, 0.12, 0.45), white);
    seat.position.set(0, hullH - 0.55 + 0.35, z);
    body.add(seat);
  }
  // white waterline stripe
  const stripe = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, hullH - 0.55 - 0.3, 0), white);
  stripe.scale.set(1.012, 1, 1.012);
  body.add(stripe);
  // outboard motor
  const mot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.45), darkMat);
  mot.position.set(0, 0.1, -L / 2 - 0.2);
  body.add(mot);
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.9, 0.3), darkMat);
  leg.position.set(0, -0.6, -L / 2 - 0.2);
  body.add(leg);
  // nav lights
  const nr = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff0000, emissiveIntensity: 1 }));
  nr.position.set(W / 2 - 0.1, hullH - 0.55 + 0.45, L * 0.28); body.add(nr);
  const ng = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), new THREE.MeshStandardMaterial({ color: 0x20ff40, emissive: 0x00ff30, emissiveIntensity: 1 }));
  ng.position.set(-W / 2 + 0.1, hullH - 0.55 + 0.45, L * 0.28); body.add(ng);
  out.details = [mot, leg];
  out.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return out;
}
