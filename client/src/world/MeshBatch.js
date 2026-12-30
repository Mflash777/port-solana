// Geometry batcher: accumulates boxes, quads and arbitrary geometries into a
// few merged BufferGeometries (one per material) so a whole city chunk draws
// in a handful of calls. Wall UVs are in world metres scaled per facade tile
// so window grids never stretch.

import * as THREE from 'three';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();
const WHITE = new THREE.Color(1, 1, 1);

export class MeshBatch {
  constructor() { this.groups = new Map(); }

  g(key) {
    let g = this.groups.get(key);
    if (!g) { g = { pos: [], nor: [], uv: [], col: [], idx: [] }; this.groups.set(key, g); }
    return g;
  }

  // Quad from 4 corners (counter-clockwise when seen from the front).
  quad(key, p, n, uv, c0 = WHITE, c1 = c0) {
    const g = this.g(key);
    const base = g.pos.length / 3;
    for (let i = 0; i < 4; i++) {
      g.pos.push(p[i][0], p[i][1], p[i][2]);
      g.nor.push(n[0], n[1], n[2]);
      g.uv.push(uv[i][0], uv[i][1]);
      const c = i < 2 ? c0 : c1;
      g.col.push(c.r, c.g, c.b);
    }
    g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  // Axis-aligned box. o: { su, sv (metres per texture tile), color, bottomShade, top:key|false,
  //   topScale, sides:true, uOff, vOff, bottom:false }
  box(key, x0, y0, z0, x1, y1, z1, o = {}) {
    const su = o.su || 1, sv = o.sv || 1;
    const col = o.color || WHITE;
    const shade = o.bottomShade !== undefined ? o.bottomShade : 1;
    const cb = shade === 1 ? col : col.clone().multiplyScalar(shade);
    const uo = o.uOff || 0, vo = o.vOff || 0;
    const h = (y1 - y0) / sv;
    if (o.sides !== false) {
      const wx = (x1 - x0) / su, wz = (z1 - z0) / su;
      // south (+z)
      this.quad(key, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1],
        [[uo, vo], [uo + wx, vo], [uo + wx, vo + h], [uo, vo + h]], cb, col);
      // north (-z)
      this.quad(key, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1],
        [[uo, vo], [uo + wx, vo], [uo + wx, vo + h], [uo, vo + h]], cb, col);
      // east (+x)
      this.quad(key, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0],
        [[uo, vo], [uo + wz, vo], [uo + wz, vo + h], [uo, vo + h]], cb, col);
      // west (-x)
      this.quad(key, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0],
        [[uo, vo], [uo + wz, vo], [uo + wz, vo + h], [uo, vo + h]], cb, col);
    }
    if (o.top !== false) {
      const tk = o.top || key;
      const ts = o.topScale || su;
      const tc = o.topColor || col;
      this.quad(tk, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0],
        [[x0 / ts, z1 / ts], [x1 / ts, z1 / ts], [x1 / ts, z0 / ts], [x0 / ts, z0 / ts]], tc, tc);
    }
    if (o.bottom) {
      this.quad(key, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0],
        [[0, 0], [1, 0], [1, 1], [0, 1]], col, col);
    }
  }

  // Horizontal rectangle (ground decal / slab top), uv in world metres / scale.
  flat(key, x0, z0, x1, z1, y, scale = 1, color = WHITE, uvRot = false) {
    const u = (x, z) => (uvRot ? [z / scale, x / scale] : [x / scale, z / scale]);
    this.quad(key, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0],
      [u(x0, z1), u(x1, z1), u(x1, z0), u(x0, z0)], color, color);
  }

  // Merge an existing BufferGeometry, transformed by matrix.
  geometry(key, geom, matrix, color = WHITE) {
    const g = this.g(key);
    const base = g.pos.length / 3;
    const p = geom.attributes.position, n = geom.attributes.normal, uv = geom.attributes.uv;
    const c = geom.attributes.color;
    _nm.getNormalMatrix(matrix);
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      g.pos.push(_v.x, _v.y, _v.z);
      if (n) { _n.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize(); g.nor.push(_n.x, _n.y, _n.z); }
      else g.nor.push(0, 1, 0);
      if (uv) g.uv.push(uv.getX(i), uv.getY(i)); else g.uv.push(0, 0);
      if (c) g.col.push(c.getX(i) * color.r, c.getY(i) * color.g, c.getZ(i) * color.b);
      else g.col.push(color.r, color.g, color.b);
    }
    if (geom.index) {
      const ix = geom.index.array;
      for (let i = 0; i < ix.length; i++) g.idx.push(base + ix[i]);
    } else {
      for (let i = 0; i < p.count; i++) g.idx.push(base + i);
    }
  }

  // Triangular prism roof along x (ridge parallel to x) or z.
  gable(key, x0, y0, z0, x1, z1, height, alongX, color = WHITE, over = 0.4) {
    x0 -= over; x1 += over; z0 -= over; z1 += over;
    const yt = y0 + height;
    if (alongX) {
      const zm = (z0 + z1) / 2;
      const sl = Math.hypot(zm - z0, height);
      const ny = (zm - z0) / sl, nz = height / sl;
      this.quad(key, [[x0, y0, z1], [x1, y0, z1], [x1, yt, zm], [x0, yt, zm]], [0, ny, nz],
        [[x0 / 3, 0], [x1 / 3, 0], [x1 / 3, sl / 3], [x0 / 3, sl / 3]], color, color);
      this.quad(key, [[x1, y0, z0], [x0, y0, z0], [x0, yt, zm], [x1, yt, zm]], [0, ny, -nz],
        [[x1 / 3, 0], [x0 / 3, 0], [x0 / 3, sl / 3], [x1 / 3, sl / 3]], color, color);
      this.tri(key, [x0, y0, z0], [x0, y0, z1], [x0, yt, zm], [-1, 0, 0], color);
      this.tri(key, [x1, y0, z1], [x1, y0, z0], [x1, yt, zm], [1, 0, 0], color);
    } else {
      const xm = (x0 + x1) / 2;
      const sl = Math.hypot(xm - x0, height);
      const ny = (xm - x0) / sl, nx = height / sl;
      this.quad(key, [[x1, y0, z1], [x1, y0, z0], [xm, yt, z0], [xm, yt, z1]], [nx, ny, 0],
        [[z1 / 3, 0], [z0 / 3, 0], [z0 / 3, sl / 3], [z1 / 3, sl / 3]], color, color);
      this.quad(key, [[x0, y0, z0], [x0, y0, z1], [xm, yt, z1], [xm, yt, z0]], [-nx, ny, 0],
        [[z0 / 3, 0], [z1 / 3, 0], [z1 / 3, sl / 3], [z0 / 3, sl / 3]], color, color);
      this.tri(key, [x0, y0, z1], [x1, y0, z1], [xm, yt, z1], [0, 0, 1], color);
      this.tri(key, [x1, y0, z0], [x0, y0, z0], [xm, yt, z0], [0, 0, -1], color);
    }
  }

  tri(key, a, b, c, n, color = WHITE) {
    const g = this.g(key);
    const base = g.pos.length / 3;
    for (const p of [a, b, c]) {
      g.pos.push(p[0], p[1], p[2]); g.nor.push(n[0], n[1], n[2]); g.uv.push(p[0] / 3, p[1] / 3);
      g.col.push(color.r, color.g, color.b);
    }
    g.idx.push(base, base + 1, base + 2);
  }

  // Extract one material group as a standalone geometry (used for prop templates).
  toGeometry(key) {
    const g = this.groups.get(key);
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 3));
    geom.setIndex(g.idx);
    geom.computeBoundingSphere();
    this.groups.delete(key);
    return geom;
  }

  build(lib, opts = {}) {
    const group = new THREE.Group();
    for (const [key, g] of this.groups) {
      if (g.idx.length === 0) continue;
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
      geom.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));
      geom.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
      geom.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 3));
      const vcount = g.pos.length / 3;
      geom.setIndex(vcount > 65535 ? new THREE.Uint32BufferAttribute(g.idx, 1) : new THREE.Uint16BufferAttribute(g.idx, 1));
      geom.computeBoundingSphere();
      const mat = typeof lib === 'function' ? lib(key) : lib[key];
      if (!mat) { console.warn('MeshBatch: missing material', key); continue; }
      const mesh = new THREE.Mesh(geom, mat);
      mesh.castShadow = opts.castShadow !== undefined ? opts.castShadow : true;
      mesh.receiveShadow = opts.receiveShadow !== undefined ? opts.receiveShadow : true;
      mesh.name = key;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
    }
    this.groups.clear();
    return group;
  }
}
