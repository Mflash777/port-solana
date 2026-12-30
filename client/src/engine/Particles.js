// Pooled GPU point particles (smoke, fire, sparks, dust, blood mist, splashes),
// bullet tracers and tyre skid marks.

import * as THREE from 'three';
import { rand } from './MathUtils.js';
import { addBlastHeat } from './Effects.js';

const VS = /* glsl */`
  attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
  varying float vAlpha; varying vec3 vColor;
  uniform float uScale;
  void main(){
    vAlpha = aAlpha; vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(-mv.z, 0.1);
    gl_Position = projectionMatrix * mv;
  }`;
const FS = /* glsl */`
  varying float vAlpha; varying vec3 vColor;
  void main(){
    vec2 d = gl_PointCoord - 0.5;
    float r = dot(d, d) * 4.0;
    if (r > 1.0) discard;
    float a = vAlpha * (1.0 - r) * (1.0 - r);
    gl_FragColor = vec4(vColor, a);
  }`;

class PointPool {
  constructor(scene, max, additive) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.p = [];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 400 } },
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points);
  }
  spawn(o) {
    if (this.p.length >= this.max) this.p.shift();
    this.p.push(o);
  }
  update(dt) {
    const p = this.p;
    let n = 0;
    for (let i = 0; i < p.length; i++) {
      const q = p[i];
      q.life -= dt;
      if (q.life <= 0) continue;
      q.vy -= q.grav * dt;
      const drag = Math.exp(-q.drag * dt);
      q.vx *= drag; q.vy *= drag; q.vz *= drag;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.floor !== undefined && q.y < q.floor) { q.y = q.floor; q.vy *= -0.3; }
      const t = 1 - q.life / q.max;
      p[n++] = q;
      const k = n - 1;
      this.pos[k * 3] = q.x; this.pos[k * 3 + 1] = q.y; this.pos[k * 3 + 2] = q.z;
      const r = q.r + (q.r2 - q.r) * t, g = q.g + (q.g2 - q.g) * t, b = q.b + (q.b2 - q.b) * t;
      this.col[k * 3] = r; this.col[k * 3 + 1] = g; this.col[k * 3 + 2] = b;
      this.size[k] = q.s0 + (q.s1 - q.s0) * t;
      this.alpha[k] = q.a * (t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9);
    }
    p.length = n;
    this.geo.setDrawRange(0, n);
    for (const a of ['position', 'aColor', 'aSize', 'aAlpha']) this.geo.attributes[a].needsUpdate = true;
  }
}

export class Particles {
  constructor(scene) {
    this.scene = scene;
    this.add = new PointPool(scene, 3000, true);
    this.norm = new PointPool(scene, 3000, false);
    // tracers
    this.TR = 120;
    this.trPos = new Float32Array(this.TR * 6);
    this.trCol = new Float32Array(this.TR * 6);
    this.tracers = [];
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(this.trPos, 3).setUsage(THREE.DynamicDrawUsage));
    tg.setAttribute('color', new THREE.BufferAttribute(this.trCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.trGeo = tg;
    this.trLines = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.trLines.frustumCulled = false;
    scene.add(this.trLines);
    // skid marks
    this.SK = 800;
    this.skid = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.28, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), this.SK);
    this.skid.frustumCulled = false;
    this.skid.count = 0;
    this.skidIdx = 0;
    scene.add(this.skid);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3(1, 1, 1);
    this._p = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  setScale(h) { this.add.mat.uniforms.uScale.value = h * 0.55; this.norm.mat.uniforms.uScale.value = h * 0.55; }

