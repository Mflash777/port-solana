// Street furniture and vegetation, drawn with per-chunk InstancedMeshes.

import * as THREE from 'three';
import { MeshBatch } from './MeshBatch.js';
import { hash2 } from '../engine/MathUtils.js';

const C = (h) => new THREE.Color(h);

export function buildPropProtos(lib) {
  const b = new MeshBatch();
  const M = new THREE.Matrix4();
  const m = lib.m;
  const P = {};
  const dark = C(0x34373c);

  // --- street lamp (arm points along local +X)
  b.geometry('g', new THREE.CylinderGeometry(0.09, 0.14, 8, 8), M.makeTranslation(0, 4, 0), dark);
  b.box('g', -0.22, 0, -0.22, 0.22, 0.6, 0.22, { color: dark });
  b.box('g', 0, 7.82, -0.06, 2.25, 7.96, 0.06, { color: dark });
  P.lampPole = { geom: b.toGeometry('g'), mat: m.metal, shadow: false };
  b.box('g', 1.65, 7.6, -0.22, 2.5, 7.82, 0.22, { bottom: true });
  P.lampHead = { geom: b.toGeometry('g'), mat: m.lampHead, shadow: false };
  P.lightPool = { geom: new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2).translate(2.1, 0.2, 0), mat: m.lightPool, shadow: false, noRecv: true };

  // --- palm tree (curved trunk + frond crown)
  const trunk = new THREE.CylinderGeometry(0.17, 0.3, 10, 8, 12, true).translate(0, 5, 0);
  const tp = trunk.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const y = tp.getY(i);
    tp.setX(i, tp.getX(i) + 1.1 * (y / 10) * (y / 10));
  }
  trunk.computeVertexNormals();
  P.palmTrunk = { geom: trunk, mat: m.bark, shadow: true };
  for (let k = 0; k < 10; k++) {
    const f = new THREE.PlaneGeometry(1.3, 4.6, 1, 7);
    f.rotateZ(-Math.PI / 2).rotateX(-Math.PI / 2).translate(2.3, 0, 0);
    const fp = f.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i) / 4.6;
      fp.setY(i, fp.getY(i) + 0.9 * x - 2.4 * x * x);
    }
    const ang = (k / 10) * Math.PI * 2 + hash2(k, 3) * 0.4;
    const tilt = (k % 2 ? 0.25 : -0.05);
    M.makeRotationY(ang).multiply(new THREE.Matrix4().makeRotationZ(tilt));
    M.setPosition(1.1, 10, 0);
    f.computeVertexNormals();
    b.geometry('g', f, M);
  }
  P.palmCrown = { geom: b.toGeometry('g'), mat: m.frond, shadow: true };

  // --- broadleaf tree
  b.geometry('g', new THREE.CylinderGeometry(0.22, 0.34, 3.4, 7).translate(0, 1.7, 0), M.identity());
  P.treeTrunk = { geom: b.toGeometry('g'), mat: m.bark, shadow: true };
  const blob = (r, x, y, z, col) => {
    const g = new THREE.IcosahedronGeometry(r, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const n = 0.82 + hash2(p.getX(i) * 3.1 + x, p.getZ(i) * 2.7 + y) * 0.32;
      p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * 0.85, p.getZ(i) * n);
    }
    g.computeVertexNormals();
    b.geometry('g', g, new THREE.Matrix4().makeTranslation(x, y, z), C(col));
  };
  blob(2.4, 0, 4.6, 0, 0x4f7a32); blob(1.9, 1.3, 5.6, 0.6, 0x5d8a3a); blob(1.8, -1.1, 5.2, -0.7, 0x456d2c); blob(1.5, 0.2, 6.6, -0.3, 0x67943f);
  P.treeCrown = { geom: b.toGeometry('g'), mat: m.foliage, shadow: true };
  blob(1.1, 0, 0.7, 0, 0x4a6e30); blob(0.8, 0.8, 0.6, 0.3, 0x587f37);
  P.bush = { geom: b.toGeometry('g'), mat: m.foliage, shadow: true };

  // --- traffic signal: pole + arm (local +X) + head facing local -Z
  b.geometry('g', new THREE.CylinderGeometry(0.12, 0.16, 6.4, 8).translate(0, 3.2, 0), M.identity(), dark);
  b.box('g', 0, 6.05, -0.08, 5.2, 6.22, 0.08, { color: dark });
  b.box('g', 4.6, 4.55, -0.16, 5.05, 6.05, 0.2, { color: C(0x1d1f22) });
  b.box('g', 0.1, 2.6, -0.12, 0.55, 3.3, 0.2, { color: C(0x1d1f22) }); // pedestrian signal box
  P.signal = { geom: b.toGeometry('g'), mat: m.metal, shadow: true };
  P.signalLamp = { geom: new THREE.SphereGeometry(0.14, 8, 6), mat: m.signalLamp, shadow: false, colored: true };

  // --- small furniture
  b.geometry('g', new THREE.CylinderGeometry(0.16, 0.2, 0.75, 8).translate(0, 0.37, 0), M.identity(), C(0xc0392b));
  b.geometry('g', new THREE.SphereGeometry(0.17, 8, 6).translate(0, 0.78, 0), M.identity(), C(0xc0392b));
  P.hydrant = { geom: b.toGeometry('g'), mat: m.paint, shadow: true };
  b.box('g', -0.9, 0.42, -0.25, 0.9, 0.5, 0.25, { color: C(0x7a5232) });
  b.box('g', -0.9, 0.5, 0.18, 0.9, 0.95, 0.25, { color: C(0x7a5232) });
  b.box('g', -0.8, 0, -0.2, -0.7, 0.42, 0.2, { color: dark });
  b.box('g', 0.7, 0, -0.2, 0.8, 0.42, 0.2, { color: dark });
  P.bench = { geom: b.toGeometry('g'), mat: m.paint, shadow: true };
  b.geometry('g', new THREE.CylinderGeometry(0.3, 0.26, 0.95, 10).translate(0, 0.47, 0), M.identity(), C(0x2f5d3a));
  P.bin = { geom: b.toGeometry('g'), mat: m.paint, shadow: true };
  // beach umbrella
  b.geometry('g', new THREE.ConeGeometry(1.6, 0.6, 10, 1, true).translate(0, 2.4, 0), M.identity(), C(0xffffff));
  b.geometry('g', new THREE.CylinderGeometry(0.04, 0.04, 2.4, 5).translate(0, 1.2, 0), M.identity(), C(0xdddddd));
  P.umbrella = { geom: b.toGeometry('g'), mat: m.paint, shadow: true, colored: true };
  return P;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export class PropSet {
  constructor() { this.items = new Map(); }
  add(type, x, y, z, yaw = 0, scale = 1, color = null) {
    let a = this.items.get(type);
    if (!a) { a = []; this.items.set(type, a); }
    a.push({ x, y, z, yaw, scale, color });
    return a.length - 1;
  }
  build(protos) {
    const g = new THREE.Group();
    const meshes = {};
    for (const [type, list] of this.items) {
      const pr = protos[type];
      if (!pr || list.length === 0) continue;
      const im = new THREE.InstancedMesh(pr.geom, pr.mat, list.length);
      list.forEach((it, i) => {
        _q.setFromAxisAngle(_up, it.yaw);
        _m.compose(_p.set(it.x, it.y, it.z), _q, _s.setScalar(it.scale));
        im.setMatrixAt(i, _m);
        if (pr.colored) im.setColorAt(i, it.color || new THREE.Color(1, 1, 1));
      });
      im.castShadow = !!pr.shadow;
      im.receiveShadow = !pr.noRecv;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      if (im.computeBoundingSphere) im.computeBoundingSphere();
      else im.frustumCulled = false;
      g.add(im);
      meshes[type] = im;
    }
    return { group: g, meshes };
  }
}