  emit(type, x, y, z, o = {}) {
    const n = o.count || 1;
    for (let i = 0; i < n; i++) {
      switch (type) {
        case 'smoke': {
          const dark = o.dark ?? 0.25;
          const c = 0.25 + (1 - dark) * 0.5;
          this.norm.spawn({ x: x + rand(-0.3, 0.3), y, z: z + rand(-0.3, 0.3), vx: rand(-0.5, 0.5) + (o.vx || 0), vy: rand(1.5, 3), vz: rand(-0.5, 0.5) + (o.vz || 0),
            grav: -0.3, drag: 0.6, life: rand(1.5, 3), max: 3, r: c, g: c, b: c, r2: c * 1.2, g2: c * 1.2, b2: c * 1.2, s0: 1.2, s1: 5, a: 0.55 });
          break;
        }
        case 'fire':
          this.add.spawn({ x: x + rand(-0.6, 0.6), y, z: z + rand(-0.6, 0.6), vx: rand(-0.4, 0.4), vy: rand(2, 4), vz: rand(-0.4, 0.4),
            grav: -0.5, drag: 1, life: rand(0.4, 0.9), max: 0.9, r: 1, g: 0.75, b: 0.3, r2: 0.9, g2: 0.2, b2: 0.05, s0: 2.2, s1: 0.6, a: 0.9 });
          break;
        case 'explosion':
          this.add.spawn({ x, y, z, vx: rand(-9, 9), vy: rand(2, 12), vz: rand(-9, 9), grav: 2, drag: 2.2, life: rand(0.5, 1.1), max: 1.1,
            r: 1, g: 0.85, b: 0.5, r2: 0.8, g2: 0.2, b2: 0.02, s0: 6, s1: 2, a: 1 });
          break;
        case 'debris':
          this.norm.spawn({ x, y, z, vx: rand(-10, 10), vy: rand(4, 14), vz: rand(-10, 10), grav: 18, drag: 0.2, life: rand(1, 2), max: 2, floor: o.floor ?? 0,
            r: 0.1, g: 0.1, b: 0.1, r2: 0.15, g2: 0.15, b2: 0.15, s0: 0.5, s1: 0.4, a: 1 });
          break;
        case 'spark':
          this.add.spawn({ x, y, z, vx: rand(-4, 4) + (o.vx || 0), vy: rand(1, 5), vz: rand(-4, 4) + (o.vz || 0), grav: 14, drag: 1, life: rand(0.2, 0.5), max: 0.5,
            r: 1, g: 0.9, b: 0.5, r2: 1, g2: 0.4, b2: 0.1, s0: 0.35, s1: 0.1, a: 1 });
          break;
        case 'dust':
          this.norm.spawn({ x, y, z, vx: rand(-1, 1), vy: rand(0.3, 1.5), vz: rand(-1, 1), grav: 0, drag: 2, life: rand(0.4, 0.9), max: 0.9,
            r: 0.6, g: 0.56, b: 0.5, r2: 0.65, g2: 0.6, b2: 0.55, s0: 0.5, s1: 1.6, a: 0.6 });
          break;
        case 'blood':
          this.norm.spawn({ x, y, z, vx: rand(-1.5, 1.5), vy: rand(0, 2), vz: rand(-1.5, 1.5), grav: 9, drag: 1, life: rand(0.3, 0.6), max: 0.6,
            r: 0.45, g: 0.03, b: 0.03, r2: 0.3, g2: 0.02, b2: 0.02, s0: 0.35, s1: 0.6, a: 0.85 });
          break;
        case 'splash':
          this.norm.spawn({ x: x + rand(-0.8, 0.8), y, z: z + rand(-0.8, 0.8), vx: rand(-2, 2), vy: rand(2, 6), vz: rand(-2, 2), grav: 12, drag: 0.5, life: rand(0.5, 0.9), max: 0.9,
            r: 0.85, g: 0.9, b: 0.95, r2: 0.9, g2: 0.95, b2: 1, s0: 0.6, s1: 1.2, a: 0.7 });
          break;
        case 'tire':
          this.norm.spawn({ x, y, z, vx: rand(-0.6, 0.6) + (o.vx || 0) * 0.3, vy: rand(0.4, 1.2), vz: rand(-0.6, 0.6) + (o.vz || 0) * 0.3, grav: -0.2, drag: 1.5, life: rand(0.8, 1.6), max: 1.6,
            r: 0.75, g: 0.75, b: 0.75, r2: 0.85, g2: 0.85, b2: 0.85, s0: 0.8, s1: 3.5, a: 0.35 });
          break;
        case 'muzzle':
          this.add.spawn({ x, y, z, vx: 0, vy: 0, vz: 0, grav: 0, drag: 0, life: 0.05, max: 0.05, r: 1, g: 0.85, b: 0.5, r2: 1, g2: 0.6, b2: 0.2, s0: 1.4, s1: 0.8, a: 1 });
          break;
        case 'pickup':
          this.add.spawn({ x: x + rand(-0.4, 0.4), y: y + rand(0, 0.6), z: z + rand(-0.4, 0.4), vx: 0, vy: rand(0.5, 1.5), vz: 0, grav: 0, drag: 0.5, life: rand(0.6, 1), max: 1,
            r: o.r ?? 0.4, g: o.g ?? 1, b: o.b ?? 0.5, r2: o.r ?? 0.4, g2: o.g ?? 1, b2: o.b ?? 0.5, s0: 0.3, s1: 0.1, a: 0.9 });
          break;
      }
    }
  }

  explosion(x, y, z) {
    addBlastHeat(x, y, z);
    this.emit('explosion', x, y + 1, z, { count: 60 });
    this.emit('debris', x, y + 1, z, { count: 25, floor: y });
    this.emit('smoke', x, y + 1, z, { count: 30, dark: 0.9 });
    this.emit('spark', x, y + 1, z, { count: 30 });
  }

  tracer(ax, ay, az, bx, by, bz, color = [1, 0.85, 0.45]) {
    if (this.tracers.length >= this.TR) this.tracers.shift();
    this.tracers.push({ a: [ax, ay, az], b: [bx, by, bz], c: color, life: 0.07 });
  }

  addSkid(x, y, z, heading) {
    this._q.setFromAxisAngle(this._up, heading);
    this._m.compose(this._p.set(x, y + 0.03, z), this._q, this._s);
    this.skid.setMatrixAt(this.skidIdx, this._m);
    this.skidIdx = (this.skidIdx + 1) % this.SK;
    this.skid.count = Math.min(this.SK, this.skid.count + 1);
    this.skid.instanceMatrix.needsUpdate = true;
  }

  update(dt) {
    this.add.update(dt);
    this.norm.update(dt);
    let n = 0;
    for (const t of this.tracers) {
      t.life -= dt;
      if (t.life <= 0) continue;
      const k = t.life / 0.07;
      this.tracers[n++] = t;
      const i = (n - 1) * 6;
      this.trPos.set(t.a, i); this.trPos.set(t.b, i + 3);
      this.trCol.set([t.c[0] * k * 0.3, t.c[1] * k * 0.3, t.c[2] * k * 0.3], i);
      this.trCol.set([t.c[0] * k * 3, t.c[1] * k * 3, t.c[2] * k * 3], i + 3);
    }
    this.tracers.length = n;
    this.trGeo.setDrawRange(0, n * 2);
    this.trGeo.attributes.position.needsUpdate = true;
    this.trGeo.attributes.color.needsUpdate = true;
  }
}
