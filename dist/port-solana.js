// Port Solana — bundled build (2026-11-22T18:08:29.656Z)
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { Sky } from 'three/addons/objects/Sky.js';

// ---- engine/Settings.js
const { QUALITY_PRESETS, Settings } = (() => {
// Persistent user settings with graphics presets.

const KEY = 'portsolana.settings.v1';

const QUALITY_PRESETS = {
  low: { viewDistance: 520, shadows: 'off', antialias: 'fxaa', bloom: false, pixelRatio: 0.75, trafficDensity: 0.6, pedDensity: 0.6 },
  medium: { viewDistance: 760, shadows: 'low', antialias: 'fxaa', bloom: true, pixelRatio: 1, trafficDensity: 0.85, pedDensity: 0.85 },
  high: { viewDistance: 1000, shadows: 'high', antialias: 'msaa', bloom: true, pixelRatio: 1, trafficDensity: 1, pedDensity: 1 },
  ultra: { viewDistance: 1400, shadows: 'ultra', antialias: 'msaa', bloom: true, pixelRatio: 1.5, trafficDensity: 1.25, pedDensity: 1.25 },
};

const DEFAULTS = {
  quality: 'high',
  viewDistance: 1000,
  shadows: 'high',
  antialias: 'msaa',
  bloom: true,
  pixelRatio: 1,
  fov: 68,
  sensitivity: 1,
  invertY: false,
  master: 0.8,
  sfx: 0.9,
  music: 0.55,
  ambient: 0.7,
  trafficDensity: 1,
  pedDensity: 1,
  showFps: false,
  timeScale: 1,
  weather: 'dynamic',
  cameraShake: true,
  units: 'mph',
  playerName: '',
  serverUrl: '',
};

class Settings {
  constructor() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { saved = {}; }
    this.values = { ...DEFAULTS, ...saved };
    this.listeners = [];
  }
  get(k) { return this.values[k]; }
  set(k, v) {
    if (this.values[k] === v) return;
    this.values[k] = v;
    if (['viewDistance', 'shadows', 'antialias', 'bloom', 'pixelRatio', 'trafficDensity', 'pedDensity'].includes(k)) {
      this.values.quality = 'custom';
    }
    this.save();
    for (const fn of this.listeners) fn(k, v);
  }
  applyPreset(name) {
    const p = QUALITY_PRESETS[name];
    if (!p) return;
    Object.assign(this.values, p);
    if (name === 'ultra') this.values.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.values.quality = name;
    this.save();
    for (const fn of this.listeners) fn('preset', name);
  }
  onChange(fn) { this.listeners.push(fn); }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.values)); } catch { /* ignore */ } }
  reset() { this.values = { ...DEFAULTS }; this.save(); for (const fn of this.listeners) fn('preset', 'high'); }
}

return { QUALITY_PRESETS, Settings };
})();

// ---- engine/Input.js
const { Input } = (() => {
// Keyboard + mouse input with pointer lock and per-frame edge detection.

const PREVENT = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'AltLeft', 'AltRight', 'F1']);

class Input {
  constructor(el) {
    this.el = el;
    this.down = new Set();
    this.pressedSet = new Set();
    this.releasedSet = new Set();
    this.mdx = 0; this.mdy = 0;
    this.wheel = 0;
    this.buttons = [false, false, false];
    this.btnPressed = [false, false, false];
    this.btnReleased = [false, false, false];
    this.locked = false;
    this.onUnlock = null;
    this.blockGame = false; // true while typing in chat etc.

    const typing = (e) => {
      const t = e.target;
      return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    };
    window.addEventListener('keydown', (e) => {
      if (typing(e)) return;
      if (PREVENT.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      this.pressedSet.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      this.releasedSet.add(e.code);
    });
    window.addEventListener('blur', () => { this.down.clear(); this.buttons = [false, false, false]; });
    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      // Guard against occasional huge spikes some browsers emit on lock
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.mdx += e.movementX;
      this.mdy += e.movementY;
    });
    el.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      this.buttons[e.button] = true;
      this.btnPressed[e.button] = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (this.buttons[e.button]) this.btnReleased[e.button] = true;
      this.buttons[e.button] = false;
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => { if (this.locked) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === el;
      if (was && !this.locked) {
        this.buttons = [false, false, false];
        if (this.onUnlock) this.onUnlock();
      }
    });
  }
  requestLock() {
    if (this.locked) return;
    try {
      const p = this.el.requestPointerLock && this.el.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch { /* ignore */ }
  }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }
  isDown(code) { return !this.blockGame && this.down.has(code); }
  pressed(code) { return !this.blockGame && this.pressedSet.has(code); }
  released(code) { return this.releasedSet.has(code); }
  axis(neg, pos) { return (this.isDown(pos) ? 1 : 0) - (this.isDown(neg) ? 1 : 0); }
  consumeMouse() {
    const d = [this.mdx, this.mdy];
    this.mdx = 0; this.mdy = 0;
    return d;
  }
  endFrame() {
    this.pressedSet.clear();
    this.releasedSet.clear();
    this.wheel = 0;
    this.btnPressed = [false, false, false];
    this.btnReleased = [false, false, false];
  }
}

return { Input };
})();

// ---- engine/Graphics.js
const { Graphics } = (() => {
// Renderer, camera and post-processing chain:
// RenderPass -> UnrealBloom -> colour grade/vignette -> OutputPass (ACES + sRGB) -> FXAA


const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.38 },
    uSat: { value: 1.08 },
    uContrast: { value: 1.04 },
    uTint: { value: new THREE.Vector3(1.03, 1.0, 0.96) },
    uLowHealth: { value: 0 },
    uWet: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uVignette, uSat, uContrast, uLowHealth, uWet; uniform vec3 uTint;
    varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb * uTint;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float sat = uSat * (1.0 - uLowHealth * 0.85) * (1.0 - uWet * 0.15);
      col = mix(vec3(l), col, sat);
      col = (col - 0.18) * uContrast + 0.18;
      col = max(col, 0.0);
      vec2 d = vUv - 0.5;
      float v = 1.0 - dot(d, d) * (uVignette * 2.2 + uLowHealth * 2.5);
      col *= clamp(v, 0.0, 1.0);
      col.r += uLowHealth * 0.06 * (1.0 - v);
      gl_FragColor = vec4(col, c.a);
    }`,
};

class Graphics {
  constructor(container, settings) {
    this.settings = settings;
    const r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    r.domElement.id = 'game';
    r.domElement.tabIndex = 0;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.9;
    r.shadowMap.enabled = settings.get('shadows') !== 'off';
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(r.domElement);
    this.renderer = r;
    this.maxAniso = r.capabilities.getMaxAnisotropy();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(settings.get('fov'), innerWidth / innerHeight, 0.15, 5200);
    this.camera.position.set(0, 50, 100);
    this.scene.add(this.camera);

    this.buildComposer();
    addEventListener('resize', () => this.resize());
    settings.onChange((k) => this.onSetting(k));
    this.resize();
  }

  buildComposer() {
    if (this.composer) this.composer.dispose?.();
    const s = this.settings;
    const pr = s.get('pixelRatio');
    const samples = s.get('antialias') === 'msaa' ? 4 : 0;
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples });
    this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.55, 0.88);
    this.bloom.enabled = s.get('bloom');
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.fxaa = new ShaderPass(FXAAShader);
    this.fxaa.enabled = s.get('antialias') === 'fxaa';
    this.composer.addPass(this.fxaa);
    this.resize();
  }

  onSetting(k) {
    const s = this.settings;
    if (k === 'antialias' || k === 'pixelRatio' || k === 'preset') this.buildComposer();
    if (k === 'bloom' || k === 'preset') this.bloom.enabled = s.get('bloom');
    if (k === 'fov') { this.camera.fov = s.get('fov'); this.camera.updateProjectionMatrix(); }
    if (k === 'shadows' || k === 'preset') {
      const en = s.get('shadows') !== 'off';
      if (en !== this.renderer.shadowMap.enabled) {
        this.renderer.shadowMap.enabled = en;
        this.scene.traverse((o) => {
          if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (m.needsUpdate = true));
        });
      }
    }
  }

  resize() {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    const pr = this.settings.get('pixelRatio');
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
      this.fxaa.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr));
    }
  }

  render() {
    this.composer.render();
  }
}

return { Graphics };
})();

// ---- engine/SpatialHash.js
const { StaticBoxGrid, DynamicGrid } = (() => {
// Spatial hashing for static colliders (boxes) and dynamic entities.

const cellKey = (ix, iz) => (ix + 5000) * 10000 + (iz + 5000);

class StaticBoxGrid {
  constructor(cell = 24) {
    this.cell = cell;
    this.cells = new Map();
    this.boxes = [];
    this.stamp = 0;
  }
  add(b) {
    b._s = 0;
    this.boxes.push(b);
    const c = this.cell;
    for (let ix = Math.floor(b.minX / c); ix <= Math.floor(b.maxX / c); ix++) {
      for (let iz = Math.floor(b.minZ / c); iz <= Math.floor(b.maxZ / c); iz++) {
        const k = cellKey(ix, iz);
        let a = this.cells.get(k);
        if (!a) { a = []; this.cells.set(k, a); }
        a.push(b);
      }
    }
    return b;
  }
  remove(b) {
    const c = this.cell;
    for (let ix = Math.floor(b.minX / c); ix <= Math.floor(b.maxX / c); ix++) {
      for (let iz = Math.floor(b.minZ / c); iz <= Math.floor(b.maxZ / c); iz++) {
        const a = this.cells.get(cellKey(ix, iz));
        if (a) { const i = a.indexOf(b); if (i >= 0) a.splice(i, 1); }
      }
    }
    const i = this.boxes.indexOf(b);
    if (i >= 0) this.boxes.splice(i, 1);
  }
  query(minX, minZ, maxX, maxZ, out) {
    out.length = 0;
    const s = ++this.stamp;
    const c = this.cell;
    const x0 = Math.floor(minX / c), x1 = Math.floor(maxX / c);
    const z0 = Math.floor(minZ / c), z1 = Math.floor(maxZ / c);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const a = this.cells.get(cellKey(ix, iz));
        if (!a) continue;
        for (let i = 0; i < a.length; i++) {
          const b = a[i];
          if (b._s === s) continue;
          b._s = s;
          if (b.maxX >= minX && b.minX <= maxX && b.maxZ >= minZ && b.minZ <= maxZ) out.push(b);
        }
      }
    }
    return out;
  }
}

class DynamicGrid {
  constructor(cell = 16) {
    this.cell = cell;
    this.cells = new Map();
    this.used = [];
  }
  clear() {
    for (const a of this.used) a.length = 0;
    this.used.length = 0;
  }
  insert(obj, x, z) {
    const k = cellKey(Math.floor(x / this.cell), Math.floor(z / this.cell));
    let a = this.cells.get(k);
    if (!a) { a = []; this.cells.set(k, a); }
    if (a.length === 0) this.used.push(a);
    a.push(obj);
  }
  query(x, z, r, out) {
    out.length = 0;
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const a = this.cells.get(cellKey(ix, iz));
        if (a) for (let i = 0; i < a.length; i++) out.push(a[i]);
      }
    }
    return out;
  }
}

return { StaticBoxGrid, DynamicGrid };
})();

// ---- engine/MathUtils.js
const { clamp, lerp, smoothstep, damp, wrapAngle, dampAngle, rand, randInt, pick, dist2, RNG, hash2, valueNoise, fbm, Emitter, formatMoney } = (() => {
// Shared math helpers, deterministic RNG and noise.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
function damp(a, b, lambda, dt) {
  return lerp(a, b, 1 - Math.exp(-lambda * dt));
}
function wrapAngle(a) {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}
function dampAngle(a, b, lambda, dt) {
  return a + wrapAngle(b - a) * (1 - Math.exp(-lambda * dt));
}
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const dist2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);

class RNG {
  constructor(seed = 1) { this.s = seed >>> 0 || 1; }
  next() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
}

function hash2(x, z) {
  const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}
function valueNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm(x, z, oct = 4) {
  let s = 0, amp = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * valueNoise(x * f, z * f);
    n += amp; amp *= 0.5; f *= 2.03;
  }
  return s / n;
}

// Tiny event bus.
class Emitter {
  constructor() { this.map = new Map(); }
  on(type, fn) {
    if (!this.map.has(type)) this.map.set(type, []);
    this.map.get(type).push(fn);
    return () => this.off(type, fn);
  }
  off(type, fn) {
    const a = this.map.get(type);
    if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
  }
  emit(type, data) {
    const a = this.map.get(type);
    if (a) for (const fn of a.slice()) fn(data);
  }
}

function formatMoney(n) {
  return '$' + Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

return { clamp, lerp, smoothstep, damp, wrapAngle, dampAngle, rand, randInt, pick, dist2, RNG, hash2, valueNoise, fbm, Emitter, formatMoney };
})();

// ---- world/Layout.js
const { CITY_NAME, BLOCK, N_LINES, N_CELLS, GRID0, WATER_LEVEL, LOT_Y, WORLD_HALF, HIGHWAY_X, HIGHWAY_Z, lineX, lineZ, roadWidthX, roadWidthZ, CITY_MIN, CITY_MAX, speedLimit, laneWidth, lanesPerDir, laneOffset, SPECIAL, isAirportCell, cellCenter, cellDistrict, cellSpecial, cellType, lotRect, segExistsX, segExistsZ, nodeExists, onRoad, shoreX, terrainHeight, baseGround, districtAt, districtKind, DENSITY, PIER, HILL_SIGN, VIEWPOINT, AIRPORT, CANYON_ROAD, makeCityRng } = (() => {
// City layout: the single source of truth for where roads, districts,
// landmarks and terrain are. Pure functions, no Three.js.
//
// Coordinates: +X east, -Z north (mountains), +Z south (airport), ocean to the west.


const CITY_NAME = 'Port Solana';
const BLOCK = 96;
const N_LINES = 21;          // road lines 0..20 on each axis
const N_CELLS = N_LINES - 1; // 20 x 20 city blocks
const GRID0 = -768;
const WATER_LEVEL = -1.0;
const LOT_Y = 0.15;           // height of sidewalks / lots
const WORLD_HALF = 1480;
const HIGHWAY_X = 13;          // north-south freeway (x = 480)
const HIGHWAY_Z = 14;          // east-west freeway (z = 576)

const lineX = (i) => GRID0 + i * BLOCK;
const lineZ = (j) => GRID0 + j * BLOCK;
function roadWidthX(i) { return i === HIGHWAY_X ? 30 : i % 4 === 0 ? 20 : 16; }
function roadWidthZ(j) { return j === HIGHWAY_Z ? 30 : j % 4 === 0 ? 20 : 16; }
const CITY_MIN = GRID0 - 10;                    // -778
const CITY_MAX = lineX(N_LINES - 1) + 10;       // 1162

function speedLimit(width) { return width >= 30 ? 26 : width >= 20 ? 16 : 13; }
function laneWidth(w) { return w >= 20 ? 4.5 : 3.5; }
function lanesPerDir(w) { return w >= 30 ? 3 : 2; }
function laneOffset(w, lane) { return (w >= 30 ? 1.5 : 0.5) + laneWidth(w) * (lane + 0.5); }

// ---------------------------------------------------------------- districts
const SPECIAL = {
  lenaTower: [9, 9], bank: [10, 8], hospital: [7, 12], police: [12, 10], mall: [4, 14],
  garage: [11, 11], gas1: [2, 8], gas2: [15, 3], gas3: [8, 17], dez: [16, 8],
  cobra: [18, 4], freight: [15, 11], arms: [6, 8], safehouse: [3, 11], taxi: [13, 12],
  mansion: [8, 1], park1: [5, 10], park2: [5, 11], park3: [3, 3], park4: [11, 16],
  plaza: [10, 10], hotel: [0, 6], observatoryLot: [12, 1],
};
const SPECIAL_BY_CELL = new Map();
for (const [k, [ci, cj]] of Object.entries(SPECIAL)) SPECIAL_BY_CELL.set(ci * 100 + cj, k);

function isAirportCell(ci, cj) { return ci >= 14 && ci <= 18 && cj >= 15 && cj <= 18; }

function cellCenter(ci, cj) {
  return [(lineX(ci) + lineX(ci + 1)) / 2, (lineZ(cj) + lineZ(cj + 1)) / 2];
}

function cellDistrict(ci, cj) {
  if (isAirportCell(ci, cj)) return 'airport';
  const [cx, cz] = cellCenter(ci, cj);
  const dd = Math.hypot(cx - 192, cz - 96);
  if (cj <= 1) return 'hills';
  if (ci === 0) return 'beachfront';
  if (dd < 270) return 'downtown';
  if (cx > 520 && cz < 520) return 'industrial';
  if (dd < 470) return 'midtown';
  if (dd > 760) return 'suburbs';
  return 'residential';
}

function cellSpecial(ci, cj) { return SPECIAL_BY_CELL.get(ci * 100 + cj) || null; }

function cellType(ci, cj) {
  const s = cellSpecial(ci, cj);
  if (s) return s.startsWith('park') ? 'park' : s;
  return cellDistrict(ci, cj);
}

// Lot rectangle (inside the curbs) for a block.
function lotRect(ci, cj) {
  return {
    x0: lineX(ci) + roadWidthX(ci) / 2, x1: lineX(ci + 1) - roadWidthX(ci + 1) / 2,
    z0: lineZ(cj) + roadWidthZ(cj) / 2, z1: lineZ(cj + 1) - roadWidthZ(cj + 1) / 2,
  };
}

// --------------------------------------------------------------- road graph
// Segment on x-line i between z-lines j and j+1 (runs north-south)
function segExistsX(i, j) {
  if (j < 0 || j >= N_CELLS || i < 0 || i >= N_LINES) return false;
  const a = i - 1 >= 0 ? isAirportCell(i - 1, j) : true;
  const b = i < N_CELLS ? isAirportCell(i, j) : true;
  return !(a && b);
}
// Segment on z-line j between x-lines i and i+1 (runs east-west)
function segExistsZ(j, i) {
  if (i < 0 || i >= N_CELLS || j < 0 || j >= N_LINES) return false;
  const a = j - 1 >= 0 ? isAirportCell(i, j - 1) : true;
  const b = j < N_CELLS ? isAirportCell(i, j) : true;
  return !(a && b);
}
function nodeExists(i, j) {
  return segExistsX(i, j) || segExistsX(i, j - 1) || segExistsZ(j, i) || segExistsZ(j, i - 1);
}

// Is the point on a road surface?
function onRoad(x, z) {
  if (x < CITY_MIN || x > CITY_MAX || z < CITY_MIN || z > CITY_MAX) return false;
  const i = Math.round((x - GRID0) / BLOCK);
  const j = Math.round((z - GRID0) / BLOCK);
  const dx = Math.abs(x - lineX(i)), dz = Math.abs(z - lineZ(j));
  if (i >= 0 && i < N_LINES && dx <= roadWidthX(i) / 2) {
    const sj = Math.floor((z - GRID0) / BLOCK);
    if (segExistsX(i, sj) || (dz <= roadWidthZ(j) / 2 && nodeExists(i, j))) return true;
  }
  if (j >= 0 && j < N_LINES && dz <= roadWidthZ(j) / 2) {
    const si = Math.floor((x - GRID0) / BLOCK);
    if (segExistsZ(j, si)) return true;
  }
  return false;
}

// --------------------------------------------------------------- terrain
function shoreX(z) {
  return -905 + 22 * Math.sin(z * 0.0071) + 9 * Math.sin(z * 0.023 + 1.3);
}

function terrainHeight(x, z) {
  let h = 0;
  if (x < CITY_MIN) {
    const sx = shoreX(z);
    if (x > sx) h = lerp(-1.3, 0.12, (x - sx) / (CITY_MIN - sx));
    else h = -1.3 - Math.min(16, (sx - x) * 0.09);
  }
  const m = smoothstep(-782, -1080, z);
  if (m > 0) {
    const n = fbm(x * 0.0035 + 7.3, z * 0.0035, 5);
    const r = 1 - Math.abs(2 * fbm(x * 0.0021 + 1.7, z * 0.0021 + 3.1, 3) - 1);
    h = Math.max(h, Math.pow(m, 1.25) * (55 + n * 190 + r * 110));
  }
  const ex = smoothstep(CITY_MAX + 10, CITY_MAX + 260, x);
  const ez = smoothstep(CITY_MAX + 10, CITY_MAX + 260, z);
  const e = Math.max(ex, x > CITY_MIN ? ez : 0);
  if (e > 0) {
    const n = fbm(x * 0.005 + 11, z * 0.005 - 4, 4);
    h = Math.max(h, e * (25 + n * 140));
  }
  return h;
}

// Ground height used for gameplay (roads, lots, terrain). Structures added by Physics.
function baseGround(x, z) {
  if (x >= CITY_MIN && x <= CITY_MAX && z >= CITY_MIN && z <= CITY_MAX) {
    return onRoad(x, z) ? 0 : LOT_Y;
  }
  return terrainHeight(x, z);
}

// --------------------------------------------------------------- names
const DISTRICT_NAMES = {
  downtown: 'Meridian', midtown: 'Midtown', industrial: 'Ironworks', residential: 'Palmetto Heights',
  suburbs: 'Sunvale', hills: 'Canyon Crest', beachfront: 'Coral Bay', airport: 'Port Solana International',
};
function districtAt(x, z) {
  if (x < CITY_MIN - 2) return x < shoreX(z) ? 'Solana Sound' : 'Coral Bay Beach';
  if (z < CITY_MIN - 2) return 'Solana Hills';
  if (x > CITY_MAX || z > CITY_MAX) return 'Dry Creek Canyon';
  const ci = clamp(Math.floor((x - GRID0) / BLOCK), 0, N_CELLS - 1);
  const cj = clamp(Math.floor((z - GRID0) / BLOCK), 0, N_CELLS - 1);
  const d = cellDistrict(ci, cj);
  if (d === 'residential' && z > 500) return 'Rosewood';
  return DISTRICT_NAMES[d] || CITY_NAME;
}
function districtKind(x, z) {
  if (x < CITY_MIN || z < CITY_MIN || x > CITY_MAX || z > CITY_MAX) return 'wild';
  const ci = clamp(Math.floor((x - GRID0) / BLOCK), 0, N_CELLS - 1);
  const cj = clamp(Math.floor((z - GRID0) / BLOCK), 0, N_CELLS - 1);
  return cellDistrict(ci, cj);
}
const DENSITY = { downtown: 1, midtown: 0.85, beachfront: 0.7, industrial: 0.45, residential: 0.5, suburbs: 0.32, hills: 0.25, airport: 0.2, wild: 0.1 };

// --------------------------------------------------------------- landmarks
const PIER = { x0: -1010, x1: -772, z0: 188, z1: 212, deckY: 2.6 };
const HILL_SIGN = { x: 150, z: -960 };
const VIEWPOINT = { x: 150, z: -905 };
const AIRPORT = { runwayZ: 760, runwayX0: 600, runwayX1: 1040, terminalZ: 990 };

// Canyon Drive: winding road from the city up to the hill sign viewpoint.
const CANYON_ROAD = [
  [192, -776], [205, -810], [240, -835], [255, -862], [228, -880], [190, -888], [160, -900], [150, -905],
];

function makeCityRng() { return new RNG(20261121); }

return { CITY_NAME, BLOCK, N_LINES, N_CELLS, GRID0, WATER_LEVEL, LOT_Y, WORLD_HALF, HIGHWAY_X, HIGHWAY_Z, lineX, lineZ, roadWidthX, roadWidthZ, CITY_MIN, CITY_MAX, speedLimit, laneWidth, lanesPerDir, laneOffset, SPECIAL, isAirportCell, cellCenter, cellDistrict, cellSpecial, cellType, lotRect, segExistsX, segExistsZ, nodeExists, onRoad, shoreX, terrainHeight, baseGround, districtAt, districtKind, DENSITY, PIER, HILL_SIGN, VIEWPOINT, AIRPORT, CANYON_ROAD, makeCityRng };
})();

// ---- engine/Physics.js
const { WorldPhysics } = (() => {
// Static world collision: axis-aligned boxes in a spatial hash, walkable
// surfaces (ramps, decks, piers), ground height queries and ray/segment casts.
// Dynamic bodies (vehicles, characters) do their own integration and use this
// module for contact resolution.


class WorldPhysics {
  constructor() {
    this.grid = new StaticBoxGrid(24);
    this.surfaces = [];
    this.surfGrid = new StaticBoxGrid(48);
    this._q = [];
    this._q2 = [];
  }

  addBox(minX, minY, minZ, maxX, maxY, maxZ, tag = 'building') {
    return this.grid.add({ minX, minY, minZ, maxX, maxY, maxZ, tag });
  }
  removeBox(b) { this.grid.remove(b); }

  // height: (x, z) => y  inside [minX,maxX]x[minZ,maxZ]
  addSurface(minX, minZ, maxX, maxZ, height, tag = 'deck') {
    const s = { minX, minZ, maxX, maxZ, height, tag };
    this.surfaces.push(s);
    this.surfGrid.add(s);
    return s;
  }

  // Highest walkable height at (x,z) not higher than y + step.
  groundHeight(x, z, y = 1e9, step = 0.7) {
    let best = baseGround(x, z);
    const limit = y + step;
    const surf = this.surfGrid.query(x, z, x, z, this._q2);
    for (let i = 0; i < surf.length; i++) {
      const s = surf[i];
      const h = s.height(x, z);
      if (h <= limit && h > best) best = h;
    }
    const boxes = this.grid.query(x, z, x, z, this._q);
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.maxY <= limit && b.maxY > best) best = b.maxY;
    }
    return best;
  }

  // Push a vertical cylinder (x,z,radius, y..y+height) out of boxes.
  // pos: {x,y,z} mutated. Returns accumulated normal (or null).
  resolveCircle(pos, radius, height, out) {
    const boxes = this.grid.query(pos.x - radius, pos.z - radius, pos.x + radius, pos.z + radius, this._q);
    let hit = false;
    let nx = 0, nz = 0, depth = 0;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (pos.y >= b.maxY - 0.08 || pos.y + height <= b.minY) continue;
      const cx = clamp(pos.x, b.minX, b.maxX);
      const cz = clamp(pos.z, b.minZ, b.maxZ);
      let dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      let px, pz, pen;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        px = dx / d; pz = dz / d; pen = radius - d;
      } else {
        // centre inside the box: push out through the nearest face
        const l = pos.x - b.minX, r = b.maxX - pos.x, n = pos.z - b.minZ, s = b.maxZ - pos.z;
        const m = Math.min(l, r, n, s);
        if (m === l) { px = -1; pz = 0; pen = l + radius; }
        else if (m === r) { px = 1; pz = 0; pen = r + radius; }
        else if (m === n) { px = 0; pz = -1; pen = n + radius; }
        else { px = 0; pz = 1; pen = s + radius; }
      }
      pos.x += px * pen;
      pos.z += pz * pen;
      nx += px; nz += pz; depth = Math.max(depth, pen);
      hit = true;
    }
    if (!hit) return null;
    const l = Math.hypot(nx, nz) || 1;
    out = out || {};
    out.nx = nx / l; out.nz = nz / l; out.depth = depth;
    return out;
  }

  // First intersection of segment a->b with any box. Returns t in [0,1] or -1.
  segmentHit(ax, ay, az, bx, by, bz, ignoreTag) {
    const boxes = this.grid.query(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), this._q);
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    let best = 2;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (ignoreTag && b.tag === ignoreTag) continue;
      let t0 = 0, t1 = 1;
      // slab test on each axis
      if (Math.abs(dx) < 1e-9) { if (ax < b.minX || ax > b.maxX) continue; }
      else {
        let u0 = (b.minX - ax) / dx, u1 = (b.maxX - ax) / dx;
        if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
        t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) continue;
      }
      if (Math.abs(dy) < 1e-9) { if (ay < b.minY || ay > b.maxY) continue; }
      else {
        let u0 = (b.minY - ay) / dy, u1 = (b.maxY - ay) / dy;
        if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
        t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) continue;
      }
      if (Math.abs(dz) < 1e-9) { if (az < b.minZ || az > b.maxZ) continue; }
      else {
        let u0 = (b.minZ - az) / dz, u1 = (b.maxZ - az) / dz;
        if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
        t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) continue;
      }
      if (t0 < best) best = t0;
    }
    return best <= 1 ? best : -1;
  }

  // Ray march against terrain and boxes. Returns distance or maxDist.
  raycast(ox, oy, oz, dx, dy, dz, maxDist) {
    const t = this.segmentHit(ox, oy, oz, ox + dx * maxDist, oy + dy * maxDist, oz + dz * maxDist);
    let dist = t >= 0 ? t * maxDist : maxDist;
    // terrain / ground march
    const step = 2;
    for (let s = step; s < dist; s += step) {
      const x = ox + dx * s, y = oy + dy * s, z = oz + dz * s;
      if (y < baseGround(x, z)) {
        // refine
        let lo = s - step, hi = s;
        for (let k = 0; k < 6; k++) {
          const m = (lo + hi) / 2;
          if (oy + dy * m < baseGround(ox + dx * m, oz + dz * m)) hi = m; else lo = m;
        }
        dist = hi;
        break;
      }
    }
    return dist;
  }

  lineOfSight(ax, ay, az, bx, by, bz) {
    return this.segmentHit(ax, ay, az, bx, by, bz) < 0;
  }
}

return { WorldPhysics };
})();

// ---- engine/Particles.js
const { Particles } = (() => {
// Pooled GPU point particles (smoke, fire, sparks, dust, blood mist, splashes),
// bullet tracers and tyre skid marks.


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

class Particles {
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

return { Particles };
})();

// ---- world/Textures.js
const { setMaxAnisotropy, FACADE_STYLES, facadeTextures, asphaltTexture, roadTexture, sidewalkTexture, grassTexture, sandTexture, roofTexture, roofTileTexture, parkingTexture, detailNoiseTexture, corrugatedTexture, cloudTexture, glowTexture, frondTexture, barkTexture, signTexture, AD_COPY } = (() => {
// Procedural canvas textures: facades (with night-lit window emissive maps),
// roads with lane markings, sidewalks, foliage, signs and billboards.


let ANISO = 8;
function setMaxAnisotropy(a) { ANISO = Math.min(8, a || 1); }

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function tex(c, { srgb = true, repeat = true, aniso = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (aniso) t.anisotropy = ANISO;
  t.needsUpdate = true;
  return t;
}
function noise(ctx, w, h, base, amp, rng, size = 1) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y += size) {
    for (let x = 0; x < w; x += size) {
      const n = (rng.next() - 0.5) * amp;
      for (let yy = 0; yy < size && y + yy < h; yy++) {
        for (let xx = 0; xx < size && x + xx < w; xx++) {
          const i = ((y + yy) * w + x + xx) * 4;
          d[i] += n; d[i + 1] += n; d[i + 2] += n;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

// ---------------------------------------------------------------- facades
const FACADE_STYLES = {
  glassBlue: { tileW: 12, tileH: 14, cols: 4, rows: 4, kind: 'curtain', base: '#5d7f9e', glass2: '#9fc0d8', frame: '#2c3a47', lit: 0.45 },
  glassTeal: { tileW: 12, tileH: 14, cols: 4, rows: 4, kind: 'curtain', base: '#4f8a8c', glass2: '#a8d6d0', frame: '#26393a', lit: 0.4 },
  glassDark: { tileW: 12, tileH: 14, cols: 6, rows: 4, kind: 'curtain', base: '#1f2a33', glass2: '#58718a', frame: '#0d1217', lit: 0.5 },
  glassGold: { tileW: 12, tileH: 14, cols: 4, rows: 4, kind: 'curtain', base: '#8a6f45', glass2: '#e0c68d', frame: '#3b2c18', lit: 0.4 },
  concrete: { tileW: 12, tileH: 14, cols: 4, rows: 4, kind: 'ribbon', base: '#cfc6b6', glass: '#33424f', lit: 0.35 },
  brick: { tileW: 9.6, tileH: 10.5, cols: 3, rows: 3, kind: 'punched', base: '#8d4a36', glass: '#2c3440', trim: '#e6dccb', brick: true, lit: 0.35 },
  stucco: { tileW: 8, tileH: 7, cols: 2, rows: 2, kind: 'punched', base: '#eee4d2', glass: '#2a3846', trim: '#5e5040', lit: 0.3 },
  house: { tileW: 8, tileH: 3.2, cols: 2, rows: 1, kind: 'house', base: '#f1ece2', glass: '#283644', trim: '#ffffff', lit: 0.45 },
  industrial: { tileW: 8, tileH: 10, cols: 2, rows: 1, kind: 'metal', base: '#9aa0a3', glass: '#3a4752', lit: 0.25 },
  storefront: { tileW: 10, tileH: 4.5, cols: 2, rows: 1, kind: 'store', base: '#3b3f46', glass: '#506574', lit: 0.9 },
};

const facadeCache = new Map();

function facadeTextures(styleName, seed = 1) {
  if (facadeCache.has(styleName)) return facadeCache.get(styleName);
  const st = FACADE_STYLES[styleName];
  const W = 256, H = 256;
  const c = canvas(W, H), e = canvas(W, H);
  const ctx = c.getContext('2d'), ex = e.getContext('2d');
  const rng = new RNG(seed * 977 + styleName.length * 131);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, W, H);
  const cw = W / st.cols, rh = H / st.rows;
  const litColors = ['#ffe3a8', '#fff1cf', '#ffd27a', '#cfe7ff', '#ffe9b8'];

  if (st.kind === 'curtain') {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, st.base); g.addColorStop(0.5, st.glass2); g.addColorStop(1, st.base);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (let r = 0; r < st.rows; r++) {
      for (let col = 0; col < st.cols; col++) {
        const x = col * cw, y = r * rh;
        ctx.fillStyle = `rgba(255,255,255,${rng.range(0, 0.08)})`;
        ctx.fillRect(x + 2, y + 2, cw - 4, rh - 10);
        if (rng.chance(st.lit)) {
          ex.fillStyle = rng.pick(litColors);
          ex.globalAlpha = rng.range(0.5, 1);
          ex.fillRect(x + 3, y + 3, cw - 6, rh - 14);
          ex.globalAlpha = 1;
        }
      }
      ctx.fillStyle = st.frame;
      ctx.fillRect(0, r * rh + rh - 9, W, 9); // spandrel
    }
    ctx.fillStyle = st.frame;
    for (let col = 0; col <= st.cols; col++) ctx.fillRect(col * cw - 1.5, 0, 3, H);
  } else if (st.kind === 'ribbon') {
    noise(ctx, W, H, st.base, 18, rng);
    for (let r = 0; r < st.rows; r++) {
      const y = r * rh + rh * 0.28;
      const h = rh * 0.5;
      ctx.fillStyle = st.glass; ctx.fillRect(0, y, W, h);
      ctx.fillStyle = 'rgba(140,170,200,0.25)'; ctx.fillRect(0, y, W, h * 0.4);
      ctx.fillStyle = '#20262c';
      for (let col = 0; col <= st.cols * 2; col++) ctx.fillRect(col * (cw / 2) - 1, y, 2, h);
      for (let col = 0; col < st.cols * 2; col++) {
        if (rng.chance(st.lit)) {
          ex.fillStyle = rng.pick(litColors);
          ex.fillRect(col * (cw / 2) + 2, y + 2, cw / 2 - 4, h - 4);
        }
      }
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(0, y + h, W, 3);
    }
  } else if (st.kind === 'punched' || st.kind === 'house') {
    if (st.brick) {
      ctx.fillStyle = st.base; ctx.fillRect(0, 0, W, H);
      const bh = 6, bw = 16;
      for (let y = 0; y < H; y += bh) {
        const off = ((y / bh) % 2) * (bw / 2);
        for (let x = -bw; x < W; x += bw) {
          const v = rng.range(-18, 18);
          ctx.fillStyle = `rgb(${141 + v},${74 + v * 0.6},${54 + v * 0.5})`;
          ctx.fillRect(x + off + 1, y + 1, bw - 2, bh - 2);
        }
      }
    } else if (st.kind === 'house') {
      noise(ctx, W, H, st.base, 10, rng);
      ctx.fillStyle = 'rgba(0,0,0,0.06)';
      for (let y = 0; y < H; y += 12) ctx.fillRect(0, y, W, 2); // siding
    } else {
      noise(ctx, W, H, st.base, 14, rng);
    }
    for (let r = 0; r < st.rows; r++) {
      for (let col = 0; col < st.cols; col++) {
        const ww = cw * 0.46, wh = rh * (st.kind === 'house' ? 0.48 : 0.5);
        const x = col * cw + (cw - ww) / 2, y = r * rh + rh * 0.24;
        ctx.fillStyle = st.trim; ctx.fillRect(x - 4, y - 4, ww + 8, wh + 10);
        ctx.fillStyle = st.glass; ctx.fillRect(x, y, ww, wh);
        ctx.fillStyle = 'rgba(160,190,215,0.35)'; ctx.fillRect(x, y, ww, wh * 0.35);
        ctx.fillStyle = st.trim; ctx.fillRect(x + ww / 2 - 1.5, y, 3, wh);
        if (rng.chance(st.lit)) {
          ex.fillStyle = rng.pick(litColors);
          ex.fillRect(x, y, ww, wh);
        }
      }
    }
  } else if (st.kind === 'metal') {
    ctx.fillStyle = st.base; ctx.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 8) {
      ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(x, 0, 3, H);
      ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(x + 4, 0, 2, H);
    }
    ctx.fillStyle = 'rgba(80,60,40,0.25)';
    for (let i = 0; i < 30; i++) ctx.fillRect(rng.range(0, W), rng.range(H * 0.5, H), rng.range(1, 3), rng.range(10, 60));
    for (let col = 0; col < st.cols; col++) {
      const x = col * cw + cw * 0.15;
      ctx.fillStyle = st.glass; ctx.fillRect(x, 18, cw * 0.7, 26);
      if (rng.chance(0.5)) { ex.fillStyle = '#ffd890'; ex.fillRect(x, 18, cw * 0.7, 26); }
    }
  } else if (st.kind === 'store') {
    ctx.fillStyle = st.base; ctx.fillRect(0, 0, W, H);
    const awn = ['#c0392b', '#1f6f8b', '#2e8b57', '#d4a017', '#6c3483'];
    for (let col = 0; col < st.cols; col++) {
      const x = col * cw;
      const a = rng.pick(awn);
      for (let s = 0; s < 8; s++) {
        ctx.fillStyle = s % 2 ? a : '#f4efe6';
        ctx.fillRect(x + s * (cw / 8), 0, cw / 8, 34);
      }
      ctx.fillStyle = st.glass; ctx.fillRect(x + 10, 50, cw - 20, H - 70);
      ctx.fillStyle = 'rgba(200,220,240,0.25)'; ctx.fillRect(x + 10, 50, cw - 20, 40);
      ctx.fillStyle = '#1a1c20'; ctx.fillRect(x + cw / 2 - 2, 50, 4, H - 70);
      ex.fillStyle = rng.pick(['#ffe2a0', '#fff0d0', '#ffd9b0']);
      ex.fillRect(x + 10, 50, cw - 20, H - 70);
      ex.fillStyle = a; ex.globalAlpha = 0.5; ex.fillRect(x, 0, cw, 34); ex.globalAlpha = 1;
    }
  }
  const out = { map: tex(c), emissive: tex(e), style: st };
  facadeCache.set(styleName, out);
  return out;
}

// ---------------------------------------------------------------- ground
function asphaltTexture() {
  const c = canvas(256, 256), ctx = c.getContext('2d');
  noise(ctx, 256, 256, '#47484b', 26, new RNG(3), 1);
  ctx.globalAlpha = 0.08;
  const rng = new RNG(9);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = rng.chance(0.5) ? '#000' : '#888';
    ctx.beginPath(); ctx.arc(rng.range(0, 256), rng.range(0, 256), rng.range(4, 22), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  return tex(c);
}

function roadTexture(width) {
  const W = 256, H = 512, len = 24;
  const c = canvas(W, H), ctx = c.getContext('2d');
  noise(ctx, W, H, '#45464a', 24, new RNG(width), 1);
  const px = W / width, py = H / len;
  // tyre wear
  ctx.fillStyle = 'rgba(0,0,0,0.07)';
  const lanes = width >= 30 ? 3 : 2;
  const lw = width >= 20 ? 4.5 : 3.5;
  const med = width >= 30 ? 1.5 : 0.5;
  for (let side = -1; side <= 1; side += 2) {
    for (let l = 0; l < lanes; l++) {
      const off = med + lw * (l + 0.5);
      for (const t of [-0.9, 0.9]) ctx.fillRect((width / 2 + side * off + t - 0.35) * px, 0, 0.7 * px, H);
    }
  }
  const line = (x, w, color, dashed) => {
    ctx.fillStyle = color;
    if (!dashed) { ctx.fillRect((x - w / 2) * px, 0, w * px, H); return; }
    for (let s = 0; s < len; s += 9) ctx.fillRect((x - w / 2) * px, s * py, w * px, 3 * py);
  };
  line(0.35, 0.15, '#e8e8e2');
  line(width - 0.35, 0.15, '#e8e8e2');
  if (width >= 30) {
    ctx.fillStyle = '#8b8a84'; ctx.fillRect((width / 2 - 1.2) * px, 0, 2.4 * px, H);
    line(width / 2 - 1.3, 0.15, '#e8c547'); line(width / 2 + 1.3, 0.15, '#e8c547');
  } else {
    line(width / 2 - 0.15, 0.12, '#e8c547'); line(width / 2 + 0.15, 0.12, '#e8c547');
  }
  for (let side = -1; side <= 1; side += 2) {
    for (let l = 1; l < lanes; l++) line(width / 2 + side * (med + lw * l), 0.13, '#e2e2dc', true);
  }
  const t = tex(c);
  return t;
}

function sidewalkTexture() {
  const c = canvas(256, 256), ctx = c.getContext('2d');
  noise(ctx, 256, 256, '#b9b4aa', 16, new RNG(5), 2);
  ctx.fillStyle = 'rgba(60,55,50,0.35)';
  for (let i = 0; i <= 256; i += 64) { ctx.fillRect(i - 1, 0, 2, 256); ctx.fillRect(0, i - 1, 256, 2); }
  return tex(c);
}
function grassTexture() {
  const c = canvas(256, 256), ctx = c.getContext('2d');
  noise(ctx, 256, 256, '#5d7d3a', 30, new RNG(7), 2);
  const rng = new RNG(8);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(120,150,70,0.5)' : 'rgba(40,70,25,0.45)';
    ctx.fillRect(rng.range(0, 256), rng.range(0, 256), 1, rng.range(2, 5));
  }
  return tex(c);
}
function sandTexture() {
  const c = canvas(256, 256), ctx = c.getContext('2d');
  noise(ctx, 256, 256, '#d9c49a', 22, new RNG(11), 1);
  return tex(c);
}
function roofTexture() {
  const c = canvas(128, 128), ctx = c.getContext('2d');
  noise(ctx, 128, 128, '#6f6d69', 34, new RNG(13), 1);
  return tex(c);
}
function roofTileTexture() {
  const c = canvas(128, 128), ctx = c.getContext('2d');
  ctx.fillStyle = '#a2523a'; ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 16) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, y + 13, 128, 3);
    for (let x = (y / 16) % 2 ? 8 : 0; x < 128; x += 16) { ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(x, y, 2, 16); }
  }
  return tex(c);
}
function parkingTexture() {
  const c = canvas(256, 256), ctx = c.getContext('2d');
  noise(ctx, 256, 256, '#4a4b4e', 22, new RNG(15), 1);
  ctx.fillStyle = '#e8e8e0';
  // 3m stalls, tile = 12m x 12m, two rows of 5.5m stalls with aisle
  const p = 256 / 12;
  for (let x = 0; x < 12; x += 3) { ctx.fillRect(x * p, 0, 0.15 * p, 5 * p); ctx.fillRect(x * p, 7 * p, 0.15 * p, 5 * p); }
  return tex(c);
}
function detailNoiseTexture() {
  const c = canvas(256, 256), ctx = c.getContext('2d');
  noise(ctx, 256, 256, '#e4e4e4', 46, new RNG(17), 2);
  return tex(c, { srgb: false });
}
function corrugatedTexture() {
  const c = canvas(128, 128), ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 8) { ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x, 0, 3, 128); }
  return tex(c);
}

// ---------------------------------------------------------------- sky / fx
function cloudTexture() {
  const S = 512;
  const c = canvas(S, S), ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const rng = new RNG(21);
  const grid = 16, oct = [];
  for (let o = 0; o < 5; o++) {
    const n = grid << o;
    const arr = new Float32Array(n * n);
    for (let i = 0; i < arr.length; i++) arr[i] = rng.next();
    oct.push({ n, arr });
  }
  const sample = (o, x, y) => {
    const { n, arr } = oct[o];
    const fx = x * n, fy = y * n;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const g = (a, b) => arr[((b % n + n) % n) * n + ((a % n + n) % n)];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    return (g(x0, y0) * (1 - sx) + g(x0 + 1, y0) * sx) * (1 - sy) + (g(x0, y0 + 1) * (1 - sx) + g(x0 + 1, y0 + 1) * sx) * sy;
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let v = 0, a = 0.5, t = 0;
      for (let o = 0; o < 5; o++) { v += sample(o, x / S, y / S) * a; t += a; a *= 0.5; }
      v /= t;
      const d = Math.max(0, (v - 0.47) * 3.2);
      const i = (y * S + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.min(255, d * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, { srgb: true });
}
function glowTexture() {
  const c = canvas(128, 128), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  return tex(c, { repeat: false });
}
function frondTexture() {
  const c = canvas(64, 256), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 64, 256);
  ctx.strokeStyle = '#4c6b2c'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(32, 0); ctx.lineTo(32, 256); ctx.stroke();
  for (let y = 6; y < 250; y += 5) {
    const w = 30 * Math.sin((y / 256) * Math.PI) + 3;
    const g = 70 + (y % 15) * 3;
    ctx.strokeStyle = `rgb(${50 + (y % 9) * 3},${g + 40},${35})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(32, y); ctx.lineTo(32 - w, y + 14); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(32, y); ctx.lineTo(32 + w, y + 14); ctx.stroke();
  }
  const t = tex(c, { repeat: false });
  return t;
}
function barkTexture() {
  const c = canvas(64, 128), ctx = c.getContext('2d');
  noise(ctx, 64, 128, '#7a6248', 26, new RNG(31), 2);
  for (let y = 0; y < 128; y += 8) { ctx.fillStyle = 'rgba(40,28,18,0.45)'; ctx.fillRect(0, y, 64, 2); }
  return tex(c);
}
function signTexture(text, o = {}) {
  const W = o.w || 512, H = o.h || 128;
  const c = canvas(W, H), ctx = c.getContext('2d');
  if (o.gradient) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    o.gradient.forEach((col, i) => g.addColorStop(i / (o.gradient.length - 1), col));
    ctx.fillStyle = g;
  } else ctx.fillStyle = o.bg || '#1b5e20';
  ctx.fillRect(0, 0, W, H);
  if (o.border) { ctx.strokeStyle = o.border; ctx.lineWidth = Math.max(4, H * 0.06); ctx.strokeRect(6, 6, W - 12, H - 12); }
  ctx.fillStyle = o.fg || '#fff';
  const lines = String(text).split('\n');
  const fs = o.size || Math.floor(H / (lines.length + 0.6));
  ctx.font = `${o.weight || 'bold'} ${fs}px ${o.font || 'Impact, "Arial Black", sans-serif'}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (o.shadow) { ctx.shadowColor = o.shadow; ctx.shadowBlur = 12; }
  lines.forEach((l, i) => ctx.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * fs * 1.05));
  if (o.sub) {
    ctx.shadowBlur = 0;
    ctx.font = `600 ${Math.floor(fs * 0.32)}px Arial, sans-serif`;
    ctx.fillText(o.sub, W / 2, H - fs * 0.3);
  }
  return tex(c, { repeat: false });
}

const AD_COPY = [
  { text: 'NEON FM\n98.4', gradient: ['#ff2a6d', '#7b2ff7'], sub: 'Synthwave all night' },
  { text: "KAI'S TACOS", gradient: ['#ff9f1c', '#e63946'], sub: 'Al pastor. Open late.' },
  { text: 'BRIGHTBURN', gradient: ['#0f2027', '#2c5364'], sub: 'Energy that never sleeps' },
  { text: 'SOLANA AIR', gradient: ['#00b4db', '#0083b0'], sub: 'Fly the coast' },
  { text: 'VESPER GT', gradient: ['#141e30', '#c0392b'], sub: 'Pure speed. Pure Solana.' },
  { text: 'CORAL BAY\nRESORT', gradient: ['#f7971e', '#ffd200'], sub: '' },
  { text: 'PIXELPOP', gradient: ['#11998e', '#38ef7d'], sub: 'The soda of tomorrow' },
];

return { setMaxAnisotropy, FACADE_STYLES, facadeTextures, asphaltTexture, roadTexture, sidewalkTexture, grassTexture, sandTexture, roofTexture, roofTileTexture, parkingTexture, detailNoiseTexture, corrugatedTexture, cloudTexture, glowTexture, frondTexture, barkTexture, signTexture, AD_COPY };
})();

// ---- world/Materials.js
const { MaterialLibrary } = (() => {
// Shared material library. Materials react to night (window/lamp emission)
// and rain (wet, reflective asphalt).


class MaterialLibrary {
  constructor() {
    const m = (this.m = {});
    this.nightMats = []; // {mat, base} emissiveIntensity scaled by night
    this.wetMats = [];   // {mat, dry, wetR}

    for (const style of Object.keys(FACADE_STYLES)) {
      const t = facadeTextures(style, 3);
      const glass = style.startsWith('glass');
      const mat = new THREE.MeshStandardMaterial({
        map: t.map, emissiveMap: t.emissive, emissive: 0xffffff, emissiveIntensity: 0,
        vertexColors: true, roughness: glass ? 0.12 : style === 'industrial' ? 0.55 : 0.82,
        metalness: glass ? 0.65 : style === 'industrial' ? 0.4 : 0.02, envMapIntensity: glass ? 1.25 : 0.6,
      });
      m['facade_' + style] = mat;
      this.nightMats.push({ mat, base: style === 'storefront' ? 1.6 : 1.15, day: style === 'storefront' ? 0.15 : 0 });
    }
    const std = (o) => new THREE.MeshStandardMaterial(o);
    m.roof = std({ map: roofTexture(), vertexColors: true, roughness: 0.95 });
    m.roofTile = std({ map: roofTileTexture(), vertexColors: true, roughness: 0.85 });
    m.sidewalk = std({ map: sidewalkTexture(), vertexColors: true, roughness: 0.9 });
    const asphalt = asphaltTexture();
    m.asphalt = std({ map: asphalt, vertexColors: true, roughness: 0.92 });
    m.road16 = std({ map: roadTexture(16), roughness: 0.9 });
    m.road20 = std({ map: roadTexture(20), roughness: 0.9 });
    m.road30 = std({ map: roadTexture(30), roughness: 0.9 });
    for (const k of ['asphalt', 'road16', 'road20', 'road30']) {
      m[k].polygonOffset = true; m[k].polygonOffsetFactor = -1; m[k].polygonOffsetUnits = -1;
      this.wetMats.push({ mat: m[k], dry: m[k].roughness, wetR: 0.28 });
    }
    m.parking = std({ map: parkingTexture(), vertexColors: true, roughness: 0.9 });
    this.wetMats.push({ mat: m.parking, dry: 0.9, wetR: 0.3 });
    m.grass = std({ map: grassTexture(), vertexColors: true, roughness: 1 });
    m.sand = std({ map: sandTexture(), vertexColors: true, roughness: 1 });
    m.concrete = std({ color: 0xffffff, vertexColors: true, roughness: 0.85 });
    m.metal = std({ color: 0xffffff, vertexColors: true, roughness: 0.4, metalness: 0.75 });
    m.paint = std({ color: 0xffffff, vertexColors: true, roughness: 0.6 });
    m.marking = std({ color: 0xeeeeea, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    m.markingYellow = std({ color: 0xe8c547, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    m.glass = std({ color: 0x223040, roughness: 0.05, metalness: 0.9, envMapIntensity: 1.4 });
    m.container = std({ map: corrugatedTexture(), vertexColors: true, roughness: 0.6, metalness: 0.3 });
    m.pool = std({ color: 0x2bb3d6, roughness: 0.05, metalness: 0.1, emissive: 0x0a6f8a, emissiveIntensity: 0.25 });
    m.foliage = std({ color: 0xffffff, vertexColors: true, roughness: 0.9 });
    m.bark = std({ map: barkTexture(), roughness: 1 });
    m.frond = std({ map: frondTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, color: 0xd8e8b8 });
    m.lampHead = std({ color: 0xfff3d6, emissive: 0xffd9a0, emissiveIntensity: 0 });
    this.nightMats.push({ mat: m.lampHead, base: 4.5, day: 0.0 });
    m.neon = std({ color: 0xffffff, vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.4 });
    this.nightMats.push({ mat: m.neon, base: 2.2, day: 0.35 });
    this.glow = glowTexture();
    m.lightPool = new THREE.MeshBasicMaterial({
      map: this.glow, color: 0xffc98a, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    m.signalLamp = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    m.white = std({ color: 0xffffff, vertexColors: true, roughness: 0.5 });
  }

  makeSign(text, opts = {}, emissive = 0.9) {
    const t = signTexture(text, opts);
    const mat = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: emissive * 0.25, roughness: 0.6 });
    this.nightMats.push({ mat, base: emissive * 1.2, day: emissive * 0.25 });
    return mat;
  }

  update(night, wet) {
    for (const n of this.nightMats) n.mat.emissiveIntensity = n.day + (n.base - n.day) * night;
    this.m.lightPool.opacity = night * 0.55;
    for (const w of this.wetMats) {
      w.mat.roughness = w.dry + (w.wetR - w.dry) * wet;
      w.mat.envMapIntensity = 1 + wet * 1.5;
    }
  }
}

return { MaterialLibrary };
})();

// ---- world/RoadGraph.js
const { LIGHT_PERIOD, RoadGraph } = (() => {
// Road network graph built from the city layout: intersections, directed
// edges with lanes, traffic-light phases and A* path finding.


const LIGHT_PERIOD = 26;

class RoadGraph {
  constructor() {
    this.nodes = [];
    this.nodeMap = new Map();
    this.edges = [];
    for (let i = 0; i < N_LINES; i++) {
      for (let j = 0; j < N_LINES; j++) {
        if (!nodeExists(i, j)) continue;
        const n = {
          id: this.nodes.length, i, j, x: lineX(i), z: lineZ(j),
          wx: roadWidthX(i), wz: roadWidthZ(j), out: [], signal: false,
          offset: hash2(i * 3.1, j * 1.7) * LIGHT_PERIOD,
        };
        this.nodes.push(n);
        this.nodeMap.set(i * 100 + j, n);
      }
    }
    const link = (a, b, width, axis) => {
      const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
      const e = {
        id: this.edges.length, a, b, dx: dx / len, dz: dz / len, len, width, axis,
        lanes: lanesPerDir(width), limit: speedLimit(width),
      };
      e.rx = -e.dz; e.rz = e.dx; // right-hand side vector (forward x up)
      // trim to intersection boxes
      e.startTrim = axis === 'NS' ? a.wz / 2 : a.wx / 2;
      e.endTrim = axis === 'NS' ? b.wz / 2 : b.wx / 2;
      e.laneLen = len - e.startTrim - e.endTrim;
      this.edges.push(e);
      a.out.push(e);
      return e;
    };
    for (let i = 0; i < N_LINES; i++) {
      for (let j = 0; j < N_LINES - 1; j++) {
        if (!segExistsX(i, j)) continue;
        const a = this.node(i, j), b = this.node(i, j + 1);
        if (!a || !b) continue;
        link(a, b, roadWidthX(i), 'NS');
        link(b, a, roadWidthX(i), 'NS');
      }
    }
    for (let j = 0; j < N_LINES; j++) {
      for (let i = 0; i < N_LINES - 1; i++) {
        if (!segExistsZ(j, i)) continue;
        const a = this.node(i, j), b = this.node(i + 1, j);
        if (!a || !b) continue;
        link(a, b, roadWidthZ(j), 'EW');
        link(b, a, roadWidthZ(j), 'EW');
      }
    }
    for (const n of this.nodes) n.signal = n.out.length >= 3;
  }

  node(i, j) { return this.nodeMap.get(i * 100 + j); }

  nearestNode(x, z) {
    const i0 = clamp(Math.round((x - GRID0) / BLOCK), 0, N_LINES - 1);
    const j0 = clamp(Math.round((z - GRID0) / BLOCK), 0, N_LINES - 1);
    let best = null, bd = Infinity;
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        const n = this.node(i0 + di, j0 + dj);
        if (!n) continue;
        const d = (n.x - x) ** 2 + (n.z - z) ** 2;
        if (d < bd) { bd = d; best = n; }
      }
    }
    return best || this.nodes[0];
  }

  // Edge (and position along it) closest to a point.
  nearestEdge(x, z) {
    const n = this.nearestNode(x, z);
    let best = null, bd = Infinity, bs = 0;
    const cand = [...n.out];
    for (const e of n.out) for (const e2 of e.b.out) cand.push(e2);
    for (const e of cand) {
      const px = x - e.a.x, pz = z - e.a.z;
      const s = clamp(px * e.dx + pz * e.dz, 0, e.len);
      const lx = px - e.dx * s, lz = pz - e.dz * s;
      const side = lx * e.rx + lz * e.rz; // prefer edge whose right side we are on
      const d = lx * lx + lz * lz + (side < 0 ? 20 : 0);
      if (d < bd) { bd = d; best = e; bs = s; }
    }
    return { edge: best, s: bs };
  }

  // Traffic light state for a travel axis: 'g' | 'y' | 'r'
  light(n, axis, t) {
    if (!n.signal) return 'g';
    const p = (t + n.offset) % LIGHT_PERIOD;
    if (axis === 'NS') return p < 11 ? 'g' : p < 13 ? 'y' : 'r';
    return p >= 13 && p < 24 ? 'g' : p >= 24 ? 'y' : 'r';
  }
  pedestrianCanCross(n, roadAxis, t) {
    // crossing a road that runs along `roadAxis` is safe when that axis is red
    return this.light(n, roadAxis, t) === 'r';
  }

  lanePos(e, lane, s, out) {
    const off = laneOffset(e.width, lane);
    out.x = e.a.x + e.dx * s + e.rx * off;
    out.z = e.a.z + e.dz * s + e.rz * off;
    return out;
  }

  // A* over intersections. Returns array of nodes.
  path(from, to) {
    if (!from || !to) return [];
    if (from === to) return [from];
    const open = [from];
    const came = new Map();
    const g = new Map([[from.id, 0]]);
    const f = new Map([[from.id, Math.hypot(from.x - to.x, from.z - to.z)]]);
    const closed = new Set();
    let iter = 0;
    while (open.length && iter++ < 3000) {
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (f.get(open[k].id) < f.get(open[bi].id)) bi = k;
      const cur = open.splice(bi, 1)[0];
      if (cur === to) {
        const out = [cur];
        let c = cur;
        while (came.has(c.id)) { c = came.get(c.id); out.unshift(c); }
        return out;
      }
      closed.add(cur.id);
      for (const e of cur.out) {
        const nb = e.b;
        if (closed.has(nb.id)) continue;
        const cost = g.get(cur.id) + e.len * (e.width >= 30 ? 0.7 : 1);
        if (cost < (g.has(nb.id) ? g.get(nb.id) : Infinity)) {
          came.set(nb.id, cur);
          g.set(nb.id, cost);
          f.set(nb.id, cost + Math.hypot(nb.x - to.x, nb.z - to.z) * 0.7);
          if (!open.includes(nb)) open.push(nb);
        }
      }
    }
    return [];
  }

  edgeBetween(a, b) { return a.out.find((e) => e.b === b) || null; }
}

return { LIGHT_PERIOD, RoadGraph };
})();

// ---- world/Terrain.js
const { buildTerrain, buildOcean } = (() => {
// Terrain heightfield mesh (beach, mountains, canyon rim) and animated ocean shader.


function buildTerrain() {
  const size = WORLD_HALF * 2, seg = 296;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  const sand = new THREE.Color(0xd6c296), wetSand = new THREE.Color(0xa99470), seabed = new THREE.Color(0x6f7d6a);
  const grass = new THREE.Color(0x7d8a4c), brush = new THREE.Color(0x5e6b37), dry = new THREE.Color(0xa59466);
  const rock = new THREE.Color(0x8b8378), city = new THREE.Color(0x77736a);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const inCity = x > CITY_MIN + 2 && x < CITY_MAX - 2 && z > CITY_MIN + 2 && z < CITY_MAX - 2;
    let h = inCity ? -0.12 : terrainHeight(x, z);
    p.setY(i, h);
    const n = fbm(x * 0.01, z * 0.01, 3);
    if (inCity) c.copy(city);
    else if (x < CITY_MIN && h < 3) {
      const sx = shoreX(z);
      if (x < sx - 6) c.copy(seabed).lerp(wetSand, clamp((x - (sx - 120)) / 120, 0, 1));
      else c.copy(wetSand).lerp(sand, clamp((x - sx + 6) / 30, 0, 1));
    } else {
      const hn = clamp(h / 260, 0, 1);
      c.copy(grass).lerp(brush, n).lerp(dry, clamp(hn * 1.6 - 0.2 + (n - 0.5), 0, 1)).lerp(rock, clamp((hn - 0.55) * 2.5, 0, 1));
    }
    const v = 0.9 + n * 0.2;
    col[i * 3] = c.r * v; col[i * 3 + 1] = c.g * v; col[i * 3 + 2] = c.b * v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  // rock on steep slopes
  const nrm = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const s = 1 - nrm.getY(i);
    if (s > 0.25 && p.getY(i) > 4) {
      const t = clamp((s - 0.25) * 3, 0, 0.85);
      col[i * 3] = lerp(col[i * 3], rock.r, t); col[i * 3 + 1] = lerp(col[i * 3 + 1], rock.g, t); col[i * 3 + 2] = lerp(col[i * 3 + 2], rock.b, t);
    }
  }
  const detail = detailNoiseTexture();
  detail.repeat.set(220, 220);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, roughness: 1 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

function buildOcean() {
  const geo = new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunCol: { value: new THREE.Color(1, 0.9, 0.7) },
      uHorizon: { value: new THREE.Color(0.7, 0.75, 0.8) },
      uZenith: { value: new THREE.Color(0.3, 0.5, 0.8) },
      uDeep: { value: new THREE.Color(0x0b3f5a) },
      uShallow: { value: new THREE.Color(0x2d8c9a) },
      uFogColor: { value: new THREE.Color() },
      uFogDensity: { value: 0.001 },
      uNight: { value: 0 },
      uRain: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uFogDensity, uNight, uRain;
      uniform vec3 uSunDir, uSunCol, uHorizon, uZenith, uDeep, uShallow, uFogColor;
      varying vec3 vW;
      vec2 wv(vec2 p, vec2 d, float f, float a, float s){ float ph = dot(p, d) * f + uTime * s; return d * cos(ph) * a * f; }
      float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 p = vW.xz;
        vec2 g = vec2(0.0);
        float amp = 1.0 + uRain * 0.8;
        g += wv(p, normalize(vec2(1.0, 0.3)), 0.045, 0.7 * amp, 0.9);
        g += wv(p, normalize(vec2(0.7, -0.6)), 0.11, 0.25 * amp, 1.6);
        g += wv(p, normalize(vec2(-0.2, 1.0)), 0.23, 0.1 * amp, 2.2);
        g += wv(p, normalize(vec2(0.9, 0.8)), 0.6, 0.03 * amp, 3.0);
        g += wv(p, normalize(vec2(-0.6, 0.4)), 1.4, 0.011 * amp, 4.1);
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 V = normalize(cameraPosition - vW);
        float fres = 0.03 + 0.97 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
        vec3 R = reflect(-V, n);
        vec3 sky = mix(uHorizon, uZenith, clamp(R.y * 1.6, 0.0, 1.0));
        float sx = -905.0 + 22.0 * sin(vW.z * 0.0071) + 9.0 * sin(vW.z * 0.023 + 1.3);
        float dt = clamp((sx - vW.x) / 220.0, 0.0, 1.0);
        vec3 water = mix(uShallow, uDeep, dt) * (1.0 - uNight * 0.75);
        vec3 col = mix(water, sky, fres * 0.85);
        float spec = pow(max(dot(R, uSunDir), 0.0), 260.0) * 4.0 + pow(max(dot(R, uSunDir), 0.0), 18.0) * 0.12;
        col += uSunCol * spec * (1.0 - uRain * 0.7);
        float edge = sx - vW.x + 1.5 * sin(uTime * 0.9 + vW.z * 0.05);
        float foamZone = 1.0 - smoothstep(0.0, 9.0, edge);
        float foamN = h21(floor(p * 2.0)) * 0.5 + 0.5 * sin(p.x * 0.7 + p.y * 0.3 + uTime * 2.0);
        float foam = foamZone * smoothstep(0.35, 0.75, foamN) * step(0.0, edge + 2.0);
        col = mix(col, vec3(0.92, 0.94, 0.95) * (1.0 - uNight * 0.8), foam * 0.7);
        float d = length(cameraPosition - vW);
        float fog = 1.0 - exp(-uFogDensity * uFogDensity * d * d);
        col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_LEVEL;
  mesh.name = 'ocean';
  return mesh;
}

return { buildTerrain, buildOcean };
})();

// ---- world/MeshBatch.js
const { MeshBatch } = (() => {
// Geometry batcher: accumulates boxes, quads and arbitrary geometries into a
// few merged BufferGeometries (one per material) so a whole city chunk draws
// in a handful of calls. Wall UVs are in world metres scaled per facade tile
// so window grids never stretch.


const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();
const WHITE = new THREE.Color(1, 1, 1);

class MeshBatch {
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

return { MeshBatch };
})();

// ---- world/Props.js
const { buildPropProtos, PropSet } = (() => {
// Street furniture and vegetation, drawn with per-chunk InstancedMeshes.


const C = (h) => new THREE.Color(h);

function buildPropProtos(lib) {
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

class PropSet {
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

return { buildPropProtos, PropSet };
})();

// ---- world/City.js
const { City } = (() => {
// Procedural city generator. Builds streets, sidewalks, every block's
// buildings (by district), landmarks and street furniture into chunked,
// merged meshes; registers colliders, parking spots, POIs and map data.


const CHUNK = 4; // cells per chunk side
const WHITE = new THREE.Color(1, 1, 1);
const C = (h) => new THREE.Color(h);
const tint = (rng, base, v = 0.12) => {
  const c = C(base);
  const k = 1 - v / 2 + rng.next() * v;
  return c.multiplyScalar(k);
};
const PASTELS = [0xf4e1c1, 0xf2d0c4, 0xd9e7f0, 0xe8eccd, 0xf6e7a8, 0xe0d4f0, 0xffffff, 0xd8cbb5, 0xbfe0d6];
const GLASS_STYLES = ['glassBlue', 'glassTeal', 'glassDark', 'glassGold'];

class City {
  constructor(game) {
    this.game = game;
    this.lib = game.lib;
    this.physics = game.physics;
    this.roads = game.roads;
    this.chunks = [];
    this.footprints = [];   // [x0,z0,x1,z1,kind]
    this.pois = [];         // {type,x,z,label}
    this.parking = [];      // {x,y,z,heading,kind}
    this.spots = {};        // named mission locations
    this.signals = [];      // {node, axis, mesh, index, color}
    this.animated = [];     // objects with update(dt,t)
    this.signMats = {};
    this.protos = buildPropProtos(this.lib);
    this.root = new THREE.Group();
    this.root.name = 'city';
    game.scene.add(this.root);
  }

  mat(key) {
    return this.lib.m[key] || this.signMats[key];
  }
  sign(key, text, opts, emissive = 0.9) {
    if (!this.signMats[key]) this.signMats[key] = this.lib.makeSign(text, opts, emissive);
    return key;
  }

  async build(progress) {
    const nch = Math.ceil(N_CELLS / CHUNK);
    const total = nch * nch;
    let k = 0;
    for (let cz = 0; cz < nch; cz++) {
      for (let cx = 0; cx < nch; cx++) {
        this.buildChunk(cx, cz);
        k++;
        progress && progress(k / total);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  }

  // ----------------------------------------------------------- chunks
  buildChunk(cx, cz) {
    const B = { batch: new MeshBatch(), detail: new MeshBatch(), props: new PropSet(), signalRefs: [] };
    const ci0 = cx * CHUNK, cj0 = cz * CHUNK;
    const ci1 = Math.min(N_CELLS, ci0 + CHUNK), cj1 = Math.min(N_CELLS, cj0 + CHUNK);
    for (let ci = ci0; ci < ci1; ci++) for (let cj = cj0; cj < cj1; cj++) this.buildCell(B, ci, cj);
    // roads owned by this chunk
    const li1 = cx === Math.ceil(N_CELLS / CHUNK) - 1 ? N_LINES : ci1;
    const lj1 = cz === Math.ceil(N_CELLS / CHUNK) - 1 ? N_LINES : cj1;
    for (let i = ci0; i < li1; i++) for (let j = cj0; j < cj1; j++) if (segExistsX(i, j)) this.roadSegX(B, i, j);
    for (let j = cj0; j < lj1; j++) for (let i = ci0; i < ci1; i++) if (segExistsZ(j, i)) this.roadSegZ(B, j, i);
    for (let i = ci0; i < li1; i++) for (let j = cj0; j < lj1; j++) if (nodeExists(i, j)) this.intersection(B, i, j);
    if (cx === 3 && cz === 3) this.buildAirport(B);

    const main = B.batch.build((k) => this.mat(k));
    const detail = B.detail.build((k) => this.mat(k), { castShadow: false });
    const props = B.props.build(this.protos);
    const group = new THREE.Group();
    group.add(main, detail, props.group);
    this.root.add(group);
    const x0 = lineX(ci0), x1 = lineX(ci1), z0 = lineZ(cj0), z1 = lineZ(cj1);
    const chunk = { group, main, detail, props: props.group, x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 };
    for (const ref of B.signalRefs) {
      ref.mesh = props.meshes.signalLamp;
      this.signals.push(ref);
    }
    this.chunks.push(chunk);
  }

  updateVisibility(camPos, viewDist) {
    for (const c of this.chunks) {
      const d = Math.hypot(camPos.x - c.x, camPos.z - c.z) - c.r;
      c.group.visible = d < viewDist;
      c.detail.visible = d < Math.min(380, viewDist);
      c.props.visible = d < Math.min(560, viewDist);
    }
  }

  // Traffic light lamp colours near the player.
  updateSignals(t, px, pz) {
    const dims = { r: C(0x2a0606), y: C(0x2a2006), g: C(0x062a0c) };
    const on = { r: C(0xff2a1a).multiplyScalar(3), y: C(0xffb400).multiplyScalar(3), g: C(0x1aff5a).multiplyScalar(3) };
    const dirty = new Set();
    for (const s of this.signals) {
      if (!s.mesh) continue;
      if (Math.abs(s.node.x - px) > 450 || Math.abs(s.node.z - pz) > 450) continue;
      const st = this.roads.light(s.node, s.axis, t);
      const want = st === s.color;
      if (s.state === want) continue;
      s.state = want;
      s.mesh.setColorAt(s.index, want ? on[s.color] : dims[s.color]);
      dirty.add(s.mesh);
    }
    for (const m of dirty) m.instanceColor.needsUpdate = true;
  }

  // ----------------------------------------------------------- roads
  roadSegX(B, i, j) {
    const w = roadWidthX(i), x = lineX(i);
    const z0 = lineZ(j) + roadWidthZ(j) / 2, z1 = lineZ(j + 1) - roadWidthZ(j + 1) / 2;
    const key = 'road' + w;
    // u across width (x), v along length (z)
    B.batch.quad(key, [[x - w / 2, 0.02, z1], [x + w / 2, 0.02, z1], [x + w / 2, 0.02, z0], [x - w / 2, 0.02, z0]], [0, 1, 0],
      [[0, z1 / 24], [1, z1 / 24], [1, z0 / 24], [0, z0 / 24]]);
    this.streetFurniture(B, 'NS', x, w, z0, z1);
  }
  roadSegZ(B, j, i) {
    const w = roadWidthZ(j), z = lineZ(j);
    const x0 = lineX(i) + roadWidthX(i) / 2, x1 = lineX(i + 1) - roadWidthX(i + 1) / 2;
    const key = 'road' + w;
    B.batch.quad(key, [[x0, 0.02, z + w / 2], [x1, 0.02, z + w / 2], [x1, 0.02, z - w / 2], [x0, 0.02, z - w / 2]], [0, 1, 0],
      [[1, x0 / 24], [1, x1 / 24], [0, x1 / 24], [0, x0 / 24]]);
    this.streetFurniture(B, 'EW', z, w, x0, x1);
  }
  streetFurniture(B, axis, c, w, a0, a1) {
    // street lamps on both sides, arms over the road
    for (let s = a0 + 10; s < a1 - 6; s += 30) {
      for (const side of [-1, 1]) {
        const off = c + side * (w / 2 + 0.9);
        let x, z, yaw;
        if (axis === 'NS') { x = off; z = s; yaw = side > 0 ? Math.PI : 0; }
        else { x = s; z = off; yaw = side > 0 ? Math.PI / 2 : -Math.PI / 2; }
        B.props.add('lampPole', x, LOT_Y, z, yaw);
        B.props.add('lampHead', x, LOT_Y, z, yaw);
        B.props.add('lightPool', x, 0, z, yaw);
        this.physics.addBox(x - 0.2, 0, z - 0.2, x + 0.2, 8, z + 0.2, 'prop');
      }
    }
  }
  intersection(B, i, j) {
    const x = lineX(i), z = lineZ(j), wx = roadWidthX(i), wz = roadWidthZ(j);
    B.batch.flat('asphalt', x - wx / 2, z - wz / 2, x + wx / 2, z + wz / 2, 0.02, 8);
    const node = this.roads.node(i, j);
    const arms = [
      { ok: segExistsX(i, j), axis: 'NS', d: [0, -1] }, // road going north
      { ok: segExistsX(i, j - 1), axis: 'NS', d: [0, 1] },
      { ok: segExistsZ(j, i), axis: 'EW', d: [1, 0] },
      { ok: segExistsZ(j, i - 1), axis: 'EW', d: [-1, 0] },
    ];
    // which arms exist: segExistsX(i,j) means road south of node (towards j+1)
    arms[0].ok = segExistsX(i, j - 1); arms[0].d = [0, -1];
    arms[1].ok = segExistsX(i, j); arms[1].d = [0, 1];
    arms[2].ok = segExistsZ(j, i); arms[2].d = [1, 0];
    arms[3].ok = segExistsZ(j, i - 1); arms[3].d = [-1, 0];
    const count = arms.filter((a) => a.ok).length;
    for (const a of arms) {
      if (!a.ok) continue;
      const [dx, dz] = a.d;
      const along = a.axis === 'NS' ? wz / 2 : wx / 2;   // distance from node centre to edge of box
      const width = a.axis === 'NS' ? wx : wz;           // width of this arm's road
      if (count >= 3) {
        // zebra crossing
        for (let k = -width / 2 + 1; k < width / 2 - 0.5; k += 1.2) {
          const cx0 = x + dx * (along + 0.6), cz0 = z + dz * (along + 0.6);
          const cx1 = x + dx * (along + 3.6), cz1 = z + dz * (along + 3.6);
          if (a.axis === 'NS') B.batch.flat('marking', x + k, Math.min(cz0, cz1), x + k + 0.6, Math.max(cz0, cz1), 0.035, 4);
          else B.batch.flat('marking', Math.min(cx0, cx1), z + k, Math.max(cx0, cx1), z + k + 0.6, 0.035, 4);
        }
        // stop line on the inbound (right-hand) half. Inbound traffic travels -d; its right side is r(-d)
        const rx = dz, rz = -dx; // right of -d = (-(-dz), -dx) => (dz, -dx)
        const sx = x + dx * (along + 4.2), sz = z + dz * (along + 4.2);
        if (a.axis === 'NS') {
          const xa = x, xb = x + rx * (width / 2 - 0.4);
          B.batch.flat('marking', Math.min(xa, xb), sz - 0.25, Math.max(xa, xb), sz + 0.25, 0.035, 4);
        } else {
          const za = z, zb = z + rz * (width / 2 - 0.4);
          B.batch.flat('marking', sx - 0.25, Math.min(za, zb), sx + 0.25, Math.max(za, zb), 0.035, 4);
        }
        // traffic signal on the near-right corner for inbound traffic (travel direction -d)
        const tdx = -dx, tdz = -dz;            // travel direction
        const trx = -tdz, trz = tdx;           // right of travel
        const crossHalf = a.axis === 'NS' ? wz / 2 : wx / 2;
        const px = x - tdx * (crossHalf + 1.6) + trx * (width / 2 + 1.0);
        const pz = z - tdz * (crossHalf + 1.6) + trz * (width / 2 + 1.0);
        // local +X (arm) must point to the road centre: -right. local +Z = travel dir.
        const yaw = Math.atan2(tdx, tdz);
        B.props.add('signal', px, LOT_Y, pz, yaw);
        this.physics.addBox(px - 0.2, 0, pz - 0.2, px + 0.2, 6.4, pz + 0.2, 'prop');
        const cy = Math.cos(yaw), sy = Math.sin(yaw);
        const lamp = (ly, color) => {
          const lx = 4.82, lz = -0.22;
          const wx2 = px + lx * cy + lz * sy, wz2 = pz - lx * sy + lz * cy;
          const idx = B.props.add('signalLamp', wx2, LOT_Y + ly, wz2, 0, 1, C(0x222222));
          B.signalRefs.push({ node, axis: a.axis, index: idx, color, state: null });
        };
        lamp(5.75, 'r'); lamp(5.3, 'y'); lamp(4.85, 'g');
      }
    }
  }

  // ----------------------------------------------------------- blocks
  buildCell(B, ci, cj) {
    const r = lotRect(ci, cj);
    const t = cellType(ci, cj);
    const rng = new RNG(ci * 7919 + cj * 131 + 17);
    if (t === 'airport') {
      B.batch.flat('grass', r.x0 - 1, r.z0 - 1, r.x1 + 1, r.z1 + 1, LOT_Y, 6, C(0xc9c49a));
      this.extendAirportSlab(B, ci, cj, r);
      return;
    }
    // raised lot slab with sidewalk material, curbs on the sides
    B.batch.box('sidewalk', r.x0, 0, r.z0, r.x1, LOT_Y, r.z1, { su: 4, sv: 1, top: 'sidewalk', topScale: 4, color: C(0xe6e2da) });
    const inner = { x0: r.x0 + 4, z0: r.z0 + 4, x1: r.x1 - 4, z1: r.z1 - 4 };
    const district = cellDistrict(ci, cj);
    const palms = ['beachfront', 'hills', 'residential', 'suburbs', 'midtown'].includes(district) || t === 'park';
    this.lotEdgeProps(B, r, rng, palms, district);
    const fn = this['cell_' + t];
    if (fn) fn.call(this, B, inner, rng, ci, cj);
    else this.cell_midtown(B, inner, rng, ci, cj);
  }

  lotEdgeProps(B, r, rng, palms, district) {
    const edges = [
      [r.x0 + 1.4, r.z0 + 8, r.x0 + 1.4, r.z1 - 8],
      [r.x1 - 1.4, r.z0 + 8, r.x1 - 1.4, r.z1 - 8],
      [r.x0 + 8, r.z0 + 1.4, r.x1 - 8, r.z0 + 1.4],
      [r.x0 + 8, r.z1 - 1.4, r.x1 - 8, r.z1 - 1.4],
    ];
    for (const [ax, az, bx, bz] of edges) {
      const len = Math.hypot(bx - ax, bz - az);
      for (let s = 15; s < len - 4; s += 30) {
        const x = ax + ((bx - ax) * s) / len, z = az + ((bz - az) * s) / len;
        if (palms && rng.chance(0.8)) {
          B.props.add('palmTrunk', x, LOT_Y, z, rng.range(0, 6.28), rng.range(0.8, 1.25));
          B.props.items.get('palmTrunk');
          const last = B.props.items.get('palmTrunk').at(-1);
          B.props.add('palmCrown', x, LOT_Y, z, last.yaw, last.scale);
          this.physics.addBox(x - 0.3, 0, z - 0.3, x + 0.3, 8, z + 0.3, 'prop');
        } else if (!palms && district !== 'industrial' && rng.chance(0.5)) {
          B.props.add('treeTrunk', x, LOT_Y, z, rng.range(0, 6.28), rng.range(0.8, 1.1));
          B.props.add('treeCrown', x, LOT_Y, z, B.props.items.get('treeTrunk').at(-1).yaw, B.props.items.get('treeTrunk').at(-1).scale);
          this.physics.addBox(x - 0.3, 0, z - 0.3, x + 0.3, 6, z + 0.3, 'prop');
        }
        if (rng.chance(0.12)) B.props.add('hydrant', x + 3, LOT_Y, z + 3, 0);
        if (rng.chance(0.1)) B.props.add('bin', x - 3, LOT_Y, z - 3, 0);
        if (rng.chance(0.1)) B.props.add('bench', x + 5, LOT_Y, z, ax === bx ? Math.PI / 2 : 0);
      }
    }
  }

  // Basic building box with facade, roof and collider.
  bld(B, x0, z0, x1, z1, y0, h, style, color = WHITE, o = {}) {
    const st = FACADE_STYLES[style];
    B.batch.box('facade_' + style, x0, y0, z0, x1, y0 + h, z1, {
      su: st.tileW, sv: st.tileH, color, bottomShade: o.shade ?? 0.75,
      top: o.roof === false ? false : o.roof || 'roof', topScale: 8, topColor: o.roofColor || C(0x9a958c),
    });
    if (o.collide !== false) this.physics.addBox(x0, y0 - 1, z0, x1, y0 + h, z1, 'building');
    if (o.parapet) {
      const p = 0.5, yh = y0 + h;
      const pc = C(0xb8b2a6);
      B.detail.box('concrete', x0, yh, z0, x1, yh + 1, z0 + p, { color: pc });
      B.detail.box('concrete', x0, yh, z1 - p, x1, yh + 1, z1, { color: pc });
      B.detail.box('concrete', x0, yh, z0, x0 + p, yh + 1, z1, { color: pc });
      B.detail.box('concrete', x1 - p, yh, z0, x1, yh + 1, z1, { color: pc });
    }
    if (o.footprint !== false) this.footprints.push([x0, z0, x1, z1, o.kind || 'b', y0 + h]);
  }

  rooftop(B, x0, z0, x1, z1, y, rng, n = 3) {
    for (let k = 0; k < n; k++) {
      const w = rng.range(2, 5), d = rng.range(2, 5);
      const x = rng.range(x0 + 1, Math.max(x0 + 1.1, x1 - w - 1)), z = rng.range(z0 + 1, Math.max(z0 + 1.1, z1 - d - 1));
      B.detail.box('metal', x, y, z, x + w, y + rng.range(1, 2.5), z + d, { color: C(0xa7aaad) });
    }
    if (rng.chance(0.3)) {
      const g = new THREE.CylinderGeometry(1.6, 1.6, 3.5, 10).translate(0, 1.75 + 1.5, 0);
      const m = new THREE.Matrix4().makeTranslation((x0 + x1) / 2 + rng.range(-3, 3), y, (z0 + z1) / 2 + rng.range(-3, 3));
      B.detail.geometry('metal', g, m, C(0x8b6b4a));
    }
  }

  tower(B, x0, z0, x1, z1, h, rng, style, opts = {}) {
    const color = tint(rng, 0xffffff, 0.18);
    let y = LOT_Y;
    if (opts.lobby !== false) {
      this.bld(B, x0 - 0.3, z0 - 0.3, x1 + 0.3, z1 + 0.3, y, 5, 'storefront', WHITE, { roof: false, collide: true, footprint: false });
      y += 5;
    }
    const w = x1 - x0, d = z1 - z0;
    if (h > 110) {
      const t1 = h * rng.range(0.55, 0.7), t2 = h * rng.range(0.82, 0.9);
      const i1 = Math.min(w, d) * 0.11, i2 = Math.min(w, d) * 0.24;
      this.bld(B, x0, z0, x1, z1, y, t1 - y, style, color, { parapet: true, kind: 'tower' });
      this.bld(B, x0 + i1, z0 + i1, x1 - i1, z1 - i1, t1, t2 - t1, style, color, { parapet: true, footprint: false });
      this.bld(B, x0 + i2, z0 + i2, x1 - i2, z1 - i2, t2, h - t2, style, color, { footprint: false });
      this.crown(B, x0 + i2, z0 + i2, x1 - i2, z1 - i2, h, rng, opts);
    } else {
      this.bld(B, x0, z0, x1, z1, y, h - y, style, color, { parapet: true, kind: 'tower' });
      this.crown(B, x0, z0, x1, z1, h, rng, opts);
    }
  }
  crown(B, x0, z0, x1, z1, h, rng, opts) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (opts.helipad || rng.chance(0.25)) {
      const s = Math.min(x1 - x0, z1 - z0) * 0.7;
      B.detail.flat(this.sign('helipad', 'H', { bg: '#3d4146', fg: '#f5c400', border: '#f5c400', w: 256, h: 256, size: 170 }, 0.3),
        cx - s / 2, cz - s / 2, cx + s / 2, cz + s / 2, h + 0.06, s);
      if (opts.helipad) this.spots[opts.helipad] = { x: cx, y: h, z: cz };
    } else if (rng.chance(0.5)) {
      const ah = rng.range(10, 30);
      const g = new THREE.CylinderGeometry(0.25, 0.6, ah, 6).translate(0, ah / 2, 0);
      B.detail.geometry('metal', g, new THREE.Matrix4().makeTranslation(cx, h, cz), C(0xcfcfcf));
      B.detail.box('neon', cx - 0.3, h + ah, cz - 0.3, cx + 0.3, h + ah + 0.6, cz + 0.3, { color: C(0xff2020) });
    } else this.rooftop(B, x0, z0, x1, z1, h, rng, 4);
    if (rng.chance(0.18) && !opts.noBillboard) {
      const ad = rng.pick(AD_COPY);
      const key = this.sign('ad:' + ad.text, ad.text, { gradient: ad.gradient, sub: ad.sub, w: 512, h: 256 }, 1.2);
      const w = Math.min(16, (x1 - x0) * 0.8);
      B.detail.quad(key, [[cx - w / 2, h + 2, z1 - 1], [cx + w / 2, h + 2, z1 - 1], [cx + w / 2, h + 2 + w / 2, z1 - 1], [cx - w / 2, h + 2 + w / 2, z1 - 1]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      B.detail.box('metal', cx - w / 2, h, z1 - 1.3, cx + w / 2, h + 2, z1 - 1.1, { color: C(0x555555) });
    }
  }

  signQuad(B, key, cx, y0, cz, w, h, f) {
    const hw = w / 2;
    let p, n;
    if (f === '+z') { p = [[cx - hw, y0, cz], [cx + hw, y0, cz], [cx + hw, y0 + h, cz], [cx - hw, y0 + h, cz]]; n = [0, 0, 1]; }
    else if (f === '-z') { p = [[cx + hw, y0, cz], [cx - hw, y0, cz], [cx - hw, y0 + h, cz], [cx + hw, y0 + h, cz]]; n = [0, 0, -1]; }
    else if (f === '+x') { p = [[cx, y0, cz + hw], [cx, y0, cz - hw], [cx, y0 + h, cz - hw], [cx, y0 + h, cz + hw]]; n = [1, 0, 0]; }
    else { p = [[cx, y0, cz - hw], [cx, y0, cz + hw], [cx, y0 + h, cz + hw], [cx, y0 + h, cz - hw]]; n = [-1, 0, 0]; }
    B.detail.quad(key, p, n, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }

  ground(B, r, key, scale = 4, color = WHITE) {
    B.batch.flat(key, r.x0, r.z0, r.x1, r.z1, LOT_Y + 0.012, scale, color);
  }
  tree(B, x, z, rng, kind = null) {
    const k = kind || (rng.chance(0.5) ? 'palm' : 'tree');
    const yaw = rng.range(0, 6.28), s = rng.range(0.8, 1.2);
    if (k === 'palm') { B.props.add('palmTrunk', x, LOT_Y, z, yaw, s); B.props.add('palmCrown', x, LOT_Y, z, yaw, s); }
    else { B.props.add('treeTrunk', x, LOT_Y, z, yaw, s); B.props.add('treeCrown', x, LOT_Y, z, yaw, s); }
    this.physics.addBox(x - 0.3, 0, z - 0.3, x + 0.3, 6, z + 0.3, 'prop');
  }
  park(B, x, z, heading, kind = 'any') { this.parking.push({ x, y: LOT_Y, z, heading, kind }); }
  poi(type, x, z, label) { this.pois.push({ type, x, z, label }); }

  splitLot(r, rng, minSize = 26) {
    const out = [];
    const rec = (x0, z0, x1, z1, depth) => {
      const w = x1 - x0, d = z1 - z0;
      if (depth > 2 || (w < minSize * 2 && d < minSize * 2) || (depth > 0 && rng.chance(0.25))) { out.push({ x0, z0, x1, z1 }); return; }
      if (w > d) { const m = x0 + w * rng.range(0.4, 0.6); rec(x0, z0, m - 2, z1, depth + 1); rec(m + 2, z0, x1, z1, depth + 1); }
      else { const m = z0 + d * rng.range(0.4, 0.6); rec(x0, z0, x1, m - 2, depth + 1); rec(x0, m + 2, x1, z1, depth + 1); }
    };
    rec(r.x0, r.z0, r.x1, r.z1, 0);
    return out;
  }

  // ---- district builders
  cell_downtown(B, r, rng, ci, cj) {
    const [cx, cz] = cellCenter(ci, cj);
    const dd = Math.hypot(cx - 192, cz - 96);
    const hmax = 70 + 210 * clamp(1 - dd / 300, 0, 1);
    this.ground(B, r, 'sidewalk', 4, C(0xd8d2c6));
    const parts = this.splitLot(r, rng, 22);
    for (const p of parts) {
      const m = 2;
      const h = rng.range(hmax * 0.45, hmax);
      this.tower(B, p.x0 + m, p.z0 + m, p.x1 - m, p.z1 - m, h, rng, rng.pick(GLASS_STYLES.concat(['concrete'])));
    }
  }
  cell_midtown(B, r, rng) {
    this.ground(B, r, 'sidewalk', 4, C(0xd8d2c6));
    const parts = this.splitLot(r, rng, 18);
    for (const p of parts) {
      const m = 1.5;
      const h = rng.range(14, 55);
      const style = rng.pick(['concrete', 'brick', 'stucco', 'glassBlue', 'brick', 'concrete']);
      const col = style === 'stucco' ? C(rng.pick(PASTELS)) : tint(rng, 0xffffff, 0.2);
      this.bld(B, p.x0 + m - 0.3, p.z0 + m - 0.3, p.x1 - m + 0.3, p.z1 - m + 0.3, LOT_Y, 4.5, 'storefront', WHITE, { roof: false, footprint: false });
      this.bld(B, p.x0 + m, p.z0 + m, p.x1 - m, p.z1 - m, LOT_Y + 4.5, h, style, col, { parapet: true, kind: 'mid' });
      this.rooftop(B, p.x0 + m, p.z0 + m, p.x1 - m, p.z1 - m, LOT_Y + 4.5 + h, rng, 2);
      if (rng.chance(0.15)) this.crown(B, p.x0 + m, p.z0 + m, p.x1 - m, p.z1 - m, LOT_Y + 4.5 + h, rng, {});
    }
  }
  cell_beachfront(B, r, rng) {
    this.ground(B, r, 'sidewalk', 4, C(0xe8dcc6));
    const parts = this.splitLot(r, rng, 20);
    for (const p of parts) {
      const m = 2, h = rng.range(7, 22);
      this.bld(B, p.x0 + m - 0.3, p.z0 + m - 0.3, p.x1 - m + 0.3, p.z1 - m + 0.3, LOT_Y, 4.5, 'storefront', WHITE, { roof: false, footprint: false });
      this.bld(B, p.x0 + m, p.z0 + m, p.x1 - m, p.z1 - m, LOT_Y + 4.5, h, 'stucco', C(rng.pick(PASTELS)), { parapet: true, kind: 'mid' });
      this.tree(B, p.x0 + 1, p.z0 + 1, rng, 'palm');
    }
  }
  cell_residential(B, r, rng, ci, cj, big = false) {
    this.ground(B, r, 'grass', 6, C(0xd5e0b8));
    const n = big ? 2 : 3;
    const w = (r.x1 - r.x0) / n, d = (r.z1 - r.z0) / n;
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        const x0 = r.x0 + a * w, z0 = r.z0 + b * d;
        if (!big && rng.chance(0.18) && a === 1) {
          // small apartment block
          this.bld(B, x0 + 3, z0 + 3, x0 + w - 3, z0 + d - 3, LOT_Y, rng.int(2, 4) * 3.5, 'stucco', C(rng.pick(PASTELS)), { parapet: true, kind: 'house' });
          continue;
        }
        const hw = rng.range(9, Math.min(15, w - 7)), hd = rng.range(8, Math.min(13, d - 8));
        const hx = x0 + (w - hw) / 2, hz = z0 + 3;
        const floors = rng.chance(0.4) ? 2 : 1;
        const h = floors * 3.2;
        const col = C(rng.pick(PASTELS));
        this.bld(B, hx, hz, hx + hw, hz + hd, LOT_Y, h, 'house', col, { roof: false, kind: 'house' });
        B.batch.gable('roofTile', hx, LOT_Y + h, hz, hx + hw, hz + hd, rng.range(1.8, 3), hw > hd, tint(rng, 0xffffff, 0.3));
        // driveway + parked car slot
        const dx = hx + hw + 0.5 < x0 + w - 3.5 ? hx + hw + 0.5 : hx - 3.5;
        B.batch.flat('asphalt', dx, hz, dx + 3, z0 + d, LOT_Y + 0.02, 4, C(0x9a9a9a));
        if (rng.chance(0.5)) this.park(B, dx + 1.5, z0 + d - 4, 0, 'house');
        this.tree(B, x0 + rng.range(2, w - 2), z0 + d - 2.5, rng);
        if (rng.chance(0.3)) B.props.add('bush', hx - 1, LOT_Y, hz + hd + 1.5, 0, rng.range(0.8, 1.3));
      }
    }
  }
  cell_suburbs(B, r, rng, ci, cj) { this.cell_residential(B, r, rng, ci, cj, true); }
  cell_hills(B, r, rng) {
    this.ground(B, r, 'grass', 6, C(0xc9d6a4));
    const w = (r.x1 - r.x0) / 2, d = (r.z1 - r.z0) / 2;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) this.mansion(B, r.x0 + a * w, r.z0 + b * d, w, d, rng);
  }
  mansion(B, x0, z0, w, d, rng, special = false) {
    const mw = Math.min(26, w - 8), md = Math.min(16, d - 12);
    const mx = x0 + (w - mw) / 2, mz = z0 + 4;
    this.bld(B, mx, mz, mx + mw, mz + md, LOT_Y, 3.6, 'stucco', C(0xf7f4ee), { kind: 'house', roofColor: C(0xd8d4cc) });
    this.bld(B, mx + 4, mz + 2, mx + mw - 2, mz + md - 1, LOT_Y + 3.6, 3.4, 'glassDark', WHITE, { kind: 'house', footprint: false, roofColor: C(0xd8d4cc) });
    B.detail.box('white', mx - 1, LOT_Y + 3.6, mz - 1, mx + mw + 1, LOT_Y + 3.9, mz + md + 1, { color: C(0xffffff) });
    const px = mx + 2, pz = mz + md + 2;
    B.batch.box('concrete', px - 1, LOT_Y, pz - 1, px + 13, LOT_Y + 0.1, pz + 7, { color: C(0xe8e4dc) });
    B.batch.flat('pool', px, pz, px + 12, pz + 6, LOT_Y + 0.11, 4);
    this.tree(B, mx - 3, mz + 3, rng, 'palm');
    this.tree(B, mx + mw + 3, mz + 3, rng, 'palm');
    B.batch.flat('asphalt', mx + mw - 4, mz + md, mx + mw, z0 + d, LOT_Y + 0.02, 4, C(0xb0b0b0));
    if (!special) this.park(B, mx + mw - 2, z0 + d - 5, 0, 'mansion');
  }
  cell_industrial(B, r, rng) {
    this.ground(B, r, 'asphalt', 8, C(0xb5b5b5));
    const parts = this.splitLot(r, rng, 28);
    for (const p of parts) {
      const m = 3;
      if (rng.chance(0.25)) { this.containers(B, p, rng); continue; }
      const h = rng.range(9, 15);
      this.bld(B, p.x0 + m, p.z0 + m, p.x1 - m, p.z1 - m, LOT_Y, h, 'industrial', tint(rng, 0xffffff, 0.25), { kind: 'ind', roofColor: C(0x8e9296) });
      this.rooftop(B, p.x0 + m, p.z0 + m, p.x1 - m, p.z1 - m, LOT_Y + h, rng, 3);
      if (rng.chance(0.4)) {
        const tx = p.x1 - 2, tz = p.z0 + 2;
        const th = rng.range(10, 18);
        B.detail.geometry('metal', new THREE.CylinderGeometry(3, 3, th, 14).translate(0, th / 2, 0), new THREE.Matrix4().makeTranslation(tx - 3, LOT_Y, tz + 3), C(0xd0d3d6));
        this.physics.addBox(tx - 6, 0, tz, tx, th, tz + 6, 'building');
      }
      this.park(B, p.x0 + m + 3, p.z1 + 1, Math.PI / 2, 'industrial');
    }
  }
  containers(B, p, rng) {
    const cols = [0xb03a2e, 0x1f618d, 0x117a65, 0xd68910, 0x7d3c98, 0x566573, 0xcb4335];
    for (let x = p.x0 + 2; x < p.x1 - 13; x += 14) {
      for (let z = p.z0 + 2; z < p.z1 - 3; z += 3.2) {
        const stack = rng.int(1, 3);
        for (let s = 0; s < stack; s++) {
          B.batch.box('container', x, LOT_Y + s * 2.6, z, x + 12, LOT_Y + (s + 1) * 2.6, z + 2.5, { su: 2.4, sv: 2.6, color: C(rng.pick(cols)), top: 'container', topScale: 2.4 });
        }
        this.physics.addBox(x, 0, z, x + 12, LOT_Y + stack * 2.6, z + 2.5, 'building');
      }
    }
    this.footprints.push([p.x0, p.z0, p.x1, p.z1, 'ind', 6]);
  }
  cell_park(B, r, rng) {
    this.ground(B, r, 'grass', 6);
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    B.batch.flat('sidewalk', cx - 2, r.z0, cx + 2, r.z1, LOT_Y + 0.02, 4, C(0xe0d6c0));
    B.batch.flat('sidewalk', r.x0, cz - 2, r.x1, cz + 2, LOT_Y + 0.02, 4, C(0xe0d6c0));
    // fountain
    B.batch.geometry('concrete', new THREE.CylinderGeometry(6, 6.4, 0.8, 24).translate(0, 0.4, 0), new THREE.Matrix4().makeTranslation(cx, LOT_Y, cz), C(0xd6d0c4));
    B.batch.geometry('pool', new THREE.CircleGeometry(5.5, 24).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(cx, LOT_Y + 0.75, cz));
    B.batch.geometry('concrete', new THREE.CylinderGeometry(0.6, 0.9, 2.5, 10).translate(0, 1.25, 0), new THREE.Matrix4().makeTranslation(cx, LOT_Y, cz), C(0xd6d0c4));
    this.physics.addBox(cx - 6, 0, cz - 6, cx + 6, LOT_Y + 0.8, cz + 6, 'building');
    for (let k = 0; k < 26; k++) {
      const x = rng.range(r.x0 + 2, r.x1 - 2), z = rng.range(r.z0 + 2, r.z1 - 2);
      if (Math.abs(x - cx) < 4 || Math.abs(z - cz) < 4 || Math.hypot(x - cx, z - cz) < 10) continue;
      this.tree(B, x, z, rng, rng.chance(0.3) ? 'palm' : 'tree');
    }
    for (let k = 0; k < 6; k++) B.props.add('bench', cx + (k % 2 ? 4 : -4), LOT_Y, r.z0 + 8 + k * 9, Math.PI / 2);
    this.poi('park', cx, cz, 'Park');
  }

  // ---- special lots
  cell_lenaTower(B, r, rng) {
    this.ground(B, r, 'sidewalk', 4, C(0xe8e0d0));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.tower(B, cx - 18, cz - 22, cx + 18, cz + 14, 232, rng, 'glassGold', { helipad: 'lenaRoof', noBillboard: true });
    const key = this.sign('vasquez', 'VASQUEZ HOLDINGS', { bg: '#1a1208', fg: '#f2c46d', w: 1024, h: 128 }, 1.4);
    B.detail.quad(key, [[cx - 12, 6, cz + 14.4], [cx + 12, 6, cz + 14.4], [cx + 12, 9, cz + 14.4], [cx - 12, 9, cz + 14.4]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    this.spots.lena = { x: cx, z: cz + 22, heading: Math.PI };
    this.poi('lena', cx, cz + 22, 'Vasquez Holdings');
  }
  cell_bank(B, r, rng) {
    this.ground(B, r, 'sidewalk', 4, C(0xe8e0d0));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, cx - 26, cz - 20, cx + 26, cz + 14, LOT_Y, 16, 'stucco', C(0xe6d3ad), { parapet: true });
    for (let k = 0; k < 8; k++) {
      const x = cx - 21 + k * 6;
      B.batch.geometry('concrete', new THREE.CylinderGeometry(0.8, 0.9, 13, 12).translate(0, 6.5, 0), new THREE.Matrix4().makeTranslation(x, LOT_Y, cz + 17), C(0xf0e6d2));
      this.physics.addBox(x - 0.8, 0, cz + 16.2, x + 0.8, 14, cz + 17.8, 'prop');
    }
    B.batch.box('concrete', cx - 25, LOT_Y + 13, cz + 14, cx + 25, LOT_Y + 16, cz + 19, { color: C(0xf0e6d2) });
    B.batch.box('concrete', cx - 25, LOT_Y, cz + 14, cx + 25, LOT_Y + 0.6, cz + 20, { color: C(0xd8cdb8) });
    const key = this.sign('bank', 'SOLANA SAVINGS & TRUST', { bg: '#e6d3ad', fg: '#3a2d16', w: 1024, h: 128 }, 0.4);
    B.detail.quad(key, [[cx - 18, LOT_Y + 13.6, cz + 19.05], [cx + 18, LOT_Y + 13.6, cz + 19.05], [cx + 18, LOT_Y + 15.6, cz + 19.05], [cx - 18, LOT_Y + 15.6, cz + 19.05]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    this.spots.bank = { x: cx, z: cz + 24 };
    this.spots.vault = { x: cx, z: cz + 21 };
    this.poi('bank', cx, cz + 22, 'Solana Savings & Trust');
  }
  cell_hospital(B, r, rng) {
    this.ground(B, r, 'sidewalk', 4, C(0xe2e2e2));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, cx - 24, cz - 26, cx + 10, cz + 6, LOT_Y, 30, 'concrete', C(0xf4f4f4), { parapet: true });
    this.bld(B, cx + 10, cz - 20, cx + 30, cz + 6, LOT_Y, 12, 'glassBlue', WHITE, { parapet: true });
    this.crown(B, cx - 24, cz - 26, cx + 10, cz + 6, LOT_Y + 30, rng, { helipad: 'hospitalRoof', noBillboard: true });
    const key = this.sign('hospital', 'ST. AURELIA MEDICAL CENTER', { bg: '#ffffff', fg: '#c0392b', w: 1024, h: 128 }, 1.2);
    B.detail.quad(key, [[cx - 15, LOT_Y + 24, cz + 6.05], [cx + 5, LOT_Y + 24, cz + 6.05], [cx + 5, LOT_Y + 27, cz + 6.05], [cx - 15, LOT_Y + 27, cz + 6.05]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    const cross = this.sign('redcross', '+', { bg: '#ffffff', fg: '#d0021b', w: 256, h: 256, size: 260 }, 1.5);
    B.detail.quad(cross, [[cx + 12, LOT_Y + 6, cz + 6.05], [cx + 18, LOT_Y + 6, cz + 6.05], [cx + 18, LOT_Y + 12, cz + 6.05], [cx + 12, LOT_Y + 12, cz + 6.05]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    this.spots.hospital = { x: cx - 5, z: cz + 14, heading: 0 };
    this.poi('hospital', cx, cz + 10, 'St. Aurelia Medical');
  }
  cell_police(B, r, rng) {
    this.ground(B, r, 'parking', 12);
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, cx - 28, cz - 28, cx + 8, cz - 2, LOT_Y, 14, 'concrete', C(0xd7dde6), { parapet: true });
    this.bld(B, cx - 28, cz - 28, cx - 12, cz - 2, LOT_Y + 14, 6, 'glassDark', WHITE, { footprint: false });
    const key = this.sign('police', 'POLICE', { bg: '#0b2a6f', fg: '#ffffff', w: 512, h: 128 }, 1.4);
    B.detail.quad(key, [[cx - 20, LOT_Y + 9, cz - 1.95], [cx - 4, LOT_Y + 9, cz - 1.95], [cx - 4, LOT_Y + 12.5, cz - 1.95], [cx - 20, LOT_Y + 12.5, cz - 1.95]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (let k = 0; k < 6; k++) this.park(B, cx - 24 + k * 6, cz + 22, 0, 'police');
    this.spots.police = { x: cx - 10, z: cz + 6, heading: 0 };
    this.poi('police', cx - 10, cz, 'Port Solana PD');
  }
  cell_mall(B, r, rng) {
    this.ground(B, r, 'parking', 12);
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, r.x0 + 2, r.z0 + 2, r.x1 - 2, cz - 4, LOT_Y, 5, 'storefront', WHITE, { roof: false, footprint: false });
    this.bld(B, r.x0 + 3, r.z0 + 3, r.x1 - 3, cz - 5, LOT_Y + 5, 9, 'concrete', C(0xf1e9da), { parapet: true });
    const key = this.sign('mall', 'BAYSIDE GALLERIA', { gradient: ['#ff7e5f', '#feb47b'], fg: '#fff', w: 1024, h: 160 }, 1.4);
    B.detail.quad(key, [[cx - 14, LOT_Y + 9.5, cz - 4.9], [cx + 14, LOT_Y + 9.5, cz - 4.9], [cx + 14, LOT_Y + 13.5, cz - 4.9], [cx - 14, LOT_Y + 13.5, cz - 4.9]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (let x = r.x0 + 6; x < r.x1 - 4; x += 3) { if (rng.chance(0.5)) this.park(B, x, cz + 8, 0, 'mall'); if (rng.chance(0.5)) this.park(B, x, cz + 22, Math.PI, 'mall'); }
    this.poi('shop', cx, cz, 'Bayside Galleria');
  }
  cell_garage(B, r, rng) {
    this.ground(B, r, 'asphalt', 8, C(0xb0b0b0));
    const gx = (r.x0 + r.x1) / 2, gz = (r.z0 + r.z1) / 2;
    const P = this.physics, conc = C(0xc9c4bb), y1 = 4 + LOT_Y, y2 = 8 + LOT_Y;
    const deck = (x0, z0, x1, z1, y) => {
      B.batch.box('concrete', gx + x0, y - 0.35, gz + z0, gx + x1, y, gz + z1, { color: conc, bottom: true });
      P.addSurface(gx + x0, gz + z0, gx + x1, gz + z1, () => y, 'deck');
    };
    deck(-18, -30, 18, 26, y1); deck(-30, 26, 30, 30, y1);
    deck(-18, -26, 30, 30, y2); deck(-30, -30, 30, -26, y2);
    const ramp = (x0, x1, za, zb, ya, yb) => {
      const zlo = Math.min(za, zb), zhi = Math.max(za, zb);
      const ylo = za < zb ? ya : yb, yhi = za < zb ? yb : ya;
      B.batch.quad('concrete', [[gx + x0, yhi, gz + zhi], [gx + x1, yhi, gz + zhi], [gx + x1, ylo, gz + zlo], [gx + x0, ylo, gz + zlo]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], conc);
      B.batch.quad('concrete', [[gx + x0, ylo - 0.3, gz + zlo], [gx + x1, ylo - 0.3, gz + zlo], [gx + x1, yhi - 0.3, gz + zhi], [gx + x0, yhi - 0.3, gz + zhi]], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], conc);
      P.addSurface(gx + x0, gz + zlo, gx + x1, gz + zhi, (x, z) => ylo + (yhi - ylo) * clamp((z - (gz + zlo)) / (zhi - zlo), 0, 1), 'ramp');
    };
    ramp(18, 30, -26, 26, LOT_Y, y1);
    ramp(-30, -18, 26, -26, y1, y2);
    const wall = (x0, z0, x1, z1, ya, yb) => {
      B.batch.box('concrete', gx + x0, ya, gz + z0, gx + x1, yb, gz + z1, { color: C(0xb5afa5) });
      P.addBox(gx + x0, ya, gz + z0, gx + x1, yb, gz + z1, 'building');
    };
    wall(17.8, -30, 18.2, 22, 0, y1 + 1.1);
    wall(-18.2, -26, -17.8, 22, 0, y2 + 1.1);
    wall(29.8, -26, 30.2, 30, 0, y2 + 1.1);
    wall(-30.2, -26, -29.8, 30, 0, y2 + 1.1);
    wall(-18, -30.2, 18, -29.8, y1, y1 + 1.1);
    wall(-30, 29.8, 30, 30.2, y1, y2 + 1.1);
    wall(-30, -30.2, 30, -29.8, y2, y2 + 1.1);
    for (let x = -12; x <= 12; x += 12) for (let z = -18; z <= 18; z += 18) wall(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 0, y2);
    const key = this.sign('park', 'P  PUBLIC PARKING', { bg: '#1f4fa3', fg: '#fff', w: 512, h: 96 }, 1.2);
    this.signQuad(B, key, gx, y1 + 1.2, gz - 30.25, 20, 2, '-z');
    for (let x = -14; x <= 12; x += 3.2) { this.parking.push({ x: gx + x, y: y2, z: gz + 12, heading: 0, kind: 'garage' }); this.parking.push({ x: gx + x, y: y1, z: gz - 6, heading: Math.PI, kind: 'garage' }); }
    this.footprints.push([gx - 30, gz - 30, gx + 30, gz + 30, 'garage', 9]);
    this.spots.garageRoof = { x: gx + 6, y: y2, z: gz };
    this.poi('garage', gx, gz, 'Parking Garage');
  }
  gasStation(B, r, rng, name) {
    this.ground(B, r, 'asphalt', 8, C(0xbdbdbd));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    // canopy
    B.batch.box('white', cx - 14, LOT_Y + 5.5, cz - 6, cx + 14, LOT_Y + 6.6, cz + 10, { color: C(0xf2f2f2), bottom: true });
    B.detail.box('neon', cx - 14.05, LOT_Y + 5.9, cz - 6.05, cx + 14.05, LOT_Y + 6.3, cz + 10.05, { color: C(0xff3b30), top: false });
    for (const [px, pz] of [[-10, -2], [10, -2], [-10, 6], [10, 6]]) {
      B.batch.box('concrete', cx + px - 0.3, LOT_Y, cz + pz - 0.3, cx + px + 0.3, LOT_Y + 5.5, cz + pz + 0.3, { color: C(0xdddddd) });
      this.physics.addBox(cx + px - 0.3, 0, cz + pz - 0.3, cx + px + 0.3, 6, cz + pz + 0.3, 'prop');
    }
    for (const px of [-5, 0, 5]) {
      B.batch.box('paint', cx + px - 0.5, LOT_Y, cz + 1.2, cx + px + 0.5, LOT_Y + 1.8, cz + 2.8, { color: C(0xd32f2f) });
      this.physics.addBox(cx + px - 0.5, 0, cz + 1.2, cx + px + 0.5, 1.8, cz + 2.8, 'prop');
    }
    this.bld(B, cx - 16, r.z0 + 2, cx + 4, cz - 12, LOT_Y, 4.5, 'storefront', WHITE, { parapet: true });
    const key = this.sign('gas', 'FUEL & GO', { bg: '#d32f2f', fg: '#fff', w: 512, h: 128 }, 1.4);
    B.detail.quad(key, [[cx - 8, LOT_Y + 6.65, cz + 10.06], [cx + 8, LOT_Y + 6.65, cz + 10.06], [cx + 8, LOT_Y + 8.4, cz + 10.06], [cx - 8, LOT_Y + 8.4, cz + 10.06]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    this.park(B, cx + 10, cz - 10, 0, 'gas');
    this.poi('gas', cx, cz, name);
  }
  cell_gas1(B, r, rng) { this.gasStation(B, r, rng, 'Fuel & Go'); }
  cell_gas2(B, r, rng) { this.gasStation(B, r, rng, 'Fuel & Go'); }
  cell_gas3(B, r, rng) { this.gasStation(B, r, rng, 'Fuel & Go'); }
  cell_dez(B, r, rng) {
    this.ground(B, r, 'asphalt', 8, C(0xa8a8a8));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    // U-shaped workshop open to the south (+z)
    const x0 = cx - 14, x1 = cx + 14, z0 = cz - 12, z1 = cz + 8, h = 8;
    this.bld(B, x0, z0, x1, z0 + 1, LOT_Y, h, 'industrial', C(0xe0c080), { footprint: false });
    this.bld(B, x0, z0, x0 + 1, z1, LOT_Y, h, 'industrial', C(0xe0c080), { footprint: false });
    this.bld(B, x1 - 1, z0, x1, z1, LOT_Y, h, 'industrial', C(0xe0c080), { footprint: false });
    B.batch.box('metal', x0, LOT_Y + h, z0, x1, LOT_Y + h + 0.5, z1, { color: C(0x707070), bottom: true });
    B.batch.flat('concrete', x0 + 1, z0 + 1, x1 - 1, z1, LOT_Y + 0.03, 4, C(0x8a8a8a));
    this.footprints.push([x0, z0, x1, z1, 'special', h]);
    const key = this.sign('dez', 'TORQUE & CHROME', { gradient: ['#f7b733', '#fc4a1a'], fg: '#fff', w: 1024, h: 160 }, 1.5);
    B.detail.quad(key, [[x0 + 2, LOT_Y + h - 0.5, z1 + 0.05], [x1 - 2, LOT_Y + h - 0.5, z1 + 0.05], [x1 - 2, LOT_Y + h + 2.8, z1 + 0.05], [x0 + 2, LOT_Y + h + 2.8, z1 + 0.05]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    this.spots.dez = { x: cx + 6, z: cz + 12, heading: Math.PI };
    this.spots.respray = { x: cx, z: cz - 2 };
    this.poi('respray', cx, cz, 'Torque & Chrome (repair)');
  }
  cell_cobra(B, r, rng) {
    this.ground(B, r, 'asphalt', 8, C(0x9a9a9a));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, cx - 26, r.z0 + 2, cx + 26, cz - 6, LOT_Y, 13, 'industrial', C(0x9aa58f), { parapet: true });
    const key = this.sign('cobra', 'COBRA FREIGHT', { bg: '#1e2a1e', fg: '#7dff7d', w: 512, h: 128 }, 1);
    B.detail.quad(key, [[cx - 10, LOT_Y + 8, cz - 5.95], [cx + 10, LOT_Y + 8, cz - 5.95], [cx + 10, LOT_Y + 11, cz - 5.95], [cx - 10, LOT_Y + 11, cz - 5.95]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    const cols = [0x7b241c, 0x1a5276, 0x145a32];
    const cover = [[-20, 6], [-8, 12], [6, 4], [18, 14], [-16, 22], [10, 24]];
    for (const [x, z] of cover) {
      B.batch.box('container', cx + x, LOT_Y, cz + z, cx + x + 6, LOT_Y + 2.6, cz + z + 2.5, { su: 2.4, sv: 2.6, color: C(rng.pick(cols)), top: 'container' });
      this.physics.addBox(cx + x, 0, cz + z, cx + x + 6, 2.8, cz + z + 2.5, 'building');
    }
    this.spots.cobra = { x: cx, z: cz + 10 };
    this.spots.cobraEnemies = cover.map(([x, z]) => ({ x: cx + x + 3, z: cz + z - 2 }));
  }
  cell_freight(B, r, rng) {
    this.ground(B, r, 'asphalt', 8, C(0xa0a0a0));
    this.containers(B, { x0: r.x0 + 2, z0: r.z0 + 2, x1: r.x1 - 20, z1: r.z1 - 2 }, rng);
    const cx = r.x1 - 10, cz = (r.z0 + r.z1) / 2;
    // gantry crane
    for (const dz of [-14, 14]) {
      B.batch.box('paint', cx - 6, LOT_Y, cz + dz - 0.6, cx - 5, LOT_Y + 22, cz + dz + 0.6, { color: C(0xf1c40f) });
      B.batch.box('paint', cx + 5, LOT_Y, cz + dz - 0.6, cx + 6, LOT_Y + 22, cz + dz + 0.6, { color: C(0xf1c40f) });
      this.physics.addBox(cx - 6, 0, cz + dz - 0.6, cx - 5, 22, cz + dz + 0.6, 'prop');
      this.physics.addBox(cx + 5, 0, cz + dz - 0.6, cx + 6, 22, cz + dz + 0.6, 'prop');
    }
    B.batch.box('paint', cx - 6, LOT_Y + 22, cz - 15, cx + 6, LOT_Y + 23.5, cz + 15, { color: C(0xf1c40f), bottom: true });
    this.spots.freight = { x: cx, z: cz };
  }
  cell_arms(B, r, rng) {
    this.cell_midtown(B, { x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1 - 26 }, rng);
    const cx = (r.x0 + r.x1) / 2, z1 = r.z1;
    this.bld(B, cx - 12, z1 - 20, cx + 12, z1 - 4, LOT_Y, 6, 'brick', C(0x9a8f88), { parapet: true });
    const key = this.sign('arms', 'ARMS DEPOT', { bg: '#111', fg: '#ff9f1a', border: '#ff9f1a', w: 512, h: 128 }, 1.5);
    B.detail.quad(key, [[cx - 8, LOT_Y + 3.8, z1 - 3.95], [cx + 8, LOT_Y + 3.8, z1 - 3.95], [cx + 8, LOT_Y + 5.8, z1 - 3.95], [cx - 8, LOT_Y + 5.8, z1 - 3.95]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    this.spots.arms = { x: cx, z: z1 - 1.5 };
    this.poi('arms', cx, z1 - 2, 'Arms Depot');
  }
  cell_safehouse(B, r, rng) {
    this.cell_residential(B, { x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1 - 28 }, rng, 0, 0, true);
    const cx = (r.x0 + r.x1) / 2, z1 = r.z1;
    this.bld(B, cx - 12, z1 - 24, cx + 8, z1 - 10, LOT_Y, 3.6, 'stucco', C(0xffffff), { kind: 'house' });
    this.bld(B, cx - 10, z1 - 23, cx + 6, z1 - 12, LOT_Y + 3.6, 3.2, 'glassDark', WHITE, { footprint: false });
    B.batch.flat('asphalt', cx + 8, z1 - 24, cx + 14, z1, LOT_Y + 0.02, 4, C(0xaaaaaa));
    this.spots.safehouse = { x: cx - 2, z: z1 - 6, heading: 0 };
    this.spots.safehouseCar = { x: cx + 11, z: z1 - 6, heading: 0 };
    this.poi('safehouse', cx, z1 - 8, 'Safehouse');
  }
  cell_taxi(B, r, rng) {
    this.ground(B, r, 'parking', 12);
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, r.x0 + 2, r.z0 + 2, cx + 6, cz - 14, LOT_Y, 7, 'brick', C(0xf7dc6f), { parapet: true });
    const key = this.sign('taxi', 'SOLANA CAB CO.', { bg: '#f4d03f', fg: '#111', w: 512, h: 128 }, 1.2);
    B.detail.quad(key, [[cx - 20, LOT_Y + 4, cz - 13.9], [cx - 4, LOT_Y + 4, cz - 13.9], [cx - 4, LOT_Y + 6.5, cz - 13.9], [cx - 20, LOT_Y + 6.5, cz - 13.9]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (let k = 0; k < 6; k++) this.park(B, r.x0 + 8 + k * 4, cz + 10, 0, 'taxi');
    this.spots.taxi = { x: cx, z: cz };
    this.poi('taxi', cx, cz, 'Solana Cab Co.');
  }
  cell_mansion(B, r, rng) {
    this.ground(B, r, 'grass', 6, C(0xc6d8a0));
    const w = r.x1 - r.x0, d = r.z1 - r.z0;
    this.mansion(B, r.x0, r.z0, w / 2, d, rng);
    this.mansion(B, r.x0 + w / 2, r.z0, w / 2, d, rng, true);
    this.spots.mansionCar = { x: r.x0 + w * 0.75 + 6, z: r.z1 - 8, heading: 0 };
  }
  cell_plaza(B, r, rng, ci, cj) {
    this.cell_park(B, r, rng);
    const cx = (r.x0 + r.x1) / 2;
    const ad = AD_COPY[0];
    const key = this.sign('screen', 'PORT SOLANA\nCITY OF ANGLES', { gradient: ['#ff2a6d', '#05d9e8'], w: 1024, h: 512 }, 2);
    B.detail.box('metal', cx - 9, LOT_Y, r.z0 + 2, cx + 9, LOT_Y + 1, r.z0 + 3, { color: C(0x333333) });
    B.detail.quad(key, [[cx - 9, LOT_Y + 3, r.z0 + 3.05], [cx + 9, LOT_Y + 3, r.z0 + 3.05], [cx + 9, LOT_Y + 12, r.z0 + 3.05], [cx - 9, LOT_Y + 12, r.z0 + 3.05]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    void ad; void ci; void cj;
  }
  cell_hotel(B, r, rng) {
    this.ground(B, r, 'sidewalk', 4, C(0xf0e6d2));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, cx - 14, cz - 30, cx + 6, cz + 24, LOT_Y, 64, 'stucco', C(0xffe8cc), { parapet: true });
    const key = this.sign('hotel', 'CORAL BAY RESORT', { gradient: ['#f7971e', '#ffd200'], fg: '#fff', w: 1024, h: 128 }, 1.5);
    this.signQuad(B, key, cx - 14.05, LOT_Y + 56, cz - 3, 42, 5, '-x');
    B.batch.flat('pool', cx + 10, cz - 20, cx + 22, cz + 10, LOT_Y + 0.05, 4);
    for (let k = 0; k < 5; k++) this.tree(B, cx + 24, cz - 24 + k * 9, rng, 'palm');
  }
  cell_observatoryLot(B, r, rng) {
    this.ground(B, r, 'grass', 6, C(0xc9d6a4));
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.bld(B, cx - 20, cz - 10, cx + 20, cz + 6, LOT_Y, 9, 'stucco', C(0xf2ede4), { parapet: true });
    B.batch.geometry('metal', new THREE.SphereGeometry(8, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.Matrix4().makeTranslation(cx, LOT_Y + 9, cz - 2), C(0xd0d4d8));
    for (const dx of [-14, 14]) B.batch.geometry('metal', new THREE.SphereGeometry(4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.Matrix4().makeTranslation(cx + dx, LOT_Y + 9, cz - 2), C(0xd0d4d8));
    this.poi('view', cx, cz, 'Griffin Observatory');
  }

  // ----------------------------------------------------------- airport
  extendAirportSlab(B, ci, cj, r) {
    // fill the gaps where internal roads were removed
    const x0 = r.x0 - 10, x1 = r.x1 + 10, z0 = r.z0 - 10, z1 = r.z1 + 10;
    if (!isAirportCell(ci - 1, cj) || !isAirportCell(ci + 1, cj) || !isAirportCell(ci, cj - 1) || !isAirportCell(ci, cj + 1)) {
      B.batch.box('sidewalk', Math.max(x0, r.x0 - (isAirportCell(ci - 1, cj) ? 10 : 0)), 0, Math.max(z0, r.z0 - (isAirportCell(ci, cj - 1) ? 10 : 0)),
        Math.min(x1, r.x1 + (isAirportCell(ci + 1, cj) ? 10 : 0)), LOT_Y, Math.min(z1, r.z1 + (isAirportCell(ci, cj + 1) ? 10 : 0)), { su: 4, top: false, color: C(0xd9d4c8) });
    }
    B.batch.flat('grass', x0, z0, x1, z1, LOT_Y - 0.002, 6, C(0xc9c49a));
  }
  buildAirport(B) {
    const A = AIRPORT;
    const y = LOT_Y + 0.02;
    B.batch.flat('asphalt', A.runwayX0, A.runwayZ - 22, A.runwayX1, A.runwayZ + 22, y, 8, C(0x8a8a8a));
    for (let x = A.runwayX0 + 30; x < A.runwayX1 - 30; x += 30) B.batch.flat('marking', x, A.runwayZ - 0.5, x + 15, A.runwayZ + 0.5, y + 0.01, 4);
    for (const xe of [A.runwayX0 + 6, A.runwayX1 - 26]) for (let k = -18; k <= 18; k += 3) B.batch.flat('marking', xe, A.runwayZ + k - 0.6, xe + 20, A.runwayZ + k + 0.6, y + 0.01, 4);
    B.batch.flat('marking', A.runwayX0, A.runwayZ - 21, A.runwayX1, A.runwayZ - 20.4, y + 0.01, 4);
    B.batch.flat('marking', A.runwayX0, A.runwayZ + 20.4, A.runwayX1, A.runwayZ + 21, y + 0.01, 4);
    B.batch.flat('asphalt', 620, 840, 1030, 860, y, 8, C(0x909090));
    for (const x of [640, 840, 1010]) B.batch.flat('asphalt', x - 10, A.runwayZ + 22, x + 10, 840, y, 8, C(0x909090));
    B.batch.flat('concrete', 610, 880, 1046, 960, y, 8, C(0xbdbab2));
    for (let x = 620; x < 1040; x += 2) {
      if (x % 40 < 2) B.batch.flat('markingYellow', x, 860, x + 0.3, 960, y + 0.01, 4);
    }
    // terminal
    this.bld(B, 640, 965, 900, 1040, LOT_Y, 18, 'glassBlue', WHITE, { parapet: true, kind: 'special' });
    this.bld(B, 680, 975, 860, 1030, LOT_Y + 18, 6, 'concrete', C(0xe8e8e8), { footprint: false });
    const key = this.sign('psx', 'PORT SOLANA INTERNATIONAL  PSX', { bg: '#0d1b2a', fg: '#e0e6ff', w: 1024, h: 96 }, 1.6);
    this.signQuad(B, key, 770, LOT_Y + 14, 964.9, 60, 3, '-z');
    // control tower
    B.batch.geometry('concrete', new THREE.CylinderGeometry(3, 4, 42, 16).translate(0, 21, 0), new THREE.Matrix4().makeTranslation(940, LOT_Y, 990), C(0xe6e2da));
    B.batch.geometry('glass', new THREE.CylinderGeometry(7, 5.5, 6, 16).translate(0, 45, 0), new THREE.Matrix4().makeTranslation(940, LOT_Y, 990));
    B.batch.geometry('concrete', new THREE.CylinderGeometry(7.5, 7.5, 1, 16).translate(0, 48.5, 0), new THREE.Matrix4().makeTranslation(940, LOT_Y, 990), C(0xffffff));
    this.physics.addBox(936, 0, 986, 944, 49, 994, 'building');
    this.footprints.push([934, 984, 946, 996, 'special', 49]);
    // hangars
    for (const hx of [960, 1005]) {
      this.bld(B, hx, 880, hx + 38, 925, LOT_Y, 14, 'industrial', C(0xd5d8dc), { kind: 'ind' });
    }
    // helipad
    B.batch.flat(this.sign('helipad', 'H', { bg: '#3d4146', fg: '#f5c400', border: '#f5c400', w: 256, h: 256, size: 170 }, 0.3), 616, 896, 640, 920, y + 0.02, 24);
    this.spots.airportHeli = { x: 628, z: 908, heading: Math.PI / 2 };
    this.spots.airportPlane = { x: 700, z: 915, heading: Math.PI / 2 };
    this.spots.airportJet = { x: 780, z: 915, heading: Math.PI / 2 };
    this.spots.runwayStart = { x: A.runwayX0 + 30, z: A.runwayZ, heading: Math.PI / 2 };
    this.poi('airport', 770, 990, 'Port Solana International');
    // static airliner at the gate
    const air = new MeshBatch();
    const white = C(0xf4f4f4), blue = C(0x1b4f9c);
    air.geometry('white', new THREE.CylinderGeometry(2.6, 2.6, 36, 16).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(0, 5, 0), white);
    air.geometry('white', new THREE.SphereGeometry(2.6, 16, 10).scale(2, 1, 1), new THREE.Matrix4().makeTranslation(18, 5, 0), white);
    air.geometry('white', new THREE.ConeGeometry(2.6, 8, 16).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(-22, 5.5, 0), white);
    air.box('white', -4, 4, -18, 4, 4.5, 18, { color: white });
    air.box('white', -24, 6, -0.3, -18, 14, 0.3, { color: blue });
    air.box('white', -24, 6, -6, -20, 6.4, 6, { color: white });
    for (const s of [-1, 1]) air.geometry('white', new THREE.CylinderGeometry(1.2, 1.2, 4, 12).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(1, 3, s * 7), C(0xbbbbbb));
    air.box('white', -18, 4.2, -2.62, 18, 5.6, 2.62, { color: blue, top: false });
    const am = air.build((k) => this.mat(k));
    am.position.set(860, LOT_Y, 935);
    am.rotation.y = Math.PI / 2;
    am.traverse((o) => { o.matrixAutoUpdate = true; });
    this.root.add(am);
    this.physics.addBox(856, 0, 913, 864, 9, 957, 'building');
  }
}


return { City };
})();

// ---- world/Landmarks.js
const { buildLandmarks } = (() => {
// Out-of-grid landmarks: Coral Bay pier with Ferris wheel, beach dressing,
// the SOLANA hillside sign and the winding Canyon Drive.


const C = (h) => new THREE.Color(h);

const FONT = {
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
};

function buildLandmarks(city) {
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

return { buildLandmarks };
})();

// ---- world/Environment.js
const { WEATHER_TYPES, Environment } = (() => {
// Time of day, physically based sky, sun/moon lighting with player-following
// shadows, fog, clouds, stars, dynamic weather (rain, storm, fog) and
// reflection environment maps.


const WEATHER_TYPES = ['clear', 'cloudy', 'rain', 'storm', 'fog'];
const WEATHER = {
  clear: { cloud: 0.35, rain: 0, fog: 1, dark: 0, wind: 0.2 },
  cloudy: { cloud: 0.85, rain: 0, fog: 1.3, dark: 0.25, wind: 0.4 },
  rain: { cloud: 1, rain: 0.7, fog: 2.0, dark: 0.45, wind: 0.6 },
  storm: { cloud: 1, rain: 1, fog: 2.6, dark: 0.65, wind: 1 },
  fog: { cloud: 0.6, rain: 0, fog: 4.5, dark: 0.3, wind: 0.1 },
};

class Environment {
  constructor(game) {
    this.game = game;
    const scene = (this.scene = game.scene);
    this.time = 17.4;           // hours
    this.daySeconds = 24 * 60;  // real seconds per game day
    this.night = 0;
    this.weather = 'clear';
    this.w = { ...WEATHER.clear };
    this.weatherTimer = 300;
    this.lightning = 0;
    this.nextLightning = 5;
    this.locked = false; // multiplayer controls time/weather

    this.sky = new Sky();
    this.sky.scale.setScalar(4500);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 6; u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.005; u.mieDirectionalG.value = 0.82;
    scene.add(this.sky);
    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this.envSky.scale.setScalar(1000);
    this.envSky.material = this.sky.material;
    this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(game.gfx.renderer);
    this.envTimer = 0;
    this.envRT = null;

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    const sc = this.sun.shadow.camera;
    sc.left = -110; sc.right = 110; sc.top = 110; sc.bottom = -110; sc.near = 1; sc.far = 900;
    scene.add(this.sun, this.sun.target);
    this.applyShadowSetting();
    game.settings.onChange((k) => { if (k === 'shadows' || k === 'preset') this.applyShadowSetting(); });

    this.hemi = new THREE.HemisphereLight(0xbcd6ff, 0x6b5a48, 1.1);
    scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0xb8c4d0, 0.0011);
    this.sunDir = new THREE.Vector3();

    // stars
    const sp = [];
    for (let i = 0; i < 2500; i++) {
      const v = new THREE.Vector3().randomDirection();
      if (v.y < 0.02) v.y = Math.abs(v.y) + 0.02;
      v.normalize().multiplyScalar(3800);
      sp.push(v.x, v.y, v.z);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    scene.add(this.stars);
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(70, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf4f1e6, fog: false, transparent: true }));
    scene.add(this.moon);

    // clouds
    const ct = cloudTexture();
    ct.repeat.set(4, 4);
    this.cloudMat = new THREE.MeshBasicMaterial({ map: ct, transparent: true, opacity: 0.5, depthWrite: false, fog: false, color: 0xffffff });
    this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000).rotateX(Math.PI / 2), this.cloudMat);
    this.clouds.position.y = 900;
    this.clouds.renderOrder = -1;
    scene.add(this.clouds);

    // rain streaks
    const RN = 5000;
    const rp = new Float32Array(RN * 6);
    for (let i = 0; i < RN; i++) {
      const x = rand(-60, 60), y = rand(0, 50), z = rand(-60, 60);
      rp.set([x, y, z, x + 0.05, y + 0.9, z + 0.05], i * 6);
    }
    const rgeo = new THREE.BufferGeometry();
    rgeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(rgeo, new THREE.LineBasicMaterial({ color: 0xaab4c0, transparent: true, opacity: 0.0, depthWrite: false }));
    this.rain.frustumCulled = false;
    scene.add(this.rain);
    this.rainOffset = 0;

    this.colors = {
      fogDay: new THREE.Color(0xb9c7d6), fogDusk: new THREE.Color(0xe0a27a), fogNight: new THREE.Color(0x0c1220),
      fogRain: new THREE.Color(0x737c86), fogFog: new THREE.Color(0xb3b8bd),
      sunDay: new THREE.Color(0xfff2dc), sunDusk: new THREE.Color(0xff9a52), moon: new THREE.Color(0x8fa6d8),
      hemiSkyDay: new THREE.Color(0xbcd6ff), hemiSkyNight: new THREE.Color(0x24324f),
      hemiGroundDay: new THREE.Color(0x76624c), hemiGroundNight: new THREE.Color(0x14110e),
      zenithDay: new THREE.Color(0x3d78c7), zenithNight: new THREE.Color(0x050914),
    };
    this._c = new THREE.Color();
    this.update(0);
  }

  applyShadowSetting() {
    const q = this.game.settings.get('shadows');
    const size = q === 'ultra' ? 4096 : q === 'high' ? 2048 : 1024;
    this.sun.castShadow = q !== 'off';
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
    const ext = q === 'low' ? 80 : 110;
    const sc = this.sun.shadow.camera;
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix();
  }

  setWeather(type, instant = false) {
    if (!WEATHER[type]) return;
    this.weather = type;
    if (instant) Object.assign(this.w, WEATHER[type]);
  }
  hourString() {
    const h = Math.floor(this.time), m = Math.floor((this.time - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  update(dt) {
    const g = this.game;
    const s = g.settings;
    if (!this.locked) this.time = (this.time + (dt * 24 * s.get('timeScale')) / this.daySeconds) % 24;
    // weather state machine
    const forced = s.get('weather');
    if (forced !== 'dynamic' && !this.locked) this.weather = forced;
    else if (!this.locked) {
      this.weatherTimer -= dt;
      if (this.weatherTimer < 0) {
        const r = Math.random();
        this.weather = r < 0.42 ? 'clear' : r < 0.67 ? 'cloudy' : r < 0.8 ? 'rain' : r < 0.9 ? 'storm' : 'fog';
        this.weatherTimer = rand(240, 480);
      }
    }
    const target = WEATHER[this.weather];
    const k = 1 - Math.exp(-dt * 0.08);
    for (const key of Object.keys(target)) this.w[key] = lerp(this.w[key], target[key], dt === 0 ? 1 : k);
    const w = this.w;

    // sun path: rises in the east (+x), sets over the ocean (-x)
    const a = ((this.time - 6) / 12) * Math.PI;
    this.sunDir.set(Math.cos(a), Math.sin(a), 0.32).normalize();
    const el = this.sunDir.y;
    const day = smoothstep(-0.08, 0.12, el);
    const dusk = clamp(1 - Math.abs(el) / 0.28, 0, 1) * smoothstep(-0.2, 0.0, el);
    this.night = 1 - smoothstep(-0.12, 0.06, el);
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(this.sunDir);
    u.turbidity.value = lerp(5, 16, w.cloud * 0.6 + w.rain * 0.4);
    u.rayleigh.value = lerp(1.6, 0.6, w.dark) + dusk * 1.2;

    // lights
    const p = g.player ? g.player.position : new THREE.Vector3();
    const lightDir = el > -0.05 ? this.sunDir : this._c && new THREE.Vector3(-this.sunDir.x, -this.sunDir.y, -this.sunDir.z);
    const snap = 4;
    const px = Math.round(p.x / snap) * snap, pz = Math.round(p.z / snap) * snap;
    this.sun.position.set(px + lightDir.x * 400, Math.max(40, lightDir.y * 400), pz + lightDir.z * 400);
    this.sun.target.position.set(px, 0, pz);
    if (el > -0.05) {
      this.sun.color.copy(this.colors.sunDay).lerp(this.colors.sunDusk, dusk);
      this.sun.intensity = day * 3.4 * (1 - w.dark * 0.75) + 0.05;
    } else {
      this.sun.color.copy(this.colors.moon);
      this.sun.intensity = 0.35 * (1 - w.dark * 0.7);
    }
    this.hemi.color.copy(this.colors.hemiSkyNight).lerp(this.colors.hemiSkyDay, day);
    this.hemi.groundColor.copy(this.colors.hemiGroundNight).lerp(this.colors.hemiGroundDay, day);
    this.hemi.intensity = lerp(0.35, 1.15, day) * (1 - w.dark * 0.3) + this.lightning * 3;

    // fog
    const fc = this._c.copy(this.colors.fogNight).lerp(this.colors.fogDay, day).lerp(this.colors.fogDusk, dusk * 0.7);
    fc.lerp(this.colors.fogRain.clone().multiplyScalar(lerp(0.25, 1, day)), w.rain * 0.8);
    if (this.weather === 'fog' || w.fog > 3) fc.lerp(this.colors.fogFog.clone().multiplyScalar(lerp(0.2, 1, day)), clamp((w.fog - 2) / 2.5, 0, 1));
    this.scene.fog.color.copy(fc);
    const vd = s.get('viewDistance');
    this.scene.fog.density = (1.9 / vd) * w.fog;
    this.sky.material.uniforms.mieCoefficient.value = 0.005 + w.cloud * 0.01;

    // sky extras
    this.stars.material.opacity = this.night * (1 - w.cloud * 0.9);
    this.moon.position.set(p.x - this.sunDir.x * 3600, -this.sunDir.y * 3600, p.z - this.sunDir.z * 3600);
    this.moon.material.opacity = this.night * (1 - w.cloud * 0.8);
    this.stars.position.set(p.x, 0, p.z);
    this.sky.position.set(p.x, 0, p.z);
    const cc = this._c.setRGB(1, 1, 1).lerp(new THREE.Color(0xffb38a), dusk).multiplyScalar(lerp(0.12, 1, day) * (1 - w.dark * 0.55));
    this.cloudMat.color.copy(cc);
    this.cloudMat.opacity = clamp(w.cloud * 0.95, 0, 1);
    this.cloudMat.map.offset.x += dt * 0.0015 * (0.4 + w.wind);
    this.clouds.position.x = p.x; this.clouds.position.z = p.z;

    // rain
    const rainAmt = w.rain;
    this.rain.visible = rainAmt > 0.02;
    if (this.rain.visible) {
      this.rain.material.opacity = 0.35 * rainAmt;
      this.rainOffset = (this.rainOffset + dt * 28) % 50;
      const cam = g.gfx.camera.position;
      this.rain.position.set(cam.x, cam.y - 25 + (50 - this.rainOffset) - 25, cam.z);
      this.rain.position.y = cam.y + 10 - this.rainOffset;
      this.rain.rotation.z = w.wind * 0.15;
    }
    // lightning
    this.lightning = Math.max(0, this.lightning - dt * 4);
    if (this.weather === 'storm' && w.rain > 0.6) {
      this.nextLightning -= dt;
      if (this.nextLightning < 0) {
        this.lightning = 1;
        this.nextLightning = rand(6, 18);
        const delay = rand(0.4, 2.5);
        setTimeout(() => g.audio && g.audio.thunder(), delay * 1000);
      }
    }

    // water uniforms
    if (g.ocean) {
      const wu = g.ocean.material.uniforms;
      wu.uTime.value += dt;
      wu.uSunDir.value.copy(el > -0.05 ? this.sunDir : new THREE.Vector3(-this.sunDir.x, -this.sunDir.y, -this.sunDir.z));
      wu.uSunCol.value.copy(this.sun.color).multiplyScalar(el > -0.05 ? day : 0.3);
      wu.uHorizon.value.copy(fc);
      wu.uZenith.value.copy(this.colors.zenithNight).lerp(this.colors.zenithDay, day).lerp(fc, w.cloud * 0.6);
      wu.uFogColor.value.copy(fc);
      wu.uFogDensity.value = this.scene.fog.density;
      wu.uNight.value = this.night;
      wu.uRain.value = w.rain;
    }
    if (g.lib) g.lib.update(this.night, clamp(w.rain * 1.2, 0, 1));
    g.gfx.renderer.toneMappingExposure = lerp(0.62, 0.85, day) + this.night * 0.25;
    const grade = g.gfx.grade.uniforms;
    grade.uWet.value = w.rain;
    g.gfx.bloom.strength = 0.22 + this.night * 0.55;

    // refresh reflection env map every few seconds
    this.envTimer -= dt;
    if (this.envTimer <= 0) {
      this.envTimer = 6;
      const old = this.envRT;
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 2000);
      this.scene.environment = this.envRT.texture;
      if (old) old.dispose();
    }
  }
}

return { WEATHER_TYPES, Environment };
})();

// ---- player/Humanoid.js
const { CH, NCH, PART_SLOTS, Humanoid, poseLocomotion, applyLayers, HumanoidCrowd } = (() => {
// Procedural humanoid rig with layered, blendable pose channels.
// The same rig drives the player (real meshes) and every pedestrian
// (one InstancedMesh per body part, see HumanoidCrowd).


// Pose channels
const CH = {
  hipY: 0, hipRX: 1, hipRZ: 2, hipRY: 3, spRX: 4, spRY: 5, hdRX: 6, hdRY: 7,
  lShX: 8, lShZ: 9, lElX: 10, rShX: 11, rShZ: 12, rElX: 13,
  lThX: 14, lThZ: 15, lKnX: 16, rThX: 17, rThZ: 18, rKnX: 19, rootRX: 20, rootY: 21,
};
const NCH = 22;

const G = {};
function geoms() {
  if (G.torso) return G;
  G.torso = new THREE.CylinderGeometry(0.2, 0.16, 0.56, 10).scale(1, 1, 0.62).translate(0, 0.28, 0);
  G.pelvis = new THREE.CylinderGeometry(0.16, 0.17, 0.2, 10).scale(1, 1, 0.7).translate(0, -0.06, 0);
  G.head = new THREE.SphereGeometry(0.115, 14, 10).scale(1, 1.15, 1.05).translate(0, 0.15, 0.01);
  G.hair = new THREE.SphereGeometry(0.122, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1, 1.1, 1.08).translate(0, 0.17, -0.005);
  G.upperArm = new THREE.CapsuleGeometry(0.058, 0.2, 3, 8).translate(0, -0.14, 0);
  G.foreArm = new THREE.CapsuleGeometry(0.05, 0.2, 3, 8).translate(0, -0.13, 0);
  G.hand = new THREE.SphereGeometry(0.048, 8, 6).scale(0.9, 1.2, 0.6).translate(0, -0.05, 0);
  G.thigh = new THREE.CapsuleGeometry(0.08, 0.3, 3, 8).translate(0, -0.22, 0);
  G.shin = new THREE.CapsuleGeometry(0.062, 0.32, 3, 8).translate(0, -0.22, 0);
  G.foot = new THREE.BoxGeometry(0.1, 0.07, 0.25).translate(0, -0.035, 0.05);
  return G;
}

// slot names used for colouring
const PART_SLOTS = ['shirt', 'pants', 'skin', 'hair', 'shirt', 'skin', 'skin', 'shirt', 'skin', 'skin', 'pants', 'pants', 'shoes', 'pants', 'pants', 'shoes'];

class Humanoid {
  constructor(materials = null) {
    const g = geoms();
    const mat = materials || {
      shirt: new THREE.MeshStandardMaterial({ color: 0x2b3a4f, roughness: 0.85 }),
      pants: new THREE.MeshStandardMaterial({ color: 0x2c3e66, roughness: 0.9 }),
      skin: new THREE.MeshStandardMaterial({ color: 0x9a6a50, roughness: 0.7 }),
      hair: new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.9 }),
      shoes: new THREE.MeshStandardMaterial({ color: 0x202020, roughness: 0.6 }),
    };
    this.materials = mat;
    const root = (this.root = new THREE.Group());
    const body = (this.body = new THREE.Group());
    root.add(body);
    const hips = (this.hips = new THREE.Group());
    hips.position.y = 0.95;
    body.add(hips);
    const spine = (this.spine = new THREE.Group());
    hips.add(spine);
    const neck = (this.neck = new THREE.Group());
    neck.position.y = 0.55;
    spine.add(neck);
    const mk = (geo, slot, parent) => {
      const m = new THREE.Mesh(geo, mat[slot]);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    this.parts = [];
    const add = (geo, slot, parent) => { const m = mk(geo, slot, parent); this.parts.push(m); return m; };
    add(g.torso, 'shirt', spine);
    add(g.pelvis, 'pants', hips);
    add(g.head, 'skin', neck);
    add(g.hair, 'hair', neck);
    const arm = (side) => {
      const sh = new THREE.Group();
      sh.position.set(side * 0.24, 0.5, 0);
      spine.add(sh);
      add(g.upperArm, 'shirt', sh);
      const el = new THREE.Group();
      el.position.y = -0.29;
      sh.add(el);
      add(g.foreArm, 'skin', el);
      const hand = new THREE.Group();
      hand.position.y = -0.27;
      el.add(hand);
      add(g.hand, 'skin', hand);
      return { sh, el, hand };
    };
    const leg = (side) => {
      const th = new THREE.Group();
      th.position.set(side * 0.1, -0.05, 0);
      hips.add(th);
      add(g.thigh, 'pants', th);
      const kn = new THREE.Group();
      kn.position.y = -0.44;
      th.add(kn);
      add(g.shin, 'pants', kn);
      const ft = new THREE.Group();
      ft.position.y = -0.44;
      kn.add(ft);
      add(g.foot, 'shoes', ft);
      return { th, kn, ft };
    };
    this.L = arm(1);
    this.R = arm(-1);
    // right arm parts reorder: PART_SLOTS expects [torso, pelvis, head, hair, lUA, lFA, lHand, rUA, rFA, rHand, lTh, lSh, lFt, rTh, rSh, rFt]
    this.LL = leg(1);
    this.RL = leg(-1);
    this.ch = new Float32Array(NCH);
  }

  apply(ch = this.ch) {
    this.body.position.y = ch[CH.rootY];
    this.body.rotation.x = ch[CH.rootRX];
    this.hips.position.y = 0.95 + ch[CH.hipY];
    this.hips.rotation.set(ch[CH.hipRX], ch[CH.hipRY], ch[CH.hipRZ]);
    this.spine.rotation.set(ch[CH.spRX], ch[CH.spRY], 0);
    this.neck.rotation.set(ch[CH.hdRX], ch[CH.hdRY], 0);
    this.L.sh.rotation.set(ch[CH.lShX], 0, ch[CH.lShZ]);
    this.L.el.rotation.x = ch[CH.lElX];
    this.R.sh.rotation.set(ch[CH.rShX], 0, ch[CH.rShZ]);
    this.R.el.rotation.x = ch[CH.rElX];
    this.LL.th.rotation.set(ch[CH.lThX], 0, ch[CH.lThZ]);
    this.LL.kn.rotation.x = ch[CH.lKnX];
    this.RL.th.rotation.set(ch[CH.rThX], 0, ch[CH.rThZ]);
    this.RL.kn.rotation.x = ch[CH.rKnX];
  }
}

// ------------------------------------------------------------- pose layers
const tmp = new Float32Array(NCH);

function poseLocomotion(out, phase, speed, style = 0) {
  // speed: 0 idle .. 1 walk .. 2 run .. 3 sprint (continuous)
  out.fill(0);
  const t = performance.now() * 0.001;
  const s = Math.min(speed, 3);
  const amp = s < 1 ? s * 0.45 : 0.45 + (s - 1) * 0.28;
  const sn = Math.sin(phase), cs = Math.cos(phase);
  out[CH.lThX] = -sn * amp;
  out[CH.rThX] = sn * amp;
  out[CH.lKnX] = Math.max(0, cs) * amp * 1.6 + (s > 1 ? 0.2 : 0.05);
  out[CH.rKnX] = Math.max(0, -cs) * amp * 1.6 + (s > 1 ? 0.2 : 0.05);
  out[CH.lShX] = sn * amp * 0.9;
  out[CH.rShX] = -sn * amp * 0.9;
  out[CH.lElX] = -(0.15 + Math.max(0, s - 0.8) * 0.55);
  out[CH.rElX] = -(0.15 + Math.max(0, s - 0.8) * 0.55);
  out[CH.lShZ] = 0.08; out[CH.rShZ] = -0.08;
  out[CH.spRX] = s > 1 ? (s - 1) * 0.12 : 0;
  out[CH.hipY] = -Math.abs(cs) * 0.03 * s;
  out[CH.hipRY] = sn * 0.08 * Math.min(s, 1.5);
  out[CH.spRY] = -sn * 0.12 * Math.min(s, 1.5);
  if (s < 0.2) { // idle breathing
    const b = Math.sin(t * 1.6 + style) * 0.02;
    out[CH.spRX] = b; out[CH.lShZ] = 0.1 + b; out[CH.rShZ] = -0.1 - b;
    out[CH.hdRY] = Math.sin(t * 0.4 + style * 3) * 0.25;
  }
  if (style === 2) { out[CH.rShX] = -0.5; out[CH.rElX] = -2.2; out[CH.rShZ] = -0.2; out[CH.hdRX] = 0.3; } // phone
  if (style === 3) { out[CH.spRX] += 0.15; out[CH.hdRX] = 0.15; } // elderly stoop
  return out;
}

function layer(out, w, fn) {
  if (w <= 0.001) return;
  tmp.set(out);
  fn(tmp);
  for (let i = 0; i < NCH; i++) out[i] = lerp(out[i], tmp[i], w);
}

function applyLayers(out, st) {
  // st: {crouch, aim (0..1), aimPitch, rifle, swim, swimPhase, jump, sit, ride, dead, cower, punch, handsUp, fall}
  layer(out, st.crouch, (o) => {
    o[CH.hipY] = -0.32; o[CH.lThX] = -1.1 + o[CH.lThX] * 0.5; o[CH.rThX] = -1.1 + o[CH.rThX] * 0.5;
    o[CH.lKnX] = 1.7 + o[CH.lKnX] * 0.3; o[CH.rKnX] = 1.7 + o[CH.rKnX] * 0.3; o[CH.spRX] = 0.45;
  });
  layer(out, st.jump, (o) => {
    o[CH.lThX] = -0.7; o[CH.rThX] = -0.2; o[CH.lKnX] = 1.2; o[CH.rKnX] = 0.6;
    o[CH.lShX] = -0.5; o[CH.rShX] = -0.4; o[CH.lShZ] = 0.5; o[CH.rShZ] = -0.5;
  });
  layer(out, st.swim, (o) => {
    const p = st.swimPhase || 0;
    o[CH.rootRX] = 1.35; o[CH.rootY] = 0.0; o[CH.hdRX] = -0.9;
    o[CH.lShX] = -Math.PI + ((p % (Math.PI * 2)) - Math.PI); o[CH.rShX] = -Math.PI + (((p + Math.PI) % (Math.PI * 2)) - Math.PI);
    o[CH.lElX] = -0.3; o[CH.rElX] = -0.3;
    o[CH.lThX] = Math.sin(p * 2) * 0.3; o[CH.rThX] = -Math.sin(p * 2) * 0.3; o[CH.lKnX] = 0.2; o[CH.rKnX] = 0.2;
    o[CH.spRY] = 0; o[CH.hipRY] = 0;
  });
  layer(out, st.sit, (o) => {
    o.fill(0);
    o[CH.lThX] = -1.45; o[CH.rThX] = -1.45; o[CH.lKnX] = 1.45; o[CH.rKnX] = 1.45;
    o[CH.lShX] = -0.9; o[CH.rShX] = -0.9; o[CH.lElX] = -0.6; o[CH.rElX] = -0.6; o[CH.hipY] = -0.42;
  });
  layer(out, st.ride, (o) => {
    o.fill(0);
    o[CH.lThX] = -1.0; o[CH.rThX] = -1.0; o[CH.lKnX] = 1.7; o[CH.rKnX] = 1.7; o[CH.lThZ] = 0.2; o[CH.rThZ] = -0.2;
    o[CH.lShX] = -1.1; o[CH.rShX] = -1.1; o[CH.lElX] = -0.3; o[CH.rElX] = -0.3; o[CH.spRX] = 0.45; o[CH.hipY] = -0.15;
  });
  layer(out, st.aim, (o) => {
    const pitch = st.aimPitch || 0;
    o[CH.rShX] = -Math.PI / 2 - pitch; o[CH.rShZ] = 0.05; o[CH.rElX] = 0;
    if (st.rifle) { o[CH.lShX] = -Math.PI / 2 - pitch + 0.15; o[CH.lShZ] = -0.55; o[CH.lElX] = -0.6; o[CH.spRY] = 0.3; o[CH.hdRY] = -0.25; }
    else { o[CH.lShX] = -1.2 - pitch; o[CH.lShZ] = -0.4; o[CH.lElX] = -0.5; }
    o[CH.hdRX] = pitch * 0.6;
  });
  layer(out, st.punch, (o) => { o[CH.rShX] = -1.55; o[CH.rElX] = -0.05; o[CH.spRY] = -0.4; o[CH.lShX] = -1.1; o[CH.lElX] = -1.6; });
  layer(out, st.cower, (o) => {
    o[CH.hipY] = -0.45; o[CH.lThX] = -1.6; o[CH.rThX] = -1.6; o[CH.lKnX] = 2.3; o[CH.rKnX] = 2.3; o[CH.spRX] = 0.7;
    o[CH.lShX] = -2.6; o[CH.rShX] = -2.6; o[CH.lElX] = -1.9; o[CH.rElX] = -1.9; o[CH.lShZ] = 0.3; o[CH.rShZ] = -0.3; o[CH.hdRX] = 0.5;
  });
  layer(out, st.handsUp, (o) => { o[CH.lShX] = -2.9; o[CH.rShX] = -2.9; o[CH.lElX] = -0.5; o[CH.rElX] = -0.5; o[CH.lShZ] = 0.3; o[CH.rShZ] = -0.3; });
  layer(out, st.dead, (o) => {
    o.fill(0);
    o[CH.rootRX] = -Math.PI / 2; o[CH.rootY] = 0.18; o[CH.hipY] = -0.95 + 0.95;
    o[CH.lShZ] = 1.3; o[CH.rShZ] = -1.1; o[CH.lElX] = -0.4; o[CH.lThZ] = 0.25; o[CH.rThZ] = -0.15; o[CH.rKnX] = 0.5; o[CH.hdRY] = 0.6;
  });
  return out;
}

// ------------------------------------------------------------- crowd renderer
const _m = new THREE.Matrix4();

class HumanoidCrowd {
  constructor(scene, max) {
    this.max = max;
    this.rig = new Humanoid();
    this.rig.root.updateMatrixWorld(true);
    this.meshes = this.rig.parts.map((part, i) => {
      const slot = PART_SLOTS[i];
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: slot === 'skin' ? 0.7 : 0.88 });
      const im = new THREE.InstancedMesh(part.geometry, mat, max);
      im.castShadow = true;
      im.receiveShadow = false;
      im.frustumCulled = false;
      im.count = 0;
      im.setColorAt(0, new THREE.Color(1, 1, 1));
      scene.add(im);
      return im;
    });
    this.slots = PART_SLOTS;
  }
  // entries: [{x,y,z,yaw,ch,colors:{shirt,pants,skin,hair,shoes}, colorDirty}]
  render(list) {
    const n = Math.min(list.length, this.max);
    const rig = this.rig;
    for (let k = 0; k < n; k++) {
      const e = list[k];
      rig.root.position.set(e.x, e.y, e.z);
      rig.root.rotation.set(0, e.yaw, 0, 'YXZ');
      rig.apply(e.ch);
      rig.root.updateMatrixWorld(true);
      for (let i = 0; i < this.meshes.length; i++) {
        this.meshes[i].setMatrixAt(k, rig.parts[i].matrixWorld);
        if (e.slot !== k || e.colorDirty) this.meshes[i].setColorAt(k, e.colors[this.slots[i]]);
      }
      if (e.slot !== k || e.colorDirty) { e.slot = k; e.colorDirty = false; this._colorsChanged = true; }
    }
    for (const im of this.meshes) {
      im.count = n;
      im.instanceMatrix.needsUpdate = true;
      if (this._colorsChanged && im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    this._colorsChanged = false;
  }
}

return { CH, NCH, PART_SLOTS, Humanoid, poseLocomotion, applyLayers, HumanoidCrowd };
})();

// ---- combat/Weapons.js
const { WEAPONS, WEAPON_BY_ID } = (() => {
// Fictional arcade weapon catalogue.

const WEAPONS = [
  { id: 'fists', name: 'Fists', icon: 'FST', melee: true, dmg: 14, rate: 0.45, range: 1.8 },
  { id: 'pistol', name: 'P9 Pistol', icon: 'P9', dmg: 32, rate: 0.2, clip: 12, spread: 0.012, speed: 360, sound: 'pistol', price: 500, ammoPrice: 60, ammoPack: 36, hold: 'pistol' },
  { id: 'smg', name: 'Viper SMG', icon: 'VSM', dmg: 20, rate: 0.075, clip: 30, spread: 0.034, speed: 340, auto: true, sound: 'smg', price: 2500, ammoPrice: 120, ammoPack: 90, hold: 'pistol' },
  { id: 'shotgun', name: 'Breacher 12', icon: 'B12', dmg: 15, pellets: 8, rate: 0.85, clip: 6, spread: 0.075, speed: 300, sound: 'shotgun', price: 3500, ammoPrice: 100, ammoPack: 24, hold: 'rifle' },
  { id: 'rifle', name: 'Carbine R4', icon: 'R4', dmg: 34, rate: 0.11, clip: 30, spread: 0.016, speed: 420, auto: true, sound: 'rifle', price: 6000, ammoPrice: 150, ammoPack: 90, hold: 'rifle' },
  { id: 'sniper', name: 'Longshot .50', icon: 'L50', dmg: 190, rate: 1.2, clip: 5, spread: 0.0015, speed: 700, sound: 'sniper', zoom: true, price: 9000, ammoPrice: 220, ammoPack: 15, hold: 'rifle' },
  { id: 'grenade', name: 'Frag Grenade', icon: 'GRN', throwable: true, dmg: 0, rate: 0.9, clip: 1, price: 400, ammoPrice: 400, ammoPack: 5, hold: 'none' },
];
const WEAPON_BY_ID = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));

return { WEAPONS, WEAPON_BY_ID };
})();

// ---- player/Player.js
const { Player } = (() => {
// The protagonist: on-foot locomotion (walk/run/sprint/crouch/jump/swim),
// animation blending, vehicle entry/exit and carjacking, driving & flight
// controls, weapons, health/armour, knock-downs, death and arrest.


const _v = new THREE.Vector3();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();

class Player {
  constructor(game) {
    this.game = game;
    this.rig = new Humanoid();
    this.rig.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    game.scene.add(this.rig.root);
    this.position = new THREE.Vector3(0, 0.15, 0);
    this.vel = new THREE.Vector3();
    this.heading = 0;
    this.grounded = true;
    this.health = 200; this.maxHealth = 200;
    this.armor = 0;
    this.stamina = 1;
    this.money = 2500;
    this.alive = true;
    this.state = 'foot'; // foot | vehicle | knocked | dead | busted | entering
    this.vehicle = null;
    this.crouching = false;
    this.walking = false;
    this.swimming = false;
    this.aiming = false;
    this.zoomed = false;
    this.phase = 0;
    this.stepSide = 0;
    this.layers = { crouch: 0, jump: 0, swim: 0, sit: 0, ride: 0, aim: 0, punch: 0, cower: 0, dead: 0, handsUp: 0, rifle: false, aimPitch: 0, swimPhase: 0 };
    this.ch = new Float32Array(NCH);
    this.knockT = 0;
    this.deadT = 0;
    this.enterT = 0; this.enterTarget = null;
    this.weapons = { fists: { owned: true, clip: 0, ammo: 0 } };
    for (const w of WEAPONS) if (!this.weapons[w.id]) this.weapons[w.id] = { owned: false, clip: 0, ammo: 0 };
    this.give('pistol', 48);
    this.current = 'pistol';
    this.fireCd = 0; this.reloadT = 0; this.punchT = 0;
    this.lastDamageT = 0;
    this.stats = { kills: 0, copKills: 0, shots: 0, hits: 0, driven: 0, walked: 0, flown: 0, time: 0, escapes: 0, crashes: 0, maxWanted: 0, packages: 0 };
    this.skills = { driving: 0.25, shooting: 0.2, stamina: 0.3, flying: 0.1 };
    // gun prop in the right hand
    this.gun = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.32).translate(0, -0.03, 0.12), new THREE.MeshStandardMaterial({ color: 0x1b1b1b, metalness: 0.7, roughness: 0.35 }));
    this.gun.castShadow = true;
    this.rig.R.hand.add(this.gun);
    this.gun.rotation.x = Math.PI / 2;
  }

  get weapon() { return WEAPON_BY_ID[this.current]; }

  give(id, ammo = 0) {
    const w = WEAPON_BY_ID[id], s = this.weapons[id];
    if (!w) return;
    s.owned = true;
    if (w.melee) return;
    s.ammo += ammo;
    if (s.clip === 0) { const take = Math.min(w.clip, s.ammo); s.clip = take; s.ammo -= take; }
  }

  teleport(x, z, y = null, heading = 0) {
    if (this.vehicle) this.exitVehicle(true);
    this.position.set(x, 0, z);
    this.position.y = y ?? this.game.physics.groundHeight(x, z, 300, 1);
    this.vel.set(0, 0, 0);
    this.heading = heading;
    this.game.cameraCtl.yaw = heading;
  }

  // ------------------------------------------------------------------ update
  update(dt) {
    const g = this.game;
    this.stats.time += dt;
    this.fireCd -= dt;
    this.punchT = Math.max(0, this.punchT - dt);
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) this.finishReload(); }
    if (this.state === 'dead' || this.state === 'busted') { this.deadT += dt; this.animate(dt, 0); return; }
    if (this.state === 'knocked') { this.updateKnocked(dt); return; }
    if (this.state === 'entering') { this.updateEntering(dt); return; }
    if (this.vehicle) { this.updateVehicle(dt); return; }
    this.updateFoot(dt);
    // regen to half health
    if (performance.now() - this.lastDamageT > 8000 && this.health < this.maxHealth * 0.5) this.health = Math.min(this.maxHealth * 0.5, this.health + dt * 4);
  }

  updateFoot(dt) {
    const g = this.game, inp = g.input, cam = g.cameraCtl, phys = g.physics;
    const wheelOpen = g.hud && g.hud.wheelOpen;
    let fwd = inp.axis('KeyS', 'KeyW'), str = inp.axis('KeyA', 'KeyD');
    if (inp.pressed('KeyC')) this.crouching = !this.crouching;
    if (inp.pressed('KeyX')) this.walking = !this.walking;
    this.aiming = (inp.buttons[2] && !wheelOpen) && this.current !== 'grenade';
    this.zoomed = this.aiming && this.weapon.zoom;
    const sprint = inp.isDown('ShiftLeft') || inp.isDown('ShiftRight');
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    let mx = fx * fwd - fz * str, mz = fz * fwd + fx * str;
    const ml = Math.hypot(mx, mz);
    if (ml > 0) { mx /= ml; mz /= ml; }
    let speed = this.crouching ? 1.7 : this.walking ? 1.8 : 4.7;
    if (sprint && ml > 0 && !this.crouching && this.stamina > 0.05 && !this.aiming) {
      speed = 7.4 + this.skills.stamina * 1.2;
      this.stamina = Math.max(0, this.stamina - dt * (0.12 - this.skills.stamina * 0.06));
      this.skills.stamina = Math.min(1, this.skills.stamina + dt * 0.0008);
    } else this.stamina = Math.min(1, this.stamina + dt * 0.18);
    if (this.aiming) speed = Math.min(speed, 2.6);
    if (this.swimming) speed = sprint ? 3.4 : 2.1;
    const accel = this.grounded || this.swimming ? 12 : 2.5;
    this.vel.x = damp(this.vel.x, mx * speed * (ml > 0 ? 1 : 0), accel, dt);
    this.vel.z = damp(this.vel.z, mz * speed * (ml > 0 ? 1 : 0), accel, dt);
    if (this.aiming || (this.fireCd > -0.4 && this.current !== 'fists' && !this.swimming)) this.heading = dampAngle(this.heading, cam.yaw, 20, dt);
    else if (ml > 0) this.heading = dampAngle(this.heading, Math.atan2(mx, mz), 10, dt);

    if (inp.pressed('Space') && this.grounded && !this.swimming) {
      this.vel.y = 5.6;
      this.grounded = false;
      this.crouching = false;
    }
    // integrate
    if (!this.swimming) this.vel.y -= 20 * dt;
    this.position.addScaledVector(this.vel, dt);
    const gy = phys.groundHeight(this.position.x, this.position.z, this.position.y + 0.1, 0.55);
    // water
    const depth = WATER_LEVEL - gy;
    if (depth > 1.35 && this.position.y < WATER_LEVEL - 0.6) {
      if (!this.swimming && g.fx) g.fx.emit('splash', this.position.x, WATER_LEVEL, this.position.z, { count: 16 });
      if (!this.swimming && g.audio) g.audio.splash();
      this.swimming = true;
      this.crouching = false;
    } else if (this.swimming && depth < 1.1) this.swimming = false;
    if (this.swimming) {
      this.position.y = damp(this.position.y, WATER_LEVEL - 1.25, 6, dt);
      this.vel.y = 0;
      this.grounded = false;
    } else if (this.position.y <= gy) {
      if (this.vel.y < -15) this.damage((-this.vel.y - 15) * 9, null, 'fall');
      this.position.y = gy;
      this.vel.y = 0;
      this.grounded = true;
    } else if (this.position.y > gy + 0.25) this.grounded = false;
    if (this.grounded && this.position.y > gy && this.position.y - gy < 0.25) this.position.y = gy;
    phys.resolveCircle(this.position, 0.33, this.crouching ? 1.2 : 1.8);
    // push out of vehicles
    for (const v of g.vehicles.list) {
      if (Math.abs(v.pos.x - this.position.x) > 8 || Math.abs(v.pos.z - this.position.z) > 8) continue;
      if (this.position.y > v.pos.y + v.type.hgt - 0.2) {
        // standing on the roof
        continue;
      }
      const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
      for (const c of v.circles) {
        const cx = v.pos.x + sh * c.o, cz = v.pos.z + ch * c.o;
        const dx = this.position.x - cx, dz = this.position.z - cz, d = Math.hypot(dx, dz), r = c.r + 0.33;
        if (d < r && d > 1e-4) { this.position.x += (dx / d) * (r - d); this.position.z += (dz / d) * (r - d); }
      }
    }
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.stats.walked += hs * dt;
    this.phase += dt * (hs * 2.4 + (this.swimming ? 3 : 0));
    // footsteps
    const side = Math.sin(this.phase) > 0 ? 1 : -1;
    if (side !== this.stepSide && hs > 0.8 && this.grounded) { this.stepSide = side; g.audio && g.audio.footstep(hs); }

    // interactions
    if (inp.pressed('KeyF')) this.tryEnterVehicle();
    this.handleWeapons(dt);
    this.animate(dt, hs);
  }

  handleWeapons(dt) {
    const g = this.game, inp = g.input;
    if (g.hud && g.hud.wheelOpen) return;
    for (let k = 0; k < 7; k++) if (inp.pressed('Digit' + (k + 1))) this.selectWeapon(WEAPONS[k].id);
    if (inp.wheel) this.cycleWeapon(inp.wheel);
    if (inp.pressed('KeyR')) this.reload();
    const w = this.weapon;
    const trigger = w.auto ? inp.buttons[0] : inp.btnPressed[0];
    if (trigger && this.fireCd <= 0 && this.reloadT <= 0 && !this.swimming) {
      if (w.melee) { this.punch(); }
      else if (w.throwable) { this.throwGrenade(); }
      else this.fire();
    }
  }

  selectWeapon(id) {
    if (!this.weapons[id] || !this.weapons[id].owned) return;
    if (id !== 'fists' && !WEAPON_BY_ID[id].melee && this.weapons[id].clip + this.weapons[id].ammo <= 0) return;
    this.current = id;
    this.reloadT = 0;
    this.game.audio && this.game.audio.ui('tick');
  }
  cycleWeapon(dir) {
    const owned = WEAPONS.filter((w) => this.weapons[w.id].owned && (w.melee || this.weapons[w.id].clip + this.weapons[w.id].ammo > 0));
    let i = owned.findIndex((w) => w.id === this.current);
    i = (i + (dir > 0 ? 1 : -1) + owned.length) % owned.length;
    this.selectWeapon(owned[i].id);
  }
  reload() {
    const w = this.weapon, s = this.weapons[this.current];
    if (w.melee || w.throwable || s.clip >= w.clip || s.ammo <= 0 || this.reloadT > 0) return;
    this.reloadT = w.id === 'shotgun' ? 1.6 : w.id === 'sniper' ? 2 : 1.2;
    this.game.audio && this.game.audio.reload();
  }
  finishReload() {
    const w = this.weapon, s = this.weapons[this.current];
    const take = Math.min(w.clip - s.clip, s.ammo);
    s.clip += take; s.ammo -= take;
  }

  fire() {
    const g = this.game, w = this.weapon, s = this.weapons[this.current];
    if (s.clip <= 0) {
      if (s.ammo > 0) this.reload();
      else { g.audio && g.audio.ui('empty'); this.fireCd = 0.3; }
      return;
    }
    s.clip--;
    this.fireCd = w.rate;
    this.stats.shots++;
    this.skills.shooting = Math.min(1, this.skills.shooting + 0.0015);
    const muzzle = this.muzzlePos(_o);
    const aim = this.aimPoint(_v);
    const spread = w.spread * (this.aiming ? 1 : 2.2) * (1.4 - this.skills.shooting * 0.6) * (Math.hypot(this.vel.x, this.vel.z) > 3 ? 1.6 : 1);
    _d.subVectors(aim, muzzle).normalize();
    g.combat.fire('player', muzzle, _d, w, spread);
    if (g.cameraCtl) g.cameraCtl.shake(w.id === 'shotgun' || w.id === 'sniper' ? 0.25 : 0.06);
    if (s.clip === 0 && s.ammo > 0) this.reload();
  }

  throwGrenade() {
    const g = this.game, s = this.weapons.grenade;
    if (s.clip <= 0) { if (s.ammo > 0) { s.clip = 1; s.ammo--; } else return; }
    s.clip--;
    if (s.ammo > 0) { s.clip = 1; s.ammo--; }
    this.fireCd = 1;
    const cam = g.cameraCtl;
    const dir = new THREE.Vector3(Math.sin(cam.yaw) * Math.cos(cam.pitch - 0.35), Math.sin(-cam.pitch + 0.35) + 0.25, Math.cos(cam.yaw) * Math.cos(cam.pitch - 0.35)).normalize();
    g.combat.throwGrenade('player', this.position.clone().add(new THREE.Vector3(0, 1.7, 0)), dir.multiplyScalar(17));
    this.punchT = 0.35;
    if (s.clip + s.ammo <= 0) this.current = 'pistol';
  }

  punch() {
    const g = this.game;
    this.fireCd = this.weapon.rate;
    this.punchT = 0.28;
    g.audio && g.audio.whoosh();
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const ped = g.peds.nearestTarget(this.position.x + fx * 1.0, this.position.z + fz * 1.0, 1.3);
    if (ped) {
      g.peds.damage(ped, this.weapon.dmg, 'player', this.position, true);
      g.audio && g.audio.punch();
    }
  }

  muzzlePos(out) {
    this.rig.R.hand.getWorldPosition(out);
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    out.x += fx * 0.35; out.z += fz * 0.35;
    if (this.vehicle) out.set(this.vehicle.pos.x, this.vehicle.pos.y + this.vehicle.type.hgt * 0.8, this.vehicle.pos.z);
    return out;
  }

  aimPoint(out) {
    const g = this.game;
    const cam = g.gfx.camera;
    const o = cam.position, d = new THREE.Vector3();
    cam.getWorldDirection(d);
    const max = 300;
    let best = g.physics.raycast(o.x, o.y, o.z, d.x, d.y, d.z, max);
    const hit = g.combat.raycastEntities(o, d, best, this.vehicle);
    if (hit) best = hit.t;
    out.copy(o).addScaledVector(d, best);
    // never aim behind the shooter
    const toAim = _d.subVectors(out, this.position);
    if (toAim.dot(d) < 0) out.copy(o).addScaledVector(d, 30);
    return out;
  }

  // ------------------------------------------------------------------ vehicles
  tryEnterVehicle() {
    const g = this.game;
    let best = null, bd = 25;
    for (const v of g.vehicles.list) {
      if (v.mode === 'remote' || (v.destroyed && v.exploded)) continue;
      const door = v.doorPos(_v);
      const d1 = door.distanceToSquared(this.position);
      const d2 = (v.pos.x - this.position.x) ** 2 + (v.pos.z - this.position.z) ** 2 - (v.boundR + 1.5) ** 2;
      const d = Math.min(d1, d2 + 9);
      if (d < bd && Math.abs(v.pos.y - this.position.y) < 3) { bd = d; best = v; }
    }
    if (!best) return;
    if (best.destroyed) { g.hud.notify('This vehicle is wrecked.', 'warn'); return; }
    this.state = 'entering';
    this.enterT = 0;
    this.enterTarget = best;
    this.enterFrom = this.position.clone();
  }

  updateEntering(dt) {
    const v = this.enterTarget;
    this.enterT += dt;
    const door = v.doorPos(_v);
    const k = Math.min(1, this.enterT / 0.45);
    this.position.lerpVectors(this.enterFrom, door, k);
    this.heading = dampAngle(this.heading, Math.atan2(v.pos.x - door.x, v.pos.z - door.z), 12, dt);
    this.animate(dt, 3);
    if (this.enterT >= 0.5) this.enterVehicle(v);
  }

  enterVehicle(v) {
    const g = this.game;
    if (v.mode === 'traffic' || (v.driver && v.driver !== 'player')) {
      // carjack
      const wasCop = v.isPolice;
      if (g.traffic) g.traffic.detach(v, false);
      if (v.police) g.police.releaseUnit(v);
      const door = v.doorPos(new THREE.Vector3());
      const ped = g.peds.spawn(wasCop ? 'cop' : 'civ', door.x + 1, door.z + 1);
      if (ped) { ped.state = 'flee'; ped.fleeFrom = this.position.clone(); ped.timer = 12; g.audio && g.audio.voice(ped, 'angry'); }
      g.police.reportCrime(wasCop ? 'stealCop' : 'carjack', v.pos, 1);
    } else if (v.mode === 'parked' && !v.missionTag && Math.random() < 0.25 && v.typeKey !== 'police') {
      g.audio && g.audio.alarm(v);
      g.police.reportCrime('steal', v.pos, 1);
    }
    this.state = 'vehicle';
    this.vehicle = v;
    v.driver = 'player';
    v.mode = 'physics';
    v.engineOn = !v.destroyed;
    v.controls.handbrake = false;
    v.keep = true;
    this.crouching = false; this.aiming = false;
    if (v.isBike) {
      v.model.body.add(this.rig.root);
      this.rig.root.position.set(0, 0.1, -0.35);
      this.rig.root.rotation.set(0, 0, 0);
    } else this.rig.root.visible = false;
    g.hud && g.hud.showVehicleName(v.type.name);
    g.audio && g.audio.enterVehicle(v);
    g.events.emit('enterVehicle', v);
    if (v.isAir) g.hud.notify(v.type.air === 'plane'
      ? 'Plane: <kbd>Shift</kbd>/<kbd>Space</kbd> throttle, <kbd>W</kbd>/<kbd>S</kbd> pitch, <kbd>A</kbd>/<kbd>D</kbd> roll, <kbd>Q</kbd>/<kbd>E</kbd> rudder.'
      : 'Helicopter: <kbd>Shift</kbd> climb, <kbd>Space</kbd> descend, <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> fly, <kbd>Q</kbd>/<kbd>E</kbd> turn.', 'info', 7);
  }

  exitVehicle(instant = false) {
    const g = this.game, v = this.vehicle;
    if (!v) return;
    const fast = v.speed > 9 && !instant;
    v.driver = null;
    v.controls.throttle = 0; v.controls.brake = 0; v.controls.steer = 0;
    v.controls.handbrake = !fast; v.controls.lift = 0; v.controls.pitch = 0; v.controls.roll = 0; v.controls.yaw = 0;
    if (!v.isAir) v.engineOn = false;
    this.vehicle = null;
    this.state = 'foot';
    if (this.rig.root.parent !== g.scene) g.scene.add(this.rig.root);
    this.rig.root.visible = true;
    const door = v.doorPos(_v);
    this.position.copy(door);
    this.position.y = Math.max(v.pos.y, g.physics.groundHeight(door.x, door.z, v.pos.y + 1.5, 1.5));
    g.physics.resolveCircle(this.position, 0.35, 1.8);
    this.heading = v.heading;
    this.vel.set(v.vel.x * 0.8, 0, v.vel.z * 0.8);
    if (fast) this.knockDown(new THREE.Vector3(v.vel.x * 0.7, 3, v.vel.z * 0.7), Math.min(60, v.speed * 2));
    g.audio && g.audio.exitVehicle();
    g.events.emit('exitVehicle', v);
  }

  ejectFromVehicle(v, strength) {
    if (this.vehicle !== v) return;
    this.exitVehicle(true);
    this.knockDown(new THREE.Vector3(v.vel.x * 0.9, 5, v.vel.z * 0.9), strength * 2.5);
  }

  updateVehicle(dt) {
    const g = this.game, inp = g.input, v = this.vehicle, c = v.controls;
    const wheel = g.hud && g.hud.wheelOpen;
    if (v.type.air === 'plane') {
      c.throttle = (inp.isDown('ShiftLeft') ? 1 : 0) - (inp.isDown('Space') ? 1 : 0);
      c.pitch = inp.axis('KeyW', 'KeyS') + inp.axis('ArrowUp', 'ArrowDown');
      c.roll = inp.axis('KeyA', 'KeyD') + inp.axis('ArrowLeft', 'ArrowRight');
      c.yaw = inp.axis('KeyQ', 'KeyE');
      this.skills.flying = Math.min(1, this.skills.flying + dt * 0.0005);
      this.stats.flown += v.vel.length() * dt;
    } else if (v.type.air === 'heli') {
      c.lift = (inp.isDown('ShiftLeft') ? 1 : 0) - (inp.isDown('Space') ? 1 : 0);
      c.pitch = inp.axis('KeyS', 'KeyW');
      c.roll = inp.axis('KeyA', 'KeyD');
      c.yaw = inp.axis('KeyE', 'KeyQ');
      this.stats.flown += v.vel.length() * dt;
    } else {
      c.throttle = inp.isDown('KeyW') || inp.isDown('ArrowUp') ? 1 : 0;
      c.brake = inp.isDown('KeyS') || inp.isDown('ArrowDown') ? 1 : 0;
      c.steer = inp.axis('KeyD', 'KeyA') + inp.axis('ArrowRight', 'ArrowLeft');
      c.steer = clamp(c.steer, -1, 1);
      c.handbrake = inp.isDown('Space');
      this.skills.driving = Math.min(1, this.skills.driving + v.speed * dt * 0.00002);
      this.stats.driven += v.speed * dt;
    }
    if (inp.pressed('KeyH')) g.audio && g.audio.horn(v);
    if (inp.pressed('KeyL')) v.lights = !v.lights;
    if (inp.pressed('KeyG') && v.isPolice) v.siren = !v.siren;
    if (inp.pressed('KeyF')) { this.exitVehicle(); return; }
    // drive-by
    this.aiming = inp.buttons[2] && !wheel && !v.isAir;
    if (this.aiming && inp.buttons[0] && this.fireCd <= 0) {
      const w = this.weapon;
      if (!w.melee && !w.throwable && w.hold === 'pistol') this.fire();
      else if (!w.melee && !w.throwable && this.weapons.pistol.clip + this.weapons.pistol.ammo > 0) { this.current = 'pistol'; }
    }
    if (inp.wheel) this.cycleWeapon(inp.wheel);
    this.position.copy(v.pos);
    this.heading = v.heading;
    if (v.destroyed && v.exploded) { this.exitVehicle(true); this.damage(80, v.pos, 'explosion'); }
    if (v.inWater > 1.5 && !v.isAir) { this.exitVehicle(true); }
    this.animate(dt, 0);
  }

  // ------------------------------------------------------------------ damage
  damage(amount, fromPos, cause, attacker) {
    if (!this.alive || this.game.godMode) return;
    this.lastDamageT = performance.now();
    if (this.armor > 0 && cause !== 'fall' && cause !== 'drown') {
      const a = Math.min(this.armor, amount * 0.7);
      this.armor -= a;
      amount -= a;
    }
    this.health -= amount;
    this.game.hud && this.game.hud.damageFlash(fromPos);
    if (this.health <= 0) { this.health = 0; this.die(cause, attacker); }
  }

  hitByVehicle(v) {
    if (this.state === 'knocked' || !this.alive || v.driver === 'player') return;
    const sp = v.speed;
    if (sp < 4) return;
    this.damage(sp * 4.5, v.pos, 'vehicle');
    this.knockDown(new THREE.Vector3(v.vel.x * 0.7, 3 + sp * 0.15, v.vel.z * 0.7), 0);
  }

  knockDown(vel, dmg) {
    if (dmg) this.damage(dmg, null, 'impact');
    if (!this.alive) return;
    this.state = 'knocked';
    this.knockT = 0;
    this.vel.copy(vel);
    this.aiming = false;
  }

  updateKnocked(dt) {
    const phys = this.game.physics;
    this.knockT += dt;
    this.vel.y -= 20 * dt;
    this.position.addScaledVector(this.vel, dt);
    const gy = phys.groundHeight(this.position.x, this.position.z, this.position.y + 0.3, 0.6);
    if (this.position.y <= gy) {
      this.position.y = gy;
      this.vel.y = 0;
      this.vel.x *= Math.exp(-6 * dt);
      this.vel.z *= Math.exp(-6 * dt);
    }
    phys.resolveCircle(this.position, 0.33, 0.6);
    this.layers.dead = damp(this.layers.dead, this.knockT < 1.8 ? 1 : 0, 6, dt);
    this.animate(dt, 0);
    if (this.knockT > 2.3 && this.alive) this.state = 'foot';
  }

  die(cause) {
    if (!this.alive) return;
    this.alive = false;
    this.state = 'dead';
    this.deadT = 0;
    if (this.vehicle) this.exitVehicle(true);
    this.game.events.emit('playerDied', cause);
  }

  arrest() {
    if (!this.alive || this.state === 'busted') return;
    if (this.vehicle) this.exitVehicle(true);
    this.alive = false;
    this.state = 'busted';
    this.deadT = 0;
    this.game.events.emit('playerBusted');
  }

  respawn(x, z, heading) {
    this.alive = true;
    this.state = 'foot';
    this.health = this.maxHealth;
    this.layers.dead = 0; this.layers.handsUp = 0;
    this.teleport(x, z, null, heading);
  }

  // ------------------------------------------------------------------ anim
  animate(dt, speed) {
    const L = this.layers;
    const inVeh = this.vehicle;
    const s = speed < 1.8 ? speed / 1.8 : speed < 4.7 ? 1 + (speed - 1.8) / 2.9 : 2 + (speed - 4.7) / 2.7;
    poseLocomotion(this.ch, this.phase, this.swimming ? 0 : s, 0);
    const w = this.weapon;
    const dk = 10;
    L.crouch = damp(L.crouch, this.crouching && !inVeh ? 1 : 0, dk, dt);
    L.jump = damp(L.jump, !this.grounded && !this.swimming && !inVeh && this.state === 'foot' ? 1 : 0, 8, dt);
    L.swim = damp(L.swim, this.swimming ? 1 : 0, 5, dt);
    L.swimPhase = this.phase;
    L.ride = damp(L.ride, inVeh && inVeh.isBike ? 1 : 0, 12, dt);
    L.sit = 0;
    const armed = !w.melee && !w.throwable && !this.swimming;
    L.aim = damp(L.aim, (this.aiming || (armed && this.fireCd > -0.5)) && this.state === 'foot' ? 1 : 0, 14, dt);
    L.rifle = w.hold === 'rifle';
    L.aimPitch = clamp(-this.game.cameraCtl.pitch * 0.9, -1, 1);
    L.punch = damp(L.punch, this.punchT > 0 ? 1 : 0, 25, dt);
    if (this.state === 'dead') L.dead = damp(L.dead, 1, 5, dt);
    L.handsUp = damp(L.handsUp, this.state === 'busted' ? 1 : 0, 6, dt);
    applyLayers(this.ch, L);
    this.rig.apply(this.ch);
    if (this.rig.root.parent === this.game.scene) {
      this.rig.root.position.copy(this.position);
      this.rig.root.rotation.set(0, this.heading, 0);
    }
    this.gun.visible = armed && !inVeh && this.state !== 'dead';
    this.gun.scale.set(1, 1, w.hold === 'rifle' ? 2.2 : 1);
    void CH; void wrapAngle; void lerp;
  }
}

return { Player };
})();

// ---- player/CameraController.js
const { CameraController } = (() => {
// Third-person orbit camera with over-the-shoulder aiming, vehicle chase
// cam (auto-centering, speed FOV), hood cam, wall avoidance and shake.


class CameraController {
  constructor(game) {
    this.game = game;
    this.cam = game.gfx.camera;
    this.yaw = 0;
    this.pitch = 0.18;
    this.dist = 4.6;
    this.mode = 0;          // vehicle: 0 near, 1 far, 2 hood
    this.footMode = 0;      // on foot: 0 normal, 1 far
    this.shakeAmt = 0;
    this.idleT = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.cinematic = null; // {pos, target, until}
    this.fovBase = game.settings.get('fov');
    this.aimBlend = 0;
    this._v = new THREE.Vector3();
  }

  shake(a) { if (this.game.settings.get('cameraShake')) this.shakeAmt = Math.min(1.2, this.shakeAmt + a); }
  cycleMode() {
    if (this.game.player.vehicle) this.mode = (this.mode + 1) % 3;
    else this.footMode = (this.footMode + 1) % 2;
  }

  forward(out = this._v) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  setCinematic(pos, target, seconds) {
    this.cinematic = { pos: pos.clone(), target: target.clone(), until: performance.now() + seconds * 1000 };
  }

  update(dt) {
    const g = this.game, inp = g.input, pl = g.player, s = g.settings;
    const [mx, my] = inp.consumeMouse();
    const sens = 0.0022 * s.get('sensitivity') * (pl.aiming ? 0.6 : 1) * (pl.zoomed ? 0.25 : 1);
    this.yaw -= mx * sens;
    this.pitch += my * sens * (s.get('invertY') ? -1 : 1);
    if (mx !== 0 || my !== 0) this.idleT = 0; else this.idleT += dt;
    const veh = pl.vehicle;
    this.pitch = clamp(this.pitch, -1.2, 1.35);
    if (this.cinematic) {
      if (performance.now() > this.cinematic.until) this.cinematic = null;
      else {
        this.cam.position.lerp(this.cinematic.pos, 1 - Math.exp(-dt * 2));
        this.cam.lookAt(this.cinematic.target);
        return;
      }
    }
    this.aimBlend = damp(this.aimBlend, pl.aiming && !veh ? 1 : 0, 12, dt);
    let target, dist, height, side = 0;
    if (veh) {
      const t = veh.type;
      const size = Math.max(t.len, t.air ? 10 : 0);
      dist = this.mode === 1 ? size * 1.6 + 6 : size * 0.95 + 3.4;
      height = t.air ? 2.6 : t.hgt * 0.6 + 1.1;
      target = this._v.set(veh.pos.x, veh.pos.y + height, veh.pos.z).clone();
      // auto-centre behind the vehicle when the mouse is idle and moving
      const sp = veh.isAir ? veh.vel.length() : veh.speed;
      if (this.idleT > 1.2 && sp > 3) {
        let hd = veh.heading;
        if (!veh.isAir && veh.forwardSpeed < -2) hd += Math.PI;
        this.yaw = dampAngle(this.yaw, hd, 2.2, dt);
        this.pitch = damp(this.pitch, veh.isAir ? 0.12 + veh.pitch * -0.5 : 0.14, 1.5, dt);
      }
      const fovT = this.fovBase + clamp(sp / 60, 0, 1) * 14;
      if (Math.abs(this.cam.fov - fovT) > 0.05) { this.cam.fov = damp(this.cam.fov, fovT, 3, dt); this.cam.updateProjectionMatrix(); }
      if (this.mode === 2 && !veh.isAir) {
        const sh = Math.sin(veh.heading), ch = Math.cos(veh.heading);
        this.cam.position.set(veh.pos.x + sh * (t.len * 0.1), veh.pos.y + t.hgt * 0.85, veh.pos.z + ch * (t.len * 0.1));
        this.cam.rotation.order = 'YXZ';
        this.cam.rotation.set(-this.pitch * 0.4 + veh.pitch * -1, veh.heading + Math.PI + wrapAngle(this.yaw - veh.heading) * 0.6, -veh.roll * 0.5);
        this.applyShake(dt);
        return;
      }
    } else {
      dist = (this.footMode ? 6.5 : 4.3) * lerp(1, 0.48, this.aimBlend) * (pl.swimming ? 1.2 : 1);
      height = pl.crouching ? 1.15 : 1.55;
      side = 0.55 * this.aimBlend;
      target = new THREE.Vector3(pl.position.x, pl.position.y + height, pl.position.z);
      if (!this.cam.fov || Math.abs(this.cam.fov - this.fovBase * (pl.zoomed ? 0.3 : 1)) > 0.05) {
        this.cam.fov = damp(this.cam.fov, this.fovBase * (pl.zoomed ? 0.3 : 1) - this.aimBlend * 8, 10, dt);
        this.cam.updateProjectionMatrix();
      }
    }
    if (pl.zoomed) dist = 0.3;
    const cp = Math.cos(this.pitch), spch = Math.sin(this.pitch);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const rx = -fz, rz = fx; // right vector
    const want = new THREE.Vector3(
      target.x - fx * cp * dist + rx * side,
      target.y + spch * dist,
      target.z - fz * cp * dist + rz * side,
    );
    const lookAt = target.clone().add(new THREE.Vector3(rx * side, 0, rz * side));
    // collision: pull camera in front of walls / terrain
    const phys = g.physics;
    const t = phys.segmentHit(lookAt.x, lookAt.y, lookAt.z, want.x, want.y, want.z, 'prop');
    if (t >= 0) want.lerpVectors(lookAt, want, Math.max(0.05, t - 0.06));
    const gy = phys.groundHeight(want.x, want.z, want.y + 0.5, 0.6) + 0.35;
    if (want.y < gy) want.y = gy;
    const k = veh ? 1 - Math.exp(-dt * 14) : 1 - Math.exp(-dt * 22);
    this.cam.position.lerp(want, k);
    const far = new THREE.Vector3(this.cam.position.x + fx * cp * 60, this.cam.position.y - spch * 60, this.cam.position.z + fz * cp * 60);
    lookAt.y += veh ? 0.4 : 0;
    lookAt.lerp(far, this.aimBlend);
    this.cam.lookAt(lookAt);
    this.applyShake(dt);
  }

  applyShake(dt) {
    if (this.shakeAmt > 0.001) {
      const a = this.shakeAmt * 0.08;
      this.cam.position.x += (Math.random() - 0.5) * a;
      this.cam.position.y += (Math.random() - 0.5) * a;
      this.cam.rotation.z += (Math.random() - 0.5) * a * 0.3;
      this.shakeAmt *= Math.exp(-dt * 6);
    }
  }

  // ray through the screen centre
  aimRay(origin, dir) {
    origin.copy(this.cam.position);
    this.cam.getWorldDirection(dir);
    return { origin, dir };
  }
}

return { CameraController };
})();

// ---- vehicles/VehicleTypes.js
const { VEHICLE_TYPES, TRAFFIC_MIX, PARKED_MIX } = (() => {
// Vehicle catalogue: dimensions and handling per category.
// maxSpeed in m/s (x2.237 = mph), accel m/s^2, grip = lateral grip rate.

const VEHICLE_TYPES = {
  sports: { name: 'Vesper GT', cat: 'Sports', model: 'sports', len: 4.45, wid: 1.96, hgt: 1.22, wb: 2.62, wheelR: 0.34, mass: 1400,
    maxSpeed: 68, accel: 12, brake: 26, grip: 8.5, steer: 0.55, roll: 0.5, engine: 'sport', price: 95000,
    colors: [0xc0392b, 0x1e5aa8, 0xf5f5f5, 0x111111, 0xf39c12, 0x16a085] },
  super: { name: 'Ronin X9', cat: 'Super', model: 'super', len: 4.6, wid: 2.04, hgt: 1.1, wb: 2.7, wheelR: 0.35, mass: 1350,
    maxSpeed: 86, accel: 15.5, brake: 30, grip: 10, steer: 0.52, roll: 0.35, engine: 'super', price: 450000,
    colors: [0xf1c40f, 0x27ae60, 0x8e44ad, 0xff5722, 0x111111, 0xecf0f1] },
  sedan: { name: 'Cordia LX', cat: 'Sedan', model: 'sedan', len: 4.75, wid: 1.9, hgt: 1.45, wb: 2.8, wheelR: 0.33, mass: 1550,
    maxSpeed: 52, accel: 7.5, brake: 22, grip: 7, steer: 0.6, roll: 1, engine: 'sedan', price: 24000,
    colors: [0x8395a7, 0xdfe6e9, 0x2d3436, 0x6c5ce7, 0xb33939, 0x218c74, 0xcc8e35, 0x4b6584] },
  suv: { name: 'Bastion XT', cat: 'SUV', model: 'suv', len: 4.95, wid: 2.05, hgt: 1.8, wb: 2.95, wheelR: 0.4, mass: 2300,
    maxSpeed: 50, accel: 7, brake: 21, grip: 6.4, steer: 0.58, roll: 1.4, engine: 'suv', price: 48000,
    colors: [0x2d3436, 0xf5f6fa, 0x40407a, 0x84817a, 0x3d3d3d, 0x6d4c41] },
  truck: { name: 'Haulmark 9', cat: 'Truck', model: 'truck', len: 7.6, wid: 2.45, hgt: 3.1, wb: 4.4, wheelR: 0.5, mass: 7000,
    maxSpeed: 34, accel: 4, brake: 15, grip: 5.5, steer: 0.55, roll: 1.2, engine: 'truck', price: 90000,
    colors: [0xf5f5f5, 0xc0392b, 0x2980b9, 0xf39c12] },
  van: { name: 'Courier Van', cat: 'Van', model: 'van', len: 5.3, wid: 2.05, hgt: 2.3, wb: 3.2, wheelR: 0.36, mass: 2600,
    maxSpeed: 42, accel: 5.5, brake: 18, grip: 6, steer: 0.58, roll: 1.5, engine: 'suv', price: 30000,
    colors: [0xffffff, 0xd9d9d9, 0x2c3e50, 0xe67e22] },
  bus: { name: 'Metro Liner', cat: 'Bus', model: 'bus', len: 11.5, wid: 2.6, hgt: 3.3, wb: 6.4, wheelR: 0.52, mass: 11000,
    maxSpeed: 27, accel: 2.8, brake: 12, grip: 5, steer: 0.55, roll: 1, engine: 'truck', price: 250000,
    colors: [0x1e88e5, 0xfbc02d, 0x43a047] },
  bike: { name: 'Shrike 600', cat: 'Motorcycle', model: 'bike', len: 2.15, wid: 0.75, hgt: 1.15, wb: 1.42, wheelR: 0.32, mass: 220,
    maxSpeed: 66, accel: 14, brake: 24, grip: 8, steer: 0.6, roll: 0, engine: 'bike', bike: true, price: 15000,
    colors: [0xd63031, 0x0984e3, 0x2d3436, 0xfdcb6e, 0x00b894] },
  police: { name: 'Interceptor', cat: 'Police', model: 'police', len: 4.85, wid: 1.96, hgt: 1.48, wb: 2.85, wheelR: 0.34, mass: 1700,
    maxSpeed: 64, accel: 11, brake: 26, grip: 8, steer: 0.58, roll: 0.9, engine: 'sport', police: true, price: 0,
    colors: [0x111111] },
  taxi: { name: 'Cordia Cab', cat: 'Taxi', model: 'taxi', len: 4.75, wid: 1.9, hgt: 1.45, wb: 2.8, wheelR: 0.33, mass: 1550,
    maxSpeed: 50, accel: 7.5, brake: 22, grip: 7, steer: 0.6, roll: 1, engine: 'sedan', taxi: true, price: 0,
    colors: [0xf7c600] },
  plane: { name: 'Skylark 172', cat: 'Aircraft', model: 'plane', air: 'plane', len: 8, wid: 11, hgt: 2.8, wb: 3, wheelR: 0.3, mass: 1100,
    maxSpeed: 72, accel: 9, stall: 26, turn: 0.9, engine: 'prop', price: 0, colors: [0xffffff] },
  jet: { name: 'Mako Jet', cat: 'Aircraft', model: 'jet', air: 'plane', len: 13, wid: 11, hgt: 3.6, wb: 5, wheelR: 0.35, mass: 6000,
    maxSpeed: 150, accel: 22, stall: 42, turn: 1.2, engine: 'jet', price: 0, colors: [0x5d6d7e] },
  heli: { name: 'Kestrel', cat: 'Helicopter', model: 'heli', air: 'heli', len: 10, wid: 2.2, hgt: 3, wb: 3, wheelR: 0.1, mass: 1500,
    maxSpeed: 55, accel: 12, engine: 'heli', price: 0, colors: [0x1f3a5f, 0xc0392b, 0x111111] },
  policeHeli: { name: 'Watchman', cat: 'Helicopter', model: 'heli', air: 'heli', len: 10, wid: 2.2, hgt: 3, wb: 3, wheelR: 0.1, mass: 1600,
    maxSpeed: 60, accel: 13, engine: 'heli', police: true, price: 0, colors: [0x0d1b3e] },
};

const TRAFFIC_MIX = {
  downtown: ['sedan', 'sedan', 'suv', 'taxi', 'taxi', 'sports', 'van', 'bus', 'sedan', 'super'],
  midtown: ['sedan', 'sedan', 'suv', 'taxi', 'van', 'sports', 'bike', 'sedan'],
  beachfront: ['sports', 'sedan', 'bike', 'suv', 'super', 'sedan'],
  industrial: ['truck', 'truck', 'van', 'sedan', 'suv', 'van'],
  residential: ['sedan', 'suv', 'sedan', 'van', 'bike'],
  suburbs: ['suv', 'sedan', 'suv', 'van'],
  hills: ['super', 'sports', 'suv', 'sports'],
  airport: ['taxi', 'van', 'sedan', 'bus'],
  wild: ['suv', 'truck', 'sedan'],
};
const PARKED_MIX = {
  house: ['sedan', 'suv', 'sedan', 'van'], mansion: ['super', 'sports', 'suv'], mall: ['sedan', 'suv', 'sports', 'bike', 'sedan'],
  police: ['police'], taxi: ['taxi'], industrial: ['truck', 'van', 'van'], garage: ['sedan', 'sports', 'suv', 'super', 'bike'],
  gas: ['sedan', 'suv'], any: ['sedan', 'suv', 'sports'],
};

return { VEHICLE_TYPES, TRAFFIC_MIX, PARKED_MIX };
})();

// ---- vehicles/VehicleModels.js
const { vehicleSharedMaterials, paint, buildVehicleModel } = (() => {
// Procedural vehicle models: extruded side profiles with wheel arches,
// glass cabins, clear-coat paint, working head/brake lights, police light
// bars, motorcycles, planes and helicopters.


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
function vehicleSharedMaterials() { shared(); return { headMat, beamMat }; }

function paint(color) {
  if (!paintCache.has(color)) {
    paintCache.set(color, new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.2 }));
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

function buildVehicleModel(type, color) {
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

return { vehicleSharedMaterials, paint, buildVehicleModel };
})();

// ---- vehicles/Vehicle.js
const { Vehicle } = (() => {
// Vehicle simulation: arcade-realistic car/bike dynamics (engine curve,
// braking, slip-based lateral grip, handbrake drifts, suspension pitch/roll,
// terrain following, jumps), collisions with damage + mesh deformation,
// fire/explosions, and flight models for planes and helicopters.


const charred = new THREE.MeshStandardMaterial({ color: 0x1a1816, roughness: 0.95 });
const _c = { x: 0, y: 0, z: 0 };
const _hit = {};
let vehicleIds = 1;

class Vehicle {
  constructor(game, typeKey, color) {
    this.id = vehicleIds++;
    this.game = game;
    this.typeKey = typeKey;
    const t = (this.type = VEHICLE_TYPES[typeKey]);
    this.color = color ?? pick(t.colors);
    this.model = buildVehicleModel(t, this.color);
    this.mesh = this.model.group;
    this.mesh.rotation.order = 'YXZ';
    game.scene.add(this.mesh);
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.heading = 0;
    this.yawRate = 0;
    this.steerAngle = 0;
    this.pitch = 0; this.roll = 0;
    this.sp = 0; this.spv = 0; this.sr = 0; this.srv = 0;
    this.lastVf = 0;
    this.health = 1000;
    this.destroyed = false;
    this.burn = 0;
    this.inWater = 0;
    this.driver = null;       // 'player' | 'npc' | 'cop' | 'remote' | 'mission' | null
    this.mode = 'parked';     // parked | physics | traffic | remote
    this.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, pitch: 0, roll: 0, yaw: 0, lift: 0 };
    this.isAir = !!t.air;
    this.isBike = !!t.bike;
    this.isPolice = !!t.police;
    this.engineOn = false;
    this.siren = false;
    this.lights = false;
    this.slip = 0;
    this.onGround = true;
    this.airSpeed = 0; this.throttleLevel = 0; this.airPitch = 0; this.airRoll = 0; this.sink = 0;
    this.rotor = 0; this.tiltP = 0; this.tiltR = 0;
    this.deformed = false;
    this.missionTag = null;
    this.lastAttacker = null;
    this.skidT = 0;
    this.lastImpactT = 0;
    this.radius = Math.max(t.wid, this.isAir ? 2.2 : 0) / 2;
    const n = this.isAir ? 1 : Math.max(2, Math.round(t.len / t.wid));
    this.circles = [];
    const r = this.isAir ? (t.air === 'heli' ? 2.2 : 2.5) : (t.wid / 2) * 0.96;
    for (let i = 0; i < n; i++) {
      const o = n === 1 ? 0 : -t.len / 2 + r + ((t.len - 2 * r) * i) / (n - 1);
      this.circles.push({ o, r });
    }
    this.boundR = Math.hypot(t.len / 2, t.wid / 2);
  }

  get speed() { return Math.hypot(this.vel.x, this.vel.z); }
  get forwardSpeed() { return this.vel.x * Math.sin(this.heading) + this.vel.z * Math.cos(this.heading); }
  get position() { return this.pos; }

  place(x, z, heading = 0, y = null) {
    this.pos.set(x, 0, z);
    this.pos.y = y ?? this.game.physics.groundHeight(x, z, 200, 0.5);
    if (y !== null && y !== undefined) this.pos.y = this.game.physics.groundHeight(x, z, y + 0.5, 1);
    this.heading = heading;
    this.vel.set(0, 0, 0);
    this.yawRate = 0;
    this.syncMesh(0);
    return this;
  }

  doorPos(out = new THREE.Vector3()) {
    const s = this.type.wid / 2 + 0.9;
    return out.set(this.pos.x + Math.cos(this.heading) * s, this.pos.y, this.pos.z - Math.sin(this.heading) * s);
  }

  update(dt) {
    if (this.mode === 'traffic' || this.mode === 'remote') return;
    if (this.mode === 'parked' && this.speed < 0.01 && this.pos.y > -50) return;
    if (this.type.air === 'plane') this.updatePlane(dt);
    else if (this.type.air === 'heli') this.updateHeli(dt);
    else this.updateCar(dt);
  }

  // ------------------------------------------------------------- cars
  updateCar(dt) {
    const t = this.type, c = this.controls, phys = this.game.physics;
    const sh = Math.sin(this.heading), ch = Math.cos(this.heading);
    let vf = this.vel.x * sh + this.vel.z * ch;
    let vl = this.vel.x * ch - this.vel.z * sh;
    const dead = this.destroyed || this.inWater > 1.2;
    const thr = dead || !this.engineOn ? 0 : c.throttle;
    const brk = dead ? 0 : c.brake;
    const g0 = phys.groundHeight(this.pos.x, this.pos.z, this.pos.y + 0.2, 0.9);
    this.onGround = this.pos.y <= g0 + 0.1;
    const hp = 0.55 + 0.45 * (this.health / 1000);
    const wet = this.game.env ? this.game.env.w.rain : 0;
    if (this.onGround) {
      let a = 0;
      if (thr > 0) {
        if (vf < -0.5) a += t.brake * thr;
        else a += t.accel * hp * thr * Math.max(0, 1 - Math.pow(Math.max(0, vf) / t.maxSpeed, 2.2));
      }
      if (brk > 0) {
        if (vf > 0.5) a -= t.brake * brk;
        else if (vf > -t.maxSpeed * 0.28) a -= t.accel * 0.55 * brk;
      }
      if (c.handbrake) a -= Math.sign(vf) * Math.min(Math.abs(vf) / Math.max(dt, 1e-3), 7);
      const drag = 0.35 + 0.00055 * vf * vf * (60 / t.maxSpeed);
      if (thr === 0 || vf < 0) a -= Math.sign(vf) * Math.min(Math.abs(vf) / Math.max(dt, 1e-3), drag);
      vf += a * dt;
      vf -= 9.81 * Math.sin(this.pitch) * dt;
      const maxSteer = t.steer / (1 + Math.abs(vf) / 24);
      this.steerAngle = damp(this.steerAngle, (dead ? 0 : c.steer) * maxSteer, 9, dt);
      const target = (vf * Math.tan(this.steerAngle)) / t.wb;
      const grip = t.grip * (c.handbrake ? 0.2 : 1) * (0.75 + 0.25 * hp) * (1 - wet * 0.28);
      let yt = target;
      if (c.handbrake && Math.abs(vf) > 6) yt += c.steer * Math.min(Math.abs(vf), 18) * 0.07;
      this.yawRate = damp(this.yawRate, yt, grip * 0.9, dt);
      vl *= Math.exp(-grip * dt);
      this.slip = Math.abs(vl) + (c.handbrake && Math.abs(vf) > 5 ? 4 : 0) + (thr > 0.9 && vf < 7 && vf > 0.2 && t.accel > 10 ? 4 : 0);
    } else {
      this.yawRate *= Math.exp(-0.6 * dt);
      this.slip = 0;
    }
    this.heading += this.yawRate * dt;
    this.vel.x = sh * vf + ch * vl;
    this.vel.z = ch * vf - sh * vl;

    // water
    if (g0 < WATER_LEVEL - 0.4 && this.pos.y < WATER_LEVEL + 0.2) {
      if (this.inWater === 0 && this.game.fx) this.game.fx.emit('splash', this.pos.x, WATER_LEVEL, this.pos.z, { count: 30 });
      this.inWater += dt;
      this.vel.multiplyScalar(Math.exp(-2.2 * dt));
      this.vel.y = Math.max(this.vel.y, -1.2);
      if (this.inWater > 4 && !this.destroyed) { this.destroyed = true; this.health = 0; this.engineOn = false; }
    } else this.inWater = 0;

    // vertical
    this.vel.y -= 16 * dt;
    this.pos.addScaledVector(this.vel, dt);
    const g1 = phys.groundHeight(this.pos.x, this.pos.z, this.pos.y + 0.2, 0.9);
    if (this.pos.y <= g1) {
      if (this.vel.y < -10 && !this.inWater) this.damage((-this.vel.y - 10) * 30, null, null);
      this.pos.y = g1;
      this.vel.y = Math.max(0, this.vel.y * -0.1);
    }
    // terrain attitude
    if (this.onGround) {
      const L = t.wb * 0.5, W = t.wid * 0.45;
      const hf = phys.groundHeight(this.pos.x + sh * L, this.pos.z + ch * L, this.pos.y + 1, 1);
      const hr = phys.groundHeight(this.pos.x - sh * L, this.pos.z - ch * L, this.pos.y + 1, 1);
      const hlft = phys.groundHeight(this.pos.x + ch * W, this.pos.z - sh * W, this.pos.y + 1, 1);
      const hrgt = phys.groundHeight(this.pos.x - ch * W, this.pos.z + sh * W, this.pos.y + 1, 1);
      this.pitch = damp(this.pitch, clamp(Math.atan2(hf - hr, 2 * L), -0.6, 0.6), 12, dt);
      this.roll = damp(this.roll, clamp(Math.atan2(hlft - hrgt, 2 * W), -0.5, 0.5), 12, dt);
    } else {
      this.pitch = damp(this.pitch, clamp(-this.vel.y * 0.02, -0.4, 0.4), 2, dt);
    }
    this.collideStatic(dt);
    if (this.pos.y < -60) { this.destroyed = true; this.health = 0; }
  }

  collideStatic() {
    const phys = this.game.physics;
    const sh = Math.sin(this.heading), ch = Math.cos(this.heading);
    const t = this.type;
    for (const c of this.circles) {
      const ox = sh * c.o, oz = ch * c.o;
      _c.x = this.pos.x + ox; _c.y = this.pos.y + 0.25; _c.z = this.pos.z + oz;
      const bx = _c.x, bz = _c.z;
      const h = phys.resolveCircle(_c, c.r, t.hgt, _hit);
      if (!h) continue;
      this.pos.x += _c.x - bx;
      this.pos.z += _c.z - bz;
      const vn = this.vel.x * h.nx + this.vel.z * h.nz;
      if (vn < 0) {
        const e = 0.22;
        const dvx = -(1 + e) * vn * h.nx, dvz = -(1 + e) * vn * h.nz;
        this.vel.x += dvx; this.vel.z += dvz;
        this.vel.x *= 0.96; this.vel.z *= 0.96;
        const I = (t.len * t.len) / 9;
        this.yawRate += clamp((oz * dvx - ox * dvz) / I, -2, 2) * 0.5;
        const imp = -vn;
        if (this.isAir && imp > 8) { this.damage(2000, null, null); return; }
        if (imp > 4.5) {
          const lx = (h.nx * ch - h.nz * sh) * -c.r, lz = (h.nx * sh + h.nz * ch) * -c.r + c.o;
          this.damage((imp - 4) * 16, { x: lx, y: 0.6, z: lz }, null);
          this.onImpact(imp, _c.x - h.nx * c.r, this.pos.y + 0.6, _c.z - h.nz * c.r);
        }
      }
    }
  }

  onImpact(strength, x, y, z) {
    const g = this.game;
    const now = performance.now();
    if (now - this.lastImpactT < 120) return;
    this.lastImpactT = now;
    if (g.fx) g.fx.emit('spark', x, y, z, { count: Math.min(30, Math.floor(strength * 2)) });
    if (g.audio) g.audio.impact(strength, this.pos);
    if (this.driver === 'player' && g.cameraCtl) g.cameraCtl.shake(Math.min(1, strength / 25));
    if (this.isBike && this.driver === 'player' && strength > 13 && g.player) g.player.ejectFromVehicle(this, strength);
  }

  damage(amount, localPoint, attacker) {
    if (this.destroyed) return;
    if (attacker) this.lastAttacker = attacker;
    this.health -= amount;
    if (localPoint && amount > 20) this.deform(localPoint, Math.min(1, amount / 300));
    if (this.health <= 0) this.explode(attacker || this.lastAttacker);
  }

  deform(p, s) {
    const bm = this.model.bodyMesh;
    if (!bm || this.isAir) return;
    if (!this.deformed) { bm.geometry = bm.geometry.clone(); this.deformed = true; }
    const pos = bm.geometry.attributes.position;
    const r = 1.2;
    let changed = false;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const d = Math.hypot(x - p.x, (y - p.y) * 0.7, z - p.z);
      if (d > r) continue;
      const k = (1 - d / r) * s * 0.28;
      const len = Math.hypot(x, z * 0.4) || 1;
      pos.setXYZ(i, x - (x / len) * k, y - k * 0.3, z - (z / Math.abs(z || 1)) * k * 0.6);
      changed = true;
    }
    if (changed) { pos.needsUpdate = true; bm.geometry.computeVertexNormals(); }
  }

  explode(attacker) {
    if (this.destroyed && this.exploded) return;
    this.destroyed = true;
    this.exploded = true;
    this.health = 0;
    this.engineOn = false;
    this.siren = false;
    this.vel.y += 7;
    this.yawRate += rand(-2, 2);
    this.mesh.traverse((o) => {
      if (o.isMesh && o.material && o.material !== charred && !o.material.blending) {
        if (o.material.isMeshPhysicalMaterial || o.material.isMeshStandardMaterial) o.material = charred;
      }
    });
    if (this.model.beam) this.model.beam.visible = false;
    if (this.game.combat) this.game.combat.explosion(this.pos.x, this.pos.y + 0.8, this.pos.z, attacker, this);
  }

  // ------------------------------------------------------------- planes
  updatePlane(dt) {
    const t = this.type, c = this.controls, phys = this.game.physics;
    const dead = this.destroyed;
    if (!dead && this.engineOn) this.throttleLevel = clamp(this.throttleLevel + c.throttle * 0.45 * dt, 0, 1);
    else this.throttleLevel = Math.max(0, this.throttleLevel - dt * 0.5);
    const thrust = t.accel * this.throttleLevel;
    const drag = t.accel * Math.pow(this.airSpeed / t.maxSpeed, 2);
    this.airSpeed += (thrust - drag - 9.81 * Math.sin(this.airPitch)) * dt;
    if (this.onGround && this.throttleLevel < 0.05 && c.throttle < 0) this.airSpeed -= 8 * dt;
    if (this.onGround) this.airSpeed -= Math.sign(this.airSpeed) * Math.min(Math.abs(this.airSpeed), 0.6 * dt);
    this.airSpeed = clamp(this.airSpeed, -3, t.maxSpeed * 1.15);
    const liftF = clamp((this.airSpeed - t.stall * 0.65) / (t.stall * 0.35), 0, 1);
    const g = phys.groundHeight(this.pos.x, this.pos.z, this.pos.y + 1, 1.5);
    if (this.onGround) {
      this.airRoll = damp(this.airRoll, 0, 6, dt);
      this.heading += -c.roll * 0.7 * dt * clamp(Math.abs(this.airSpeed) / 6, 0, 1) - c.yaw * 0.5 * dt * clamp(this.airSpeed / 6, 0, 1);
      if (liftF > 0.85 && c.pitch > 0) this.airPitch = Math.min(0.35, this.airPitch + c.pitch * 0.6 * dt);
      else this.airPitch = damp(this.airPitch, 0, 4, dt);
    } else {
      const ctrl = 0.35 + 0.65 * liftF;
      this.airPitch += c.pitch * 0.95 * t.turn * dt * ctrl * Math.cos(this.airRoll);
      this.airRoll += c.roll * 1.7 * t.turn * dt * ctrl;
      if (c.roll === 0) this.airRoll = damp(this.airRoll, 0, 0.6, dt);
      if (liftF < 0.5) this.airPitch = damp(this.airPitch, -0.5, 0.8, dt);
      this.airRoll = clamp(this.airRoll, -1.35, 1.35);
      this.airPitch = clamp(this.airPitch, -1.2, 1.2);
      this.heading -= (Math.tan(this.airRoll) * 9.81 / Math.max(this.airSpeed, 18)) * 0.9 * dt;
      this.heading -= c.yaw * 0.35 * dt;
      this.heading += c.pitch * Math.sin(this.airRoll) * -0.3 * dt;
    }
    const cp = Math.cos(this.airPitch);
    this.sink = liftF >= 0.98 ? damp(this.sink, 0, 2, dt) : this.sink + 9.81 * (1 - liftF) * dt;
    if (this.onGround) this.sink = 0;
    this.vel.set(Math.sin(this.heading) * cp * this.airSpeed, Math.sin(this.airPitch) * this.airSpeed - this.sink, Math.cos(this.heading) * cp * this.airSpeed);
    this.pos.addScaledVector(this.vel, dt);
    const g2 = phys.groundHeight(this.pos.x, this.pos.z, this.pos.y + 1, 2);
    const gearH = 0;
    if (this.pos.y <= g2 + gearH) {
      if (!this.onGround && (this.vel.y < -7 || Math.abs(this.airRoll) > 0.45 || this.airPitch < -0.25)) this.explode(null);
      this.pos.y = g2 + gearH;
      this.onGround = true;
      this.vel.y = 0;
      if (this.airPitch < 0) this.airPitch = 0;
    } else if (this.pos.y > g2 + 0.4) this.onGround = false;
    if (this.pos.y < WATER_LEVEL && g < WATER_LEVEL) { this.explode(null); this.inWater = 5; }
    void g;
    this.collideStatic(dt);
    const lim = 1480;
    if (Math.abs(this.pos.x) > lim || Math.abs(this.pos.z) > lim) { this.heading += Math.PI * dt * 0.5; }
    this.pitch = this.airPitch; this.roll = this.airRoll;
  }

  // ------------------------------------------------------------- helicopters
  updateHeli(dt) {
    const c = this.controls, phys = this.game.physics, t = this.type;
    const run = this.engineOn && !this.destroyed;
    this.rotor = clamp(this.rotor + (run ? dt / 2.5 : -dt / 5), 0, 1);
    const pw = this.rotor >= 0.85 ? 1 : 0;
    this.tiltP = damp(this.tiltP, c.pitch * 0.35 * pw, 3, dt);
    this.tiltR = damp(this.tiltR, c.roll * 0.3 * pw, 3, dt);
    const sh = Math.sin(this.heading), ch = Math.cos(this.heading);
    const af = this.tiltP * 30, ar = this.tiltR * 26;
    if (!this.onGround || c.lift > 0) {
      this.vel.x += (sh * af - ch * ar) * dt;
      this.vel.z += (ch * af + sh * ar) * dt;
    }
    const drag = Math.exp(-0.55 * dt);
    this.vel.x *= drag; this.vel.z *= drag;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs > t.maxSpeed) { this.vel.x *= t.maxSpeed / hs; this.vel.z *= t.maxSpeed / hs; }
    const vyT = pw ? c.lift * 9 : -14 * (1 - this.rotor);
    this.vel.y = damp(this.vel.y, vyT, pw ? 2.2 : 0.8, dt);
    this.heading += c.yaw * 1.3 * dt * pw;
    this.pos.addScaledVector(this.vel, dt);
    const g = phys.groundHeight(this.pos.x, this.pos.z, this.pos.y + 0.5, 1.5);
    if (this.pos.y <= g) {
      if (!this.onGround && this.vel.y < -9) this.explode(null);
      this.pos.y = g;
      this.vel.y = Math.max(0, this.vel.y);
      this.onGround = true;
      this.vel.x *= Math.exp(-4 * dt); this.vel.z *= Math.exp(-4 * dt);
    } else if (this.pos.y > g + 0.3) this.onGround = false;
    if (this.pos.y < WATER_LEVEL - 0.5) { this.inWater += dt; this.vel.multiplyScalar(0.9); if (this.inWater > 2) this.explode(null); }
    const before = hs;
    const h = phys.resolveCircle({ x: this.pos.x, y: this.pos.y + 0.5, z: this.pos.z }, 0.01, 2, _hit);
    if (h && before > 8) this.explode(null);
    else this.collideStatic(dt);
    this.pitch = -this.tiltP; this.roll = this.tiltR;
  }

  // ------------------------------------------------------------- visuals
  syncMesh(dt) {
    const m = this.model, t = this.type;
    this.mesh.position.copy(this.pos);
    // LOD: hide small parts and wheel shadows far from the camera
    const cam = this.game.gfx.camera.position;
    const far = (cam.x - this.pos.x) ** 2 + (cam.z - this.pos.z) ** 2 > 110 * 110;
    if (far !== this.lodFar) {
      this.lodFar = far;
      for (const d of m.details) d.visible = !far;
      for (const w of m.wheels) w.spin.children.forEach((c) => (c.castShadow = !far));
    }
    if (this.isAir) {
      this.mesh.rotation.set(-this.pitch, this.heading, this.roll);
      if (m.prop) m.prop.rotation.z += (this.engineOn ? 8 + this.throttleLevel * 50 : 0) * dt;
      if (m.rotor) m.rotor.rotation.y += this.rotor * 28 * dt;
      if (m.tailRotor) m.tailRotor.rotation.x += this.rotor * 40 * dt;
    } else {
      const vf = this.forwardSpeed;
      if (dt > 0) {
        const along = (vf - this.lastVf) / dt;
        this.lastVf = vf;
        const lat = vf * this.yawRate;
        const k = 120, d = 14;
        const tp = clamp(-along * 0.006 * t.roll, -0.08, 0.08);
        const tr = clamp(lat * 0.006 * t.roll, -0.09, 0.09);
        this.spv += ((tp - this.sp) * k - this.spv * d) * dt;
        this.sp += this.spv * dt;
        this.srv += ((tr - this.sr) * k - this.srv * d) * dt;
        this.sr += this.srv * dt;
      }
      let roll = this.roll;
      if (this.isBike) roll = this.onGround ? -clamp(Math.atan((vf * this.yawRate) / 9.81) * 0.9, -0.7, 0.7) : roll;
      this.mesh.rotation.set(-this.pitch, this.heading, roll);
      m.body.rotation.set(this.sp, 0, this.isBike ? 0 : this.sr);
      for (const w of m.wheels) {
        w.spin.rotation.x += (vf / t.wheelR) * dt;
        if (w.front) w.pivot.rotation.y = this.steerAngle;
      }
      // skids & tyre smoke
      const g = this.game;
      if (this.slip > 3.5 && this.onGround && this.speed > 3 && g.fx) {
        this.skidT -= dt;
        if (this.skidT <= 0) {
          this.skidT = 0.03;
          const sh = Math.sin(this.heading), ch = Math.cos(this.heading);
          const rz = -t.wb / 2, w2 = this.isBike ? 0 : t.wid / 2 - 0.25;
          for (const s of this.isBike ? [0] : [-1, 1]) {
            const x = this.pos.x + sh * rz + ch * s * w2, z = this.pos.z + ch * rz - sh * s * w2;
            g.fx.addSkid(x, this.pos.y, z, this.heading);
            if (Math.random() < 0.5) g.fx.emit('tire', x, this.pos.y + 0.3, z, { vx: this.vel.x, vz: this.vel.z });
          }
        }
      }
    }
    // lights
    const night = this.game.env ? this.game.env.night : 0;
    const braking = this.controls.brake > 0 && this.forwardSpeed > 0.5;
    const lit = !this.destroyed && (this.driver || this.mode === 'traffic');
    if (m.tailMat) m.tailMat.emissiveIntensity = this.destroyed ? 0 : braking ? 4 : lit && night > 0.3 ? 1.2 : 0.25;
    if (m.beam) m.beam.material.opacity = 0.45 * night;
    if (m.beam) m.beam.visible = !!lit && night > 0.2;
    if (m.sirens) {
      const on = this.siren && !this.destroyed;
      const ph = Math.floor(performance.now() / 140) % 4;
      m.sirens.red.emissiveIntensity = on && (ph === 0 || ph === 2) ? 6 : 0;
      m.sirens.blue.emissiveIntensity = on && (ph === 1 || ph === 3) ? 6 : 0;
    }
    // damage fx
    const g = this.game;
    if (g.fx && dt > 0 && !this.inWater) {
      const front = this.isAir ? 0 : t.len * 0.32;
      const sh = Math.sin(this.heading), ch = Math.cos(this.heading);
      const ex = this.pos.x + sh * front, ez = this.pos.z + ch * front, ey = this.pos.y + t.hgt * 0.7;
      if (this.destroyed) {
        if (Math.random() < dt * 8) g.fx.emit('smoke', ex, ey, ez, { dark: 0.9 });
        if (this.exploded && this.burnOut === undefined) this.burnOut = 8;
        if (this.burnOut > 0) { this.burnOut -= dt; if (Math.random() < dt * 30) g.fx.emit('fire', ex, ey - 0.3, ez); }
      } else if (this.health < 420) {
        if (Math.random() < dt * (this.health < 250 ? 14 : 6)) g.fx.emit('smoke', ex, ey, ez, { dark: this.health < 250 ? 0.8 : 0.2 });
        if (this.health < 160) {
          this.burn += dt;
          if (Math.random() < dt * 25) g.fx.emit('fire', ex, ey, ez);
          if (this.burn > 6) this.explode(this.lastAttacker);
        }
      }
    }
    void lerp; void vehicleSharedMaterials;
  }

  dispose() {
    this.game.scene.remove(this.mesh);
  }
}

return { Vehicle };
})();

// ---- vehicles/VehicleManager.js
const { VehicleManager } = (() => {
// Owns every vehicle: pooled spawning, per-frame simulation, vehicle-vehicle
// impulses, vehicle-pedestrian/player hits, parked cars around the player and
// the player's real headlights.


class VehicleManager {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.pool = new Map();
    this.grid = new DynamicGrid(16);
    this._q = [];
    this.parkedActive = new Map(); // spot -> vehicle
    this.parkTimer = 0;
    // player headlights
    this.spots = [];
    for (const s of [-1, 1]) {
      const l = new THREE.SpotLight(0xfff1d8, 0, 70, 0.5, 0.45, 1.4);
      l.position.set(s * 0.7, 0.8, 2);
      l.target.position.set(s * 0.7, 0, 22);
      this.spots.push(l);
    }
    this.spotOwner = null;
  }

  spawn(typeKey, x, z, heading = 0, opts = {}) {
    let v = null;
    const pool = this.pool.get(typeKey);
    if (pool && pool.length && opts.color === undefined) {
      v = pool.pop();
      this.game.scene.add(v.mesh);
      this.reset(v);
    } else v = new Vehicle(this.game, typeKey, opts.color);
    v.mode = opts.mode || 'parked';
    v.driver = opts.driver || null;
    v.place(x, z, heading, opts.y);
    this.list.push(v);
    return v;
  }

  reset(v) {
    v.health = 1000; v.destroyed = false; v.exploded = false; v.burn = 0; v.burnOut = undefined; v.inWater = 0;
    v.vel.set(0, 0, 0); v.yawRate = 0; v.engineOn = false; v.siren = false; v.controls.throttle = 0; v.controls.brake = 0;
    v.controls.steer = 0; v.controls.handbrake = false; v.missionTag = null; v.traffic = null; v.ai = null; v.lastAttacker = null;
    v.airSpeed = 0; v.throttleLevel = 0; v.airPitch = 0; v.airRoll = 0; v.rotor = 0; v.sink = 0; v.onGround = true;
    v.pitch = 0; v.roll = 0; v.sp = 0; v.sr = 0; v.spv = 0; v.srv = 0; v.police = null; v.parkSpot = null;
  }

  remove(v) {
    const i = this.list.indexOf(v);
    if (i < 0) return;
    this.list.splice(i, 1);
    if (this.spotOwner === v) this.detachLights();
    if (v.parkSpot) { this.parkedActive.delete(v.parkSpot); v.parkSpot = null; }
    this.game.scene.remove(v.mesh);
    if (v.destroyed || v.deformed) { return; } // do not recycle wrecks
    if (!this.pool.has(v.typeKey)) this.pool.set(v.typeKey, []);
    const p = this.pool.get(v.typeKey);
    if (p.length < 8) p.push(v);
  }

  attachLights(v) {
    if (this.spotOwner === v) return;
    this.detachLights();
    if (v.isAir) return;
    for (const l of this.spots) { v.mesh.add(l); v.mesh.add(l.target); }
    this.spots[0].position.set(0.6, 0.8, v.type.len / 2); this.spots[0].target.position.set(0.6, 0, v.type.len / 2 + 20);
    this.spots[1].position.set(-0.6, 0.8, v.type.len / 2); this.spots[1].target.position.set(-0.6, 0, v.type.len / 2 + 20);
    this.spotOwner = v;
  }
  detachLights() {
    if (!this.spotOwner) return;
    for (const l of this.spots) { l.parent && l.parent.remove(l); l.target.parent && l.target.parent.remove(l.target); }
    this.spotOwner = null;
  }

  nearest(x, z, r, filter) {
    let best = null, bd = r * r;
    for (const v of this.list) {
      const d = (v.pos.x - x) ** 2 + (v.pos.z - z) ** 2;
      if (d < bd && (!filter || filter(v))) { bd = d; best = v; }
    }
    return best;
  }

  update(dt) {
    const g = this.game;
    const { headMat } = vehicleSharedMaterials();
    headMat.emissiveIntensity = 0.5 + g.env.night * 4;
    for (const v of this.list) v.update(dt);
    this.collide(dt);
    for (const v of this.list) v.syncMesh(dt);
    // player's real headlights
    const pv = g.player.vehicle;
    if (pv && !pv.destroyed) {
      this.attachLights(pv);
      const on = g.env.night > 0.25 || pv.lights;
      for (const l of this.spots) l.intensity = on ? 90 : 0;
    } else this.detachLights();
    this.parkTimer -= dt;
    if (this.parkTimer <= 0) { this.parkTimer = 1; this.manageParked(); this.cull(); }
  }

  cull() {
    const p = this.game.player.position;
    for (const v of [...this.list]) {
      if (v === this.game.player.vehicle || v.missionTag || v.mode === 'traffic' || v.mode === 'remote' || v.police) continue;
      if (v.keep) continue;
      const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
      if (d > (v.destroyed ? 260 : 380)) this.remove(v);
    }
  }

  manageParked() {
    const g = this.game, p = g.player.position;
    const density = g.settings.get('trafficDensity');
    const spots = g.city.parking;
    let count = 0;
    for (const s of spots) {
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      const active = this.parkedActive.get(s);
      if (d < 170 && !active) {
        if (s.empty === undefined) s.empty = Math.random() > 0.55 * density + (s.kind === 'police' || s.kind === 'taxi' ? 0.4 : 0);
        if (s.empty || count > 40) continue;
        if (this.nearest(s.x, s.z, 4)) continue;
        const type = pick(PARKED_MIX[s.kind] || PARKED_MIX.any);
        const v = this.spawn(type, s.x, s.z, s.heading, { y: s.y });
        v.parkSpot = s;
        this.parkedActive.set(s, v);
        count++;
      } else if (active && d > 230) {
        if (active !== g.player.vehicle && active.mode === 'parked' && !active.missionTag) {
          this.remove(active);
          s.empty = undefined;
        } else this.parkedActive.delete(s);
      }
      if (active && active.mode !== 'parked') { this.parkedActive.delete(s); active.parkSpot = null; }
    }
  }

  collide() {
    const g = this.game;
    const grid = this.grid;
    grid.clear();
    for (const v of this.list) grid.insert(v, v.pos.x, v.pos.z);
    const q = this._q;
    for (const a of this.list) {
      if (a.mode === 'parked' && a.speed < 0.1) continue;
      grid.query(a.pos.x, a.pos.z, 14, q);
      for (const b of q) {
        if (b === a || (b.id < a.id && !(b.mode === 'parked' && b.speed < 0.1))) continue;
        if (Math.abs(a.pos.y - b.pos.y) > 3) continue;
        const dx0 = b.pos.x - a.pos.x, dz0 = b.pos.z - a.pos.z;
        if (dx0 * dx0 + dz0 * dz0 > (a.boundR + b.boundR) ** 2) continue;
        this.pair(a, b);
      }
    }
    // pedestrians & player on foot
    const peds = g.peds;
    for (const v of this.list) {
      const sp = v.speed;
      if (sp < 1.5) continue;
      const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
      for (const c of v.circles) {
        const cx = v.pos.x + sh * c.o, cz = v.pos.z + ch * c.o;
        if (peds) peds.vehicleSweep(v, cx, cz, c.r + 0.35);
        const pl = g.player;
        if (!pl.vehicle && pl.alive) {
          const dx = pl.position.x - cx, dz = pl.position.z - cz;
          if (dx * dx + dz * dz < (c.r + 0.4) ** 2 && Math.abs(pl.position.y - v.pos.y) < 2) pl.hitByVehicle(v);
        }
      }
    }
  }

  pair(a, b) {
    const sa = Math.sin(a.heading), ca = Math.cos(a.heading);
    const sb = Math.sin(b.heading), cb = Math.cos(b.heading);
    let best = null;
    for (const c1 of a.circles) {
      const ax = a.pos.x + sa * c1.o, az = a.pos.z + ca * c1.o;
      for (const c2 of b.circles) {
        const bx = b.pos.x + sb * c2.o, bz = b.pos.z + cb * c2.o;
        const dx = bx - ax, dz = bz - az;
        const d = Math.hypot(dx, dz), r = c1.r + c2.r;
        if (d < r && (!best || r - d > best.pen)) best = { pen: r - d, nx: d > 1e-4 ? dx / d : 1, nz: d > 1e-4 ? dz / d : 0, px: (ax + bx) / 2, pz: (az + bz) / 2, oa: c1.o, ob: c2.o };
      }
    }
    if (!best) return;
    const ma = a.mode === 'traffic' && b.mode !== 'traffic' ? a.type.mass * 3 : a.type.mass;
    const mb = b.mode === 'traffic' && a.mode !== 'traffic' ? b.type.mass * 3 : b.type.mass;
    const ia = 1 / ma, ib = 1 / mb, it = ia + ib;
    // separate
    a.pos.x -= best.nx * best.pen * (ia / it); a.pos.z -= best.nz * best.pen * (ia / it);
    b.pos.x += best.nx * best.pen * (ib / it); b.pos.z += best.nz * best.pen * (ib / it);
    const rv = (b.vel.x - a.vel.x) * best.nx + (b.vel.z - a.vel.z) * best.nz;
    if (rv >= 0) return;
    const e = 0.25;
    const j = (-(1 + e) * rv) / it;
    a.vel.x -= best.nx * j * ia; a.vel.z -= best.nz * j * ia;
    b.vel.x += best.nx * j * ib; b.vel.z += best.nz * j * ib;
    // spin
    const ra = { x: sa * best.oa, z: ca * best.oa }, rb = { x: sb * best.ob, z: cb * best.ob };
    a.yawRate += clamp((ra.z * -best.nx * j * ia - ra.x * -best.nz * j * ia) / ((a.type.len ** 2) / 9), -1.5, 1.5);
    b.yawRate += clamp((rb.z * best.nx * j * ib - rb.x * best.nz * j * ib) / ((b.type.len ** 2) / 9), -1.5, 1.5);
    const imp = -rv;
    for (const v of [a, b]) {
      if (v.mode === 'parked' || (v.mode === 'traffic' && imp > 2.5)) {
        if (v.mode === 'traffic' && this.game.traffic) this.game.traffic.detach(v, imp > 6);
        v.mode = 'physics';
      }
    }
    if (imp > 4) {
      const attackerA = b.driver === 'player' ? 'player' : null, attackerB = a.driver === 'player' ? 'player' : null;
      a.damage((imp - 3) * 14 * (mb / (ma + mb)) * 2, { x: 0, y: 0.6, z: best.oa }, attackerA);
      b.damage((imp - 3) * 14 * (ma / (ma + mb)) * 2, { x: 0, y: 0.6, z: best.ob }, attackerB);
      a.onImpact(imp, best.px, a.pos.y + 0.7, best.pz);
      if ((a.driver === 'player' || b.driver === 'player') && this.game.police) {
        const other = a.driver === 'player' ? b : a;
        if (other.isPolice && imp > 6) this.game.police.reportCrime('assaultCop', other.pos, 1);
      }
    }
  }
}


return { VehicleManager };
})();

// ---- combat/Combat.js
const { Combat, segCylinder } = (() => {
// Projectiles (bullets, pellets, grenades), hit detection against
// pedestrians / vehicles / player / world, explosions and pickups.


const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _r = new THREE.Vector3();

class Combat {
  constructor(game) {
    this.game = game;
    this.bullets = [];
    this.grenades = [];
    this.pickups = [];
    this.grenadeGeo = new THREE.SphereGeometry(0.09, 8, 6);
    this.grenadeMat = new THREE.MeshStandardMaterial({ color: 0x3b4a2a, roughness: 0.6 });
    this.pickupGeos = {
      cash: new THREE.BoxGeometry(0.45, 0.12, 0.25),
      health: new THREE.BoxGeometry(0.4, 0.4, 0.4),
      armor: new THREE.CylinderGeometry(0.28, 0.28, 0.12, 12).rotateX(Math.PI / 2),
      ammo: new THREE.BoxGeometry(0.4, 0.25, 0.25),
      weapon: new THREE.BoxGeometry(0.12, 0.2, 0.7),
      package: new THREE.OctahedronGeometry(0.5, 0),
    };
    const em = (c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.6, roughness: 0.4 });
    this.pickupMats = { cash: em(0x3fbf5f), health: em(0xff4757), armor: em(0x3c8dff), ammo: em(0xc8a24a), weapon: em(0xffa502), package: em(0xb25dff) };
  }

  // owner: 'player' | ped object | vehicle | 'remote'
  fire(owner, origin, dir, weapon, spread = weapon.spread || 0.02) {
    const g = this.game;
    const pellets = weapon.pellets || 1;
    for (let i = 0; i < pellets; i++) {
      const d = _r.copy(dir);
      d.x += (Math.random() - 0.5) * spread * 2;
      d.y += (Math.random() - 0.5) * spread * 2;
      d.z += (Math.random() - 0.5) * spread * 2;
      d.normalize();
      this.bullets.push({ x: origin.x, y: origin.y, z: origin.z, vx: d.x * weapon.speed, vy: d.y * weapon.speed, vz: d.z * weapon.speed,
        life: 1.2, dmg: weapon.dmg, owner, tracer: Math.random() < (owner === 'player' ? 0.6 : 0.8), wid: weapon.id });
    }
    g.fx.emit('muzzle', origin.x, origin.y, origin.z);
    g.audio && g.audio.gunshot(weapon.sound || 'pistol', origin);
    if (owner === 'player') {
      g.peds.panic(origin, 55, 'gunfire');
      g.police.reportCrime('gunfire', origin, 1);
      if (g.net && g.net.connected) g.net.sendShot(origin, _a.copy(origin).addScaledVector(dir, 80));
    }
  }

  throwGrenade(owner, pos, vel) {
    const m = new THREE.Mesh(this.grenadeGeo, this.grenadeMat);
    m.castShadow = true;
    this.game.scene.add(m);
    this.grenades.push({ m, pos: pos.clone(), vel: vel.clone(), fuse: 2.6, owner });
  }

  // Segment test against dynamic entities. Returns {t, ped|vehicle|player}
  segmentEntities(ax, ay, az, bx, by, bz, owner, ignoreVehicle) {
    const g = this.game;
    let best = null;
    const ped = g.peds.segmentHit(ax, ay, az, bx, by, bz, owner);
    if (ped) best = ped;
    for (const v of g.vehicles.list) {
      if (v === ignoreVehicle || (owner && owner.vehicle === v) || owner === v) continue;
      const t = segVehicle(v, ax, ay, az, bx, by, bz);
      if (t >= 0 && (!best || t < best.t)) best = { t, vehicle: v };
    }
    const pl = g.player;
    if (owner !== 'player' && pl.alive && !pl.vehicle) {
      const t = segCylinder(pl.position.x, pl.position.y, pl.position.z, 0.4, pl.crouching ? 1.2 : 1.85, ax, ay, az, bx, by, bz);
      if (t >= 0 && (!best || t < best.t)) best = { t, player: true };
    }
    if (owner !== 'player' && pl.alive && pl.vehicle && pl.vehicle.type.bike) {
      const t = segCylinder(pl.position.x, pl.position.y, pl.position.z, 0.5, 1.9, ax, ay, az, bx, by, bz);
      if (t >= 0 && (!best || t < best.t)) best = { t, player: true };
    }
    if (g.net && g.net.connected) {
      for (const rp of g.net.remotes.values()) {
        if (owner !== 'player') break;
        const p = rp.pos;
        const t = segCylinder(p.x, p.y, p.z, 0.45, 1.85, ax, ay, az, bx, by, bz);
        if (t >= 0 && (!best || t < best.t)) best = { t, remote: rp };
      }
    }
    return best;
  }

  raycastEntities(o, d, maxDist, ignoreVehicle) {
    const h = this.segmentEntities(o.x, o.y, o.z, o.x + d.x * maxDist, o.y + d.y * maxDist, o.z + d.z * maxDist, 'player', ignoreVehicle);
    if (!h) return null;
    return { t: h.t * maxDist, ...h };
  }

  update(dt) {
    const g = this.game;
    const phys = g.physics;
    // bullets
    let n = 0;
    for (const b of this.bullets) {
      b.life -= dt;
      if (b.life <= 0) continue;
      const ax = b.x, ay = b.y, az = b.z;
      const bx = ax + b.vx * dt, by = ay + b.vy * dt, bz = az + b.vz * dt;
      let tw = phys.segmentHit(ax, ay, az, bx, by, bz);
      const gy = baseGround(bx, bz);
      let tg = -1;
      if (by < gy) tg = clamp((ay - baseGround(ax, az)) / Math.max(1e-4, ay - by), 0, 1);
      const owner = b.owner;
      const ignore = owner === 'player' ? g.player.vehicle : null;
      const e = this.segmentEntities(ax, ay, az, bx, by, bz, owner, ignore);
      let t = 2, kind = null;
      if (tw >= 0 && tw < t) { t = tw; kind = 'world'; }
      if (tg >= 0 && tg < t) { t = tg; kind = 'world'; }
      if (e && e.t < t) { t = e.t; kind = 'entity'; }
      const hx = ax + (bx - ax) * Math.min(t, 1), hy = ay + (by - ay) * Math.min(t, 1), hz = az + (bz - az) * Math.min(t, 1);
      if (b.tracer) g.fx.tracer(ax, ay, az, hx, hy, hz);
      if (kind === 'world') {
        g.fx.emit('dust', hx, hy, hz, { count: 4 });
        if (Math.random() < 0.3) g.fx.emit('spark', hx, hy, hz, { count: 2 });
        if (owner === 'player') g.peds.panic(_a.set(hx, hy, hz), 15, 'impact');
        continue;
      }
      if (kind === 'entity') {
        this.applyHit(e, b, hx, hy, hz);
        continue;
      }
      b.x = bx; b.y = by; b.z = bz;
      this.bullets[n++] = b;
    }
    this.bullets.length = n;

    // grenades
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const gr = this.grenades[i];
      gr.fuse -= dt;
      gr.vel.y -= 18 * dt;
      gr.pos.addScaledVector(gr.vel, dt);
      const gy = phys.groundHeight(gr.pos.x, gr.pos.z, gr.pos.y + 0.2, 0.3);
      if (gr.pos.y < gy + 0.09) { gr.pos.y = gy + 0.09; gr.vel.y *= -0.35; gr.vel.x *= 0.6; gr.vel.z *= 0.6; }
      const hit = phys.resolveCircle(gr.pos, 0.1, 0.2, {});
      if (hit) { const vn = gr.vel.x * hit.nx + gr.vel.z * hit.nz; gr.vel.x -= 1.5 * vn * hit.nx; gr.vel.z -= 1.5 * vn * hit.nz; }
      gr.m.position.copy(gr.pos);
      gr.m.rotation.x += dt * 8;
      if (gr.fuse <= 0) {
        g.scene.remove(gr.m);
        this.grenades.splice(i, 1);
        this.explosion(gr.pos.x, gr.pos.y, gr.pos.z, gr.owner, null);
      }
    }
    this.updatePickups(dt);
  }

  applyHit(e, b, x, y, z) {
    const g = this.game;
    const owner = b.owner;
    if (owner === 'player') { g.player.stats.hits++; g.hud && g.hud.hitMarker(); }
    if (e.ped) {
      const head = y - e.ped.y > 1.55;
      g.peds.damage(e.ped, b.dmg * (head ? 2.5 : 1), owner, _a.set(x - b.vx * 0.01, y, z - b.vz * 0.01));
      g.fx.emit('blood', x, y, z, { count: 6 });
    } else if (e.vehicle) {
      const v = e.vehicle;
      g.fx.emit('spark', x, y, z, { count: 5 });
      const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
      const dx = x - v.pos.x, dz = z - v.pos.z;
      const local = { x: dx * ch - dz * sh, y: y - v.pos.y, z: dx * sh + dz * ch };
      v.damage(b.dmg * (v.isAir ? 1.2 : 0.75), local, owner);
      if (owner === 'player' && v.isPolice) g.police.reportCrime('assaultCop', v.pos, 1);
      if (owner === 'player' && v.mode === 'traffic' && Math.random() < 0.3) g.traffic.panic(v);
      g.audio && g.audio.ricochet(v.pos);
    } else if (e.player) {
      const src = _a.set(b.x, b.y, b.z);
      const acc = typeof owner === 'object' && owner && owner.accuracy !== undefined ? 1 : 1;
      g.player.damage(b.dmg * 0.55 * acc, src, 'gun', owner);
      g.fx.emit('blood', x, y, z, { count: 5 });
    } else if (e.remote) {
      g.net.sendHit(e.remote.id, b.dmg * 0.55);
      g.fx.emit('blood', x, y, z, { count: 5 });
    }
  }

  explosion(x, y, z, attacker, sourceVehicle) {
    const g = this.game;
    g.fx.explosion(x, y, z);
    g.audio && g.audio.explosion(new THREE.Vector3(x, y, z));
    const R = 9;
    const d2p = Math.hypot(g.player.position.x - x, g.player.position.y - y, g.player.position.z - z);
    if (g.cameraCtl) g.cameraCtl.shake(clamp(1.2 - d2p / 60, 0, 1.2));
    if (d2p < R && g.player.alive) {
      const k = 1 - d2p / R;
      if (g.player.vehicle && !g.player.vehicle.isBike) g.player.vehicle.damage(k * 400, null, attacker);
      else {
        const away = new THREE.Vector3(g.player.position.x - x, 0, g.player.position.z - z).normalize().multiplyScalar(9 * k);
        away.y = 6 * k;
        if (g.player.vehicle) g.player.exitVehicle(true);
        g.player.knockDown(away, k * 140);
      }
    }
    g.peds.explosion(x, y, z, R, attacker);
    for (const v of g.vehicles.list) {
      if (v === sourceVehicle) continue;
      const d = Math.hypot(v.pos.x - x, v.pos.y - y, v.pos.z - z);
      if (d < R) {
        const k = 1 - d / R;
        v.damage(k * 650, null, attacker);
        if (v.mode === 'traffic' && g.traffic) g.traffic.detach(v, true);
        if (v.mode !== 'remote') {
          if (v.mode === 'parked') v.mode = 'physics';
          v.vel.x += ((v.pos.x - x) / (d || 1)) * 8 * k;
          v.vel.z += ((v.pos.z - z) / (d || 1)) * 8 * k;
          v.vel.y += 5 * k;
        }
      }
    }
    g.peds.panic(new THREE.Vector3(x, y, z), 90, 'explosion');
    if (attacker === 'player') {
      g.police.reportCrime(sourceVehicle && sourceVehicle.isPolice ? 'destroyCop' : 'explosion', new THREE.Vector3(x, y, z), 1);
    }
    g.events.emit('explosion', { x, y, z, attacker, sourceVehicle });
  }

  // ------------------------------------------------------------ pickups
  spawnPickup(kind, x, y, z, amount = 0, weaponId = null, opts = {}) {
    const m = new THREE.Mesh(this.pickupGeos[kind] || this.pickupGeos.cash, this.pickupMats[kind] || this.pickupMats.cash);
    m.position.set(x, y + 0.6, z);
    this.game.scene.add(m);
    const p = { kind, x, y, z, amount, weaponId, mesh: m, life: opts.permanent ? Infinity : 45, t: Math.random() * 6, onCollect: opts.onCollect, label: opts.label };
    this.pickups.push(p);
    return p;
  }
  removePickup(p) {
    const i = this.pickups.indexOf(p);
    if (i >= 0) this.pickups.splice(i, 1);
    this.game.scene.remove(p.mesh);
  }
  updatePickups(dt) {
    const g = this.game, pl = g.player;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.t += dt;
      p.life -= dt;
      p.mesh.rotation.y += dt * 2;
      p.mesh.position.y = p.y + 0.6 + Math.sin(p.t * 3) * 0.12;
      if (p.life <= 0) { this.removePickup(p); continue; }
      if (Math.random() < dt * 4) {
        const c = p.mesh.material.color;
        g.fx.emit('pickup', p.x, p.y + 0.3, p.z, { r: c.r, g: c.g, b: c.b });
      }
      if (!pl.alive) continue;
      const d = Math.hypot(pl.position.x - p.x, pl.position.y - p.y, pl.position.z - p.z);
      if (d < (pl.vehicle ? 2.6 : 1.4)) this.collect(p);
    }
  }
  collect(p) {
    const g = this.game, pl = g.player, hud = g.hud;
    switch (p.kind) {
      case 'cash': pl.money += p.amount; hud.moneyDelta(p.amount); g.audio.cash(); break;
      case 'health':
        if (pl.health >= pl.maxHealth) return;
        pl.health = Math.min(pl.maxHealth, pl.health + (p.amount || 100)); g.audio.pickup(); hud.notify('Health restored', 'info', 2); break;
      case 'armor':
        if (pl.armor >= 100) return;
        pl.armor = Math.min(100, pl.armor + (p.amount || 50)); g.audio.pickup(); hud.notify('Body armor', 'info', 2); break;
      case 'ammo': {
        const id = p.weaponId || (pl.current === 'fists' ? 'pistol' : pl.current);
        pl.give(id, p.amount || WEAPON_BY_ID[id].ammoPack || 24); g.audio.pickup(); hud.notify(`+Ammo: ${WEAPON_BY_ID[id].name}`, 'info', 2); break;
      }
      case 'weapon': pl.give(p.weaponId, p.amount); g.audio.pickup(); hud.notify(`Picked up ${WEAPON_BY_ID[p.weaponId].name}`, 'info', 3); break;
      case 'package': g.audio.pickup(); break;
    }
    if (p.onCollect) p.onCollect(p);
    this.removePickup(p);
  }
}

// segment vs oriented vehicle box, returns t or -1
function segVehicle(v, ax, ay, az, bx, by, bz) {
  const t = v.type;
  const r = v.boundR + 0.5;
  // quick reject using distance from segment to centre
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const L2 = dx * dx + dy * dy + dz * dz || 1;
  const k = clamp(((v.pos.x - ax) * dx + (v.pos.y + t.hgt / 2 - ay) * dy + (v.pos.z - az) * dz) / L2, 0, 1);
  const cx = ax + dx * k - v.pos.x, cy = ay + dy * k - v.pos.y - t.hgt / 2, cz = az + dz * k - v.pos.z;
  if (cx * cx + cy * cy + cz * cz > r * r) return -1;
  const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
  const lx = (x, z) => (x - v.pos.x) * ch - (z - v.pos.z) * sh;
  const lz = (x, z) => (x - v.pos.x) * sh + (z - v.pos.z) * ch;
  const a = [lx(ax, az), ay - v.pos.y, lz(ax, az)];
  const b = [lx(bx, bz), by - v.pos.y, lz(bx, bz)];
  const w = v.isAir ? Math.max(t.wid, 2.4) / 2 : t.wid / 2;
  const mn = [-w, 0.1, -t.len / 2], mx = [w, t.hgt, t.len / 2];
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 3; i++) {
    const d = b[i] - a[i];
    if (Math.abs(d) < 1e-9) { if (a[i] < mn[i] || a[i] > mx[i]) return -1; continue; }
    let u0 = (mn[i] - a[i]) / d, u1 = (mx[i] - a[i]) / d;
    if (u0 > u1) { const tt = u0; u0 = u1; u1 = tt; }
    t0 = Math.max(t0, u0); t1 = Math.min(t1, u1);
    if (t0 > t1) return -1;
  }
  return t0;
}

function segCylinder(px, py, pz, r, h, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dz = bz - az;
  const L2 = dx * dx + dz * dz;
  let t = L2 > 1e-9 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0;
  t = clamp(t, 0, 1);
  const cx = ax + dx * t - px, cz = az + dz * t - pz;
  if (cx * cx + cz * cz > r * r) return -1;
  // back off to the entry point
  const off = Math.sqrt(Math.max(0, r * r - (cx * cx + cz * cz))) / Math.sqrt(Math.max(L2, 1e-9));
  const te = clamp(t - off, 0, 1);
  const y = ay + (by - ay) * te;
  if (y < py || y > py + h) {
    const y2 = ay + (by - ay) * t;
    if (y2 < py || y2 > py + h) return -1;
    return t;
  }
  return te;
}


return { Combat, segCylinder };
})();

// ---- ai/Pedestrians.js
const { Pedestrians } = (() => {
// Pedestrian AI: sidewalk circulation around blocks, signal-controlled
// street crossings, beach wanderers, varied gaits, panic/flee/cower
// reactions, vehicle dodging and knock-downs, plus armed combat behaviour
// for police officers and gang members. Rendered by HumanoidCrowd.


const SHIRTS = [0xe74c3c, 0x3498db, 0xf1c40f, 0x2ecc71, 0xecf0f1, 0x9b59b6, 0xe67e22, 0x1abc9c, 0x34495e, 0xff7f9f, 0xffffff, 0x95a5a6, 0x8e5a3c, 0x2f3542];
const PANTS = [0x2c3e66, 0x1e272e, 0x485460, 0x7f6a55, 0xd1ccc0, 0x2f3640, 0x3d5a80, 0x6d4c41];
const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0x6b4226, 0xa0705a];
const HAIR = [0x1a1410, 0x3b2a1a, 0x6b4a2b, 0xc9a66b, 0x8a8a8a, 0x2a1a0e, 0xb5502e];
const CORNER_NEIGHBORS = [
  [[-1, 0, 1, 'NS'], [0, -1, 3, 'EW']],
  [[1, 0, 0, 'NS'], [0, -1, 2, 'EW']],
  [[1, 0, 3, 'NS'], [0, 1, 1, 'EW']],
  [[-1, 0, 2, 'NS'], [0, 1, 0, 'EW']],
];
let pedId = 1;

function cornerPos(ci, cj, k, inset) {
  const r = lotRect(ci, cj);
  const x = k === 0 || k === 3 ? r.x0 + inset : r.x1 - inset;
  const z = k === 0 || k === 1 ? r.z0 + inset : r.z1 - inset;
  return [x, z];
}

class Pedestrians {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.crowd = new HumanoidCrowd(game.scene, 240);
    this.grid = new DynamicGrid(12);
    this._q = [];
    this.renderList = [];
    this.spawnTimer = 0;
    this.c = (h) => new THREE.Color(h);
  }

  makeColors(role) {
    const C = this.c;
    if (role === 'cop') return { shirt: C(0x1c2f5a), pants: C(0x15203a), skin: C(pick(SKIN)), hair: C(0x111111), shoes: C(0x0a0a0a) };
    if (role === 'swat') return { shirt: C(0x1b1b1b), pants: C(0x222222), skin: C(pick(SKIN)), hair: C(0x111111), shoes: C(0x0a0a0a) };
    if (role === 'gang') return { shirt: C(pick([0x1e6b2e, 0x0f3d1c, 0x2b2b2b])), pants: C(0x111111), skin: C(pick(SKIN)), hair: C(0x111111), shoes: C(0x0d0d0d) };
    return { shirt: C(pick(SHIRTS)), pants: C(pick(PANTS)), skin: C(pick(SKIN)), hair: C(pick(HAIR)), shoes: C(pick([0x111111, 0xffffff, 0x5a3a22, 0x333344])) };
  }

  spawn(role, x, z, opts = {}) {
    if (this.list.length >= this.crowd.max) {
      // recycle the farthest ambient ped
      const p = this.game.player.position;
      let far = null, fd = 0;
      for (const q of this.list) {
        if (q.keep || q.missionTag) continue;
        const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
        if (d > fd) { fd = d; far = q; }
      }
      if (!far) return null;
      this.remove(far);
    }
    const ped = {
      id: pedId++, role, x, z, y: opts.y ?? this.game.physics.groundHeight(x, z, 200, 1), yaw: opts.yaw ?? rand(0, 6.28),
      vx: 0, vz: 0, vy: 0, speed: 0, state: opts.state || 'idle', health: role === 'cop' ? 120 : role === 'swat' ? 180 : role === 'gang' ? 110 : 80,
      colors: opts.colors || this.makeColors(role), ch: new Float32Array(NCH), phase: rand(0, 6), style: role === 'civ' ? pick([0, 0, 0, 0, 2, 3]) : 0,
      walkSpeed: rand(1.15, 1.7), lane: rand(-1.2, 1.2), timer: 0, fireCd: rand(0.5, 1.5), weapon: opts.weapon || (role === 'cop' ? 'pistol' : role === 'gang' ? pick(['pistol', 'smg']) : role === 'swat' ? 'rifle' : null),
      accuracy: opts.accuracy ?? (role === 'swat' ? 0.55 : role === 'cop' ? 0.4 : 0.32), target: null, hostile: !!opts.hostile, keep: !!opts.keep,
      missionTag: opts.missionTag || null, layers: { aim: 0, cower: 0, dead: 0, handsUp: 0, crouch: 0 }, slot: -1, colorDirty: true, deadT: 0, knockT: 0,
      path: null, alertR: opts.alertR ?? 38, unit: null, label: opts.label || null, burstLeft: 0,
    };
    if (ped.style === 3) ped.walkSpeed *= 0.7;
    this.list.push(ped);
    return ped;
  }

  remove(ped) {
    const i = this.list.indexOf(ped);
    if (i >= 0) this.list.splice(i, 1);
  }

  spawnOnSidewalk(ci, cj) {
    const k = randInt(0, 3), dir = Math.random() < 0.5 ? 1 : -1;
    const lane = rand(-1.2, 1.2);
    const [ax, az] = cornerPos(ci, cj, k, 2 + lane);
    const [bx, bz] = cornerPos(ci, cj, (k + dir + 4) % 4, 2 + lane);
    const t = Math.random();
    const ped = this.spawn('civ', ax + (bx - ax) * t, az + (bz - az) * t, { state: 'walk' });
    if (!ped) return null;
    ped.lane = lane;
    ped.path = { ci, cj, k: (k + dir + 4) % 4, dir };
    return ped;
  }

  populate(dt) {
    const g = this.game, p = g.player.position;
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = 0.25;
    const target = Math.round(105 * g.settings.get('pedDensity'));
    let ambient = 0;
    for (const q of this.list) {
      if (q.keep || q.missionTag) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d > 210 && q.state !== 'combat') { this.remove(q); continue; }
      ambient++;
    }
    for (let tries = 0; tries < 6 && ambient < target; tries++) {
      const a = rand(0, Math.PI * 2), r = rand(55, 170);
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      if (x < CITY_MIN - 2) {
        // beach goers
        const sx = shoreX(z);
        if (x > sx + 6 && Math.random() < 0.6) {
          const ped = this.spawn('civ', x, z, { state: 'wander' });
          if (ped) { ped.home = { x, z }; ambient++; }
        }
        continue;
      }
      const ci = Math.floor((x - GRID0) / BLOCK), cj = Math.floor((z - GRID0) / BLOCK);
      if (ci < 0 || cj < 0 || ci >= N_CELLS || cj >= N_CELLS || isAirportCell(ci, cj)) continue;
      if (Math.random() > (DENSITY[cellDistrict(ci, cj)] || 0.4) + 0.15) continue;
      // avoid popping in right in front of the camera
      const cam = g.gfx.camera;
      const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd);
      const dx = x - cam.position.x, dz = z - cam.position.z;
      if ((dx * fwd.x + dz * fwd.z) / Math.hypot(dx, dz) > 0.6 && r < 110) continue;
      if (this.spawnOnSidewalk(ci, cj)) ambient++;
    }
  }

  // ------------------------------------------------------------- queries
  nearestTarget(x, z, r) {
    let best = null, bd = r * r;
    for (const p of this.list) {
      if (p.state === 'dead') continue;
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  segmentHit(ax, ay, az, bx, by, bz, owner) {
    let best = null;
    const minX = Math.min(ax, bx) - 1, maxX = Math.max(ax, bx) + 1, minZ = Math.min(az, bz) - 1, maxZ = Math.max(az, bz) + 1;
    for (const p of this.list) {
      if (p === owner || p.state === 'dead' || p.x < minX || p.x > maxX || p.z < minZ || p.z > maxZ) continue;
      const h = p.state === 'knocked' ? 0.6 : p.layers.cower > 0.5 ? 1.1 : 1.85;
      const t = segCylinder(p.x, p.y, p.z, 0.38, h, ax, ay, az, bx, by, bz);
      if (t >= 0 && (!best || t < best.t)) best = { t, ped: p };
    }
    return best;
  }

  // ------------------------------------------------------------- events
  panic(pos, radius, kind) {
    const r2 = radius * radius;
    for (const p of this.list) {
      if (p.state === 'dead' || p.state === 'knocked') continue;
      const d2 = (p.x - pos.x) ** 2 + (p.z - pos.z) ** 2;
      if (d2 > r2) continue;
      if (p.role === 'civ' || p.role === 'giver' && !p.keep) {
        if (p.state !== 'flee' && p.state !== 'cower') {
          if ((kind === 'gunfire' || kind === 'explosion') && Math.random() < 0.25 && d2 < 400) { p.state = 'cower'; p.timer = rand(6, 12); }
          else { p.state = 'flee'; p.timer = rand(8, 15); }
          if (Math.random() < 0.25) this.game.audio && this.game.audio.voice(p, 'scream');
        }
        p.fleeFrom = { x: pos.x, z: pos.z };
      } else if ((p.role === 'gang' || p.hostile) && p.state !== 'combat') {
        p.state = 'combat';
        p.target = 'player';
      }
    }
  }

  damage(ped, dmg, owner, fromPos, melee = false) {
    if (ped.state === 'dead') return;
    const g = this.game;
    ped.health -= dmg;
    g.audio && Math.random() < 0.5 && g.audio.voice(ped, 'hurt');
    if (owner === 'player') {
      if (ped.role === 'cop' || ped.role === 'swat') g.police.reportCrime('assaultCop', { x: ped.x, z: ped.z }, 1);
      else g.police.reportCrime('assault', { x: ped.x, z: ped.z }, 1);
      if (ped.role === 'gang' || ped.hostile || ped.role === 'cop' || ped.role === 'swat') { ped.state = ped.state === 'knocked' ? 'knocked' : 'combat'; ped.target = 'player'; }
    }
    if (ped.health <= 0) { this.kill(ped, owner, fromPos); return; }
    if (melee && fromPos) {
      const dx = ped.x - fromPos.x, dz = ped.z - fromPos.z, d = Math.hypot(dx, dz) || 1;
      if (Math.random() < 0.35) this.knock(ped, (dx / d) * 4, 2.5, (dz / d) * 4);
    }
    if (ped.role === 'civ' && ped.state !== 'knocked') { ped.state = 'flee'; ped.timer = 12; ped.fleeFrom = fromPos ? { x: fromPos.x, z: fromPos.z } : { x: ped.x, z: ped.z }; }
  }

  kill(ped, owner, fromPos) {
    const g = this.game;
    if (ped.state !== 'knocked') {
      ped.state = 'knocked';
      ped.knockT = 0;
      if (fromPos) { const dx = ped.x - fromPos.x, dz = ped.z - fromPos.z, d = Math.hypot(dx, dz) || 1; ped.vx = (dx / d) * 2; ped.vz = (dz / d) * 2; }
    }
    ped.dead = true;
    ped.health = 0;
    if (ped.unit) g.police.officerDown(ped);
    if (owner === 'player') {
      g.player.stats.kills++;
      if (ped.role === 'cop' || ped.role === 'swat') { g.player.stats.copKills++; g.police.reportCrime('killCop', { x: ped.x, z: ped.z }, 1); }
      else g.police.reportCrime('murder', { x: ped.x, z: ped.z }, 1);
      if (Math.random() < (ped.role === 'civ' ? 0.6 : 0.9)) g.combat.spawnPickup('cash', ped.x + 0.5, ped.y, ped.z, ped.role === 'gang' ? randInt(40, 200) : randInt(5, 80));
      if ((ped.role === 'cop' || ped.role === 'gang' || ped.role === 'swat') && ped.weapon && Math.random() < 0.7) g.combat.spawnPickup('ammo', ped.x - 0.5, ped.y, ped.z, 0, ped.weapon);
    }
    this.panic({ x: ped.x, z: ped.z }, 30, 'death');
    g.events.emit('pedKilled', { ped, owner });
  }

  knock(ped, vx, vy, vz) {
    ped.state = 'knocked';
    ped.knockT = 0;
    ped.vx = vx; ped.vy = vy; ped.vz = vz;
  }

  vehicleSweep(v, cx, cz, r) {
    const g = this.game;
    for (const p of this.list) {
      if (p.state === 'dead' || (p.state === 'knocked' && p.knockT < 0.6)) continue;
      const dx = p.x - cx, dz = p.z - cz;
      if (dx * dx + dz * dz > r * r || Math.abs(p.y - v.pos.y) > 2) continue;
      const sp = v.speed;
      if (sp < 3) {
        // gentle push
        const d = Math.hypot(dx, dz) || 1;
        p.x += (dx / d) * (r - d); p.z += (dz / d) * (r - d);
        continue;
      }
      const owner = v.driver === 'player' ? 'player' : null;
      this.knock(p, v.vel.x * 0.8 + (dx > 0 ? 1 : -1), 2.5 + sp * 0.18, v.vel.z * 0.8 + (dz > 0 ? 1 : -1));
      g.audio && g.audio.thud(v.pos, sp);
      if (owner === 'player') g.police.reportCrime('hitPed', { x: p.x, z: p.z }, 1);
      this.damage(p, sp * 6.5, owner, v.pos);
      if (p.state !== 'dead') { p.state = 'knocked'; }
      v.vel.multiplyScalar(0.96);
    }
  }

  explosion(x, y, z, R, attacker) {
    for (const p of this.list) {
      if (p.state === 'dead') continue;
      const d = Math.hypot(p.x - x, p.y - y, p.z - z);
      if (d > R) continue;
      const k = 1 - d / R;
      const nx = (p.x - x) / (d || 1), nz = (p.z - z) / (d || 1);
      this.damage(p, 220 * k, attacker, { x, z });
      this.knock(p, nx * 10 * k, 5 + 6 * k, nz * 10 * k);
    }
  }

  // ------------------------------------------------------------- update
  update(dt) {
    const g = this.game;
    this.populate(dt);
    const pp = g.player.position;
    const phys = g.physics;
    const t = g.time;
    this.grid.clear();
    for (const p of this.list) this.grid.insert(p, p.x, p.z);
    const pv = g.player.vehicle;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      const dist = Math.hypot(p.x - pp.x, p.z - pp.z);
      // LOD: far peds update less often
      if (dist > 130 && p.state !== 'combat' && (p.id + g.frame) % 4 !== 0) continue;
      const ddt = dist > 130 && p.state !== 'combat' ? dt * 4 : dt;
      this.think(p, ddt, t, dist);
      if (p.state === 'knocked') this.updateKnocked(p, ddt);
      else if (p.state !== 'dead') {
        p.x += p.vx * ddt; p.z += p.vz * ddt;
        const gy = phys.groundHeight(p.x, p.z, p.y + 0.3, 0.6);
        p.y = damp(p.y, gy, 18, ddt);
        if (dist < 120) {
          const pos = { x: p.x, y: p.y, z: p.z };
          if (phys.resolveCircle(pos, 0.3, 1.7)) { p.x = pos.x; p.z = pos.z; p.blocked = (p.blocked || 0) + ddt; } else p.blocked = 0;
          // separation from neighbours
          this.grid.query(p.x, p.z, 1, this._q);
          for (const o of this._q) {
            if (o === p || o.state === 'dead') continue;
            const dx = p.x - o.x, dz = p.z - o.z, d2 = dx * dx + dz * dz;
            if (d2 < 0.36 && d2 > 1e-6) { const d = Math.sqrt(d2); p.x += (dx / d) * (0.6 - d) * 0.5; p.z += (dz / d) * (0.6 - d) * 0.5; }
          }
          // keep out of the player's way
          if (!pv && g.player.alive) {
            const dx = p.x - pp.x, dz = p.z - pp.z, d2 = dx * dx + dz * dz;
            if (d2 < 0.5 && d2 > 1e-6) { const d = Math.sqrt(d2); p.x += (dx / d) * (0.71 - d); p.z += (dz / d) * (0.71 - d); }
          }
          // dodge the player's car
          if (pv && pv.speed > 7 && p.state !== 'combat') {
            const dx = p.x - pv.pos.x, dz = p.z - pv.pos.z;
            const fwd = dx * Math.sin(pv.heading) + dz * Math.cos(pv.heading);
            const lat = dx * Math.cos(pv.heading) - dz * Math.sin(pv.heading);
            if (fwd > 0 && fwd < pv.speed * 0.9 && Math.abs(lat) < 2.6 && Math.random() < ddt * 6) {
              const s = lat > 0 ? 1 : -1;
              p.vx = Math.cos(pv.heading) * s * 5; p.vz = -Math.sin(pv.heading) * s * 5;
              p.state = 'flee'; p.timer = 6; p.fleeFrom = { x: pv.pos.x, z: pv.pos.z };
            }
          }
        }
      } else {
        p.deadT += ddt;
        if ((p.deadT > 45 || dist > 180) && !p.missionTag) this.remove(p);
      }
      this.animate(p, ddt, dist);
    }
    // render nearest first
    const rl = this.renderList;
    rl.length = 0;
    for (const p of this.list) {
      const d = Math.hypot(p.x - pp.x, p.z - pp.z);
      if (d < 170) { p._d = d; rl.push(p); }
    }
    rl.sort((a, b) => a._d - b._d);
    this.crowd.render(rl);
  }

  think(p, dt, t, dist) {
    const g = this.game;
    const speedTo = (tx, tz, sp) => {
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
      if (d < 0.05) { p.vx = damp(p.vx, 0, 8, dt); p.vz = damp(p.vz, 0, 8, dt); return d; }
      p.vx = damp(p.vx, (dx / d) * sp, 6, dt);
      p.vz = damp(p.vz, (dz / d) * sp, 6, dt);
      p.yaw = dampAngle(p.yaw, Math.atan2(dx, dz), 8, dt);
      return d;
    };
    switch (p.state) {
      case 'walk': {
        if (!p.path) { p.state = 'wander'; p.home = { x: p.x, z: p.z }; break; }
        const P = p.path;
        const [tx, tz] = cornerPos(P.ci, P.cj, P.k, 2 + p.lane);
        const d = speedTo(tx, tz, p.walkSpeed);
        if (d < 0.6) this.atCorner(p, t);
        break;
      }
      case 'wait': {
        p.vx = damp(p.vx, 0, 8, dt); p.vz = damp(p.vz, 0, 8, dt);
        const c = p.cross;
        const node = g.roads.nearestNode(p.x, p.z);
        if (!node.signal || g.roads.pedestrianCanCross(node, c.axis, t) || (p.timer -= dt) < -25) p.state = 'cross';
        break;
      }
      case 'cross': {
        const c = p.cross;
        const d = speedTo(c.x, c.z, p.walkSpeed * 1.25);
        if (d < 0.6) {
          p.path = { ci: c.ci, cj: c.cj, k: c.k, dir: Math.random() < 0.5 ? 1 : -1 };
          p.path.k = (c.k + p.path.dir + 4) % 4;
          p.state = 'walk';
        }
        break;
      }
      case 'wander': {
        if (!p.home) p.home = { x: p.x, z: p.z };
        p.timer -= dt;
        if (!p.goal || p.timer < 0) {
          p.goal = { x: p.home.x + rand(-25, 25), z: p.home.z + rand(-25, 25) };
          if (p.goal.x < CITY_MIN && p.goal.x < shoreX(p.goal.z) + 5) p.goal.x = shoreX(p.goal.z) + 8;
          p.timer = rand(6, 16);
        }
        const d = speedTo(p.goal.x, p.goal.z, p.walkSpeed * 0.9);
        if (d < 0.8) { p.vx = damp(p.vx, 0, 6, dt); p.vz = damp(p.vz, 0, 6, dt); }
        break;
      }
      case 'idle':
        p.vx = damp(p.vx, 0, 8, dt); p.vz = damp(p.vz, 0, 8, dt);
        if (p.faceTarget) p.yaw = dampAngle(p.yaw, Math.atan2(p.faceTarget.x - p.x, p.faceTarget.z - p.z), 3, dt);
        break;
      case 'flee': {
        p.timer -= dt;
        const f = p.fleeFrom || { x: p.x - 1, z: p.z };
        let dx = p.x - f.x, dz = p.z - f.z;
        const d = Math.hypot(dx, dz) || 1;
        dx /= d; dz /= d;
        if (p.blocked > 0.3) { const a = Math.atan2(dx, dz) + (p.id % 2 ? 1.2 : -1.2); dx = Math.sin(a); dz = Math.cos(a); }
        speedTo(p.x + dx * 5, p.z + dz * 5, 5.6);
        if (p.timer <= 0) this.resumeWalking(p);
        break;
      }
      case 'cower':
        p.vx = damp(p.vx, 0, 8, dt); p.vz = damp(p.vz, 0, 8, dt);
        p.timer -= dt;
        if (p.timer <= 0) { p.state = 'flee'; p.timer = 8; }
        break;
      case 'goto': {
        const d = speedTo(p.goal.x, p.goal.z, p.runSpeed || 4.5);
        if (d < 1) { p.state = p.after || 'idle'; p.vx = 0; p.vz = 0; }
        break;
      }
      case 'surrender':
        p.vx = 0; p.vz = 0;
        break;
      case 'combat':
        this.combat(p, dt, dist, speedTo);
        break;
    }
    // hostile peds notice the player
    if ((p.hostile || p.role === 'gang') && p.state !== 'combat' && p.state !== 'knocked' && p.state !== 'dead' && g.player.alive) {
      const pp = g.player.position;
      const d = Math.hypot(pp.x - p.x, pp.z - p.z);
      if (d < p.alertR && g.physics.lineOfSight(p.x, p.y + 1.6, p.z, pp.x, pp.y + 1.5, pp.z)) { p.state = 'combat'; p.target = 'player'; }
    }
  }

  combat(p, dt, dist, speedTo) {
    const g = this.game, pl = g.player;
    if (!pl.alive) { p.state = p.role === 'civ' ? 'flee' : 'idle'; p.vx = 0; p.vz = 0; return; }
    const tp = pl.vehicle ? pl.vehicle.pos : pl.position;
    const dx = tp.x - p.x, dz = tp.z - p.z, d = Math.hypot(dx, dz);
    const eyeY = p.y + 1.55;
    const los = d < 90 && g.physics.lineOfSight(p.x, eyeY, p.z, tp.x, tp.y + 1.2, tp.z);
    p.los = los;
    const w = WEAPON_BY_ID[p.weapon || 'pistol'];
    // arrest attempt
    if ((p.role === 'cop') && g.police.level <= 1 && !pl.vehicle && d < 2.2 && Math.hypot(pl.vel.x, pl.vel.z) < 2) {
      p.arrestT = (p.arrestT || 0) + dt;
      speedTo(p.x, p.z, 0);
      if (p.arrestT > 1.6) { pl.arrest(); }
      return;
    } else p.arrestT = 0;
    if (!los || d > (p.role === 'cop' && g.police.level <= 1 ? 3 : 26)) {
      const sp = d > 12 ? 5.2 : 3.4;
      if (p.blocked > 0.6) { const a = Math.atan2(dx, dz) + (p.id % 2 ? 1.3 : -1.3); speedTo(p.x + Math.sin(a) * 4, p.z + Math.cos(a) * 4, sp); }
      else speedTo(tp.x, tp.z, sp);
    } else {
      // strafe while shooting
      p.strafeT = (p.strafeT || 0) - dt;
      if (p.strafeT <= 0) { p.strafeT = rand(1, 2.5); p.strafeDir = Math.random() < 0.4 ? 0 : Math.random() < 0.5 ? 1 : -1; }
      const side = p.strafeDir || 0;
      const sx = -dz / (d || 1) * side, sz = dx / (d || 1) * side;
      const back = d < 7 ? -1 : 0;
      p.vx = damp(p.vx, sx * 2 + (dx / d) * back * 2, 5, dt);
      p.vz = damp(p.vz, sz * 2 + (dz / d) * back * 2, 5, dt);
      p.yaw = dampAngle(p.yaw, Math.atan2(dx, dz), 12, dt);
    }
    // shooting
    p.fireCd -= dt;
    const canShoot = los && d < 70 && !(p.role === 'cop' && g.police.level <= 1);
    if (canShoot && p.fireCd <= 0) {
      if (p.burstLeft <= 0) p.burstLeft = w.auto ? randInt(3, 7) : randInt(1, 3);
      p.burstLeft--;
      p.fireCd = p.burstLeft > 0 ? w.rate * 1.3 : rand(0.8, 1.8) / (0.6 + p.accuracy);
      const origin = new THREE.Vector3(p.x + Math.sin(p.yaw) * 0.45, p.y + 1.45, p.z + Math.cos(p.yaw) * 0.45);
      const aim = new THREE.Vector3(tp.x, tp.y + (pl.vehicle ? 0.9 : 1.15), tp.z);
      const dir = aim.sub(origin).normalize();
      const moving = pl.vehicle ? pl.vehicle.speed : Math.hypot(pl.vel.x, pl.vel.z);
      const spread = (0.025 + (1 - p.accuracy) * 0.06) * (1 + moving * 0.06) * (1 + d / 40);
      g.combat.fire(p, origin, dir, w, spread);
      p.shotT = 0.4;
    }
    p.shotT = (p.shotT || 0) - dt;
  }

  atCorner(p, t) {
    const P = p.path;
    const g = this.game;
    if (Math.random() < 0.4) {
      const opts = CORNER_NEIGHBORS[P.k].filter(([di, dj]) => {
        const ni = P.ci + di, nj = P.cj + dj;
        return ni >= 0 && nj >= 0 && ni < N_CELLS && nj < N_CELLS && !isAirportCell(ni, nj);
      });
      if (opts.length) {
        const [di, dj, nk, axis] = pick(opts);
        const [cx, cz] = cornerPos(P.ci + di, P.cj + dj, nk, 2 + p.lane);
        p.cross = { ci: P.ci + di, cj: P.cj + dj, k: nk, x: cx, z: cz, axis };
        p.state = 'wait';
        p.timer = 0;
        void g; void t;
        return;
      }
    }
    P.k = (P.k + P.dir + 4) % 4;
  }

  resumeWalking(p) {
    const ci = clamp(Math.floor((p.x - GRID0) / BLOCK), 0, N_CELLS - 1), cj = clamp(Math.floor((p.z - GRID0) / BLOCK), 0, N_CELLS - 1);
    if (p.x < CITY_MIN || isAirportCell(ci, cj)) { p.state = 'wander'; p.home = { x: p.x, z: p.z }; return; }
    const r = lotRect(ci, cj);
    // nearest corner
    let best = 0, bd = Infinity;
    for (let k = 0; k < 4; k++) {
      const [x, z] = cornerPos(ci, cj, k, 2);
      const d = (x - p.x) ** 2 + (z - p.z) ** 2;
      if (d < bd) { bd = d; best = k; }
    }
    void r;
    p.path = { ci, cj, k: best, dir: Math.random() < 0.5 ? 1 : -1 };
    p.state = 'walk';
  }

  updateKnocked(p, dt) {
    const phys = this.game.physics;
    p.knockT += dt;
    p.vy = (p.vy || 0) - 20 * dt;
    p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
    const gy = phys.groundHeight(p.x, p.z, p.y + 0.3, 0.6);
    if (p.y <= gy) { p.y = gy; p.vy = 0; p.vx *= Math.exp(-5 * dt); p.vz *= Math.exp(-5 * dt); }
    const pos = { x: p.x, y: p.y, z: p.z };
    if (phys.resolveCircle(pos, 0.3, 0.5)) { p.x = pos.x; p.z = pos.z; p.vx *= -0.3; p.vz *= -0.3; }
    if (p.dead) { if (p.knockT > 1.5) { p.state = 'dead'; p.deadT = 0; } return; }
    if (p.knockT > 2.6) {
      if (p.role === 'civ') { p.state = 'flee'; p.timer = 10; p.fleeFrom = { x: p.x - p.vx, z: p.z - p.vz }; }
      else { p.state = 'combat'; p.target = 'player'; }
    }
  }

  animate(p, dt, dist) {
    if (dist > 170) return;
    const L = p.layers;
    const hs = Math.hypot(p.vx, p.vz);
    p.phase += dt * hs * 2.5;
    const s = hs < 1.8 ? hs / 1.8 : hs < 4.7 ? 1 + (hs - 1.8) / 2.9 : 2 + (hs - 4.7) / 2.7;
    poseLocomotion(p.ch, p.phase, s, p.state === 'walk' || p.state === 'wander' ? p.style : 0);
    L.cower = damp(L.cower, p.state === 'cower' ? 1 : 0, 8, dt);
    L.handsUp = damp(L.handsUp, p.state === 'surrender' ? 1 : 0, 8, dt);
    L.aim = damp(L.aim, p.state === 'combat' && (p.los || (p.shotT || 0) > 0) ? 1 : 0, 10, dt);
    L.rifle = p.weapon === 'rifle' || p.weapon === 'shotgun';
    L.dead = damp(L.dead, p.state === 'knocked' || p.state === 'dead' ? 1 : 0, p.state === 'knocked' ? 6 : 3, dt);
    applyLayers(p.ch, L);
    void wrapAngle; void terrainHeight; void LOT_Y;
  }
}

return { Pedestrians };
})();

// ---- ai/Traffic.js
const { Traffic } = (() => {
// Ambient traffic: lane-following cars on the road graph with curved
// turns through intersections, traffic lights, car-following, lane changes,
// yielding to pedestrians/player, horns, density by district and pooling.


const _q = [];

class Traffic {
  constructor(game) {
    this.game = game;
    this.cars = [];
    this.spawnT = 0;
  }

  get max() { return Math.round(46 * this.game.settings.get('trafficDensity')); }

  spawnCar(edge, lane, s, type) {
    const g = this.game, roads = g.roads;
    const pos = roads.lanePos(edge, lane, edge.startTrim + s, { x: 0, z: 0 });
    if (g.vehicles.nearest(pos.x, pos.z, 9)) return null;
    const v = g.vehicles.spawn(type, pos.x, pos.z, Math.atan2(edge.dx, edge.dz), { mode: 'traffic', driver: 'npc' });
    v.engineOn = true;
    v.traffic = { edge, lane, s, speed: edge.limit * 0.8, off: laneOffset(edge.width, lane), mult: rand(0.82, 1.12), turn: null, blockedT: 0, hornT: 0, laneT: 0, panicT: 0 };
    this.cars.push(v);
    return v;
  }

  populate(dt) {
    const g = this.game;
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    this.spawnT = 0.12;
    const p = g.player.position;
    // cull
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const v = this.cars[i];
      if (v.mode !== 'traffic') { this.cars.splice(i, 1); continue; }
      const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
      if (d > 330) { this.cars.splice(i, 1); g.vehicles.remove(v); }
    }
    if (this.cars.length >= this.max) return;
    const roads = g.roads;
    const cam = g.gfx.camera;
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    let made = 0;
    for (let k = 0; k < 14 && made < 2 && this.cars.length < this.max; k++) {
      const e = pick(roads.edges);
      const mx = (e.a.x + e.b.x) / 2, mz = (e.a.z + e.b.z) / 2;
      const d = Math.hypot(mx - p.x, mz - p.z);
      if (d < 50 || d > 300) continue;
      // close spawns only out of view
      const dx = mx - cam.position.x, dz = mz - cam.position.z;
      if (d < 140 && (dx * fwd.x + dz * fwd.z) / (Math.hypot(dx, dz) || 1) > 0.3) continue;
      const kind = districtKind(mx, mz);
      if (Math.random() > (DENSITY[kind] || 0.4) + 0.15) continue;
      const lane = Math.floor(Math.random() * e.lanes);
      const s = rand(0, Math.max(1, e.laneLen - 4));
      if (this.spawnCar(e, lane, s, pick(TRAFFIC_MIX[kind] || TRAFFIC_MIX.residential))) made++;
    }
  }

  detach(v, panic) {
    const i = this.cars.indexOf(v);
    if (i >= 0) this.cars.splice(i, 1);
    v.traffic = null;
    v.mode = 'physics';
    v.controls.throttle = 0; v.controls.brake = 0.4; v.controls.steer = 0;
    if (panic && v.driver === 'npc') {
      v.driver = null;
      v.controls.brake = 0; v.controls.handbrake = true;
      const g = this.game;
      setTimeout(() => {
        if (v.destroyed || g.player.vehicle === v) return;
        const d = v.doorPos(new THREE.Vector3());
        const ped = g.peds.spawn('civ', d.x, d.z);
        if (ped) { ped.state = 'flee'; ped.timer = 12; ped.fleeFrom = { x: v.pos.x, z: v.pos.z }; }
      }, 900);
    }
  }

  panic(v) {
    if (v.traffic) v.traffic.panicT = 10;
  }

  update(dt) {
    const g = this.game;
    this.populate(dt);
    const roads = g.roads;
    const time = g.time;
    const peds = g.peds;
    const pl = g.player;
    const vgrid = g.vehicles.grid;
    for (const v of this.cars) {
      const tr = v.traffic;
      if (!tr || v.mode !== 'traffic') continue;
      const e = tr.edge;
      const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
      // --- desired speed
      let desired = e.limit * tr.mult * (tr.panicT > 0 ? 1.5 : 1);
      tr.panicT -= dt;
      if (!tr.turn && e.b.signal && tr.panicT <= 0) {
        const dEnd = e.laneLen - tr.s;
        const st = roads.light(e.b, e.axis, time);
        if ((st === 'r' || (st === 'y' && dEnd > 10)) && dEnd > -0.5 && dEnd < 45) desired = Math.min(desired, Math.max(0, dEnd - 1.5) * 0.55);
      }
      // --- look ahead
      let gap = 1e9, byPlayer = false;
      vgrid.query(v.pos.x + fx * 12, v.pos.z + fz * 12, 16, _q);
      for (const o of _q) {
        if (o === v) continue;
        const dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z;
        const f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx);
        if (f > 0 && f < 28 && l < 2.3) {
          const gg = f - (o.type.len + v.type.len) / 2;
          if (gg < gap) { gap = gg; byPlayer = o === pl.vehicle; }
        }
      }
      peds.grid.query(v.pos.x + fx * 8, v.pos.z + fz * 8, 10, _q);
      for (const p of _q) {
        if (p.state === 'dead') continue;
        const dx = p.x - v.pos.x, dz = p.z - v.pos.z;
        const f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx);
        if (f > 0 && f < 16 && l < 1.9) gap = Math.min(gap, f - v.type.len / 2 - 1.5);
      }
      if (!pl.vehicle && pl.alive) {
        const dx = pl.position.x - v.pos.x, dz = pl.position.z - v.pos.z;
        const f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx);
        if (f > 0 && f < 16 && l < 1.9) { gap = Math.min(gap, f - v.type.len / 2 - 1.5); byPlayer = true; }
      }
      if (gap < 1e8) desired = Math.min(desired, Math.max(0, gap - 2.5) * 0.9);
      const acc = desired > tr.speed ? 2.6 : 8;
      tr.speed = Math.max(0, tr.speed + clamp(desired - tr.speed, -acc * dt, acc * dt));
      // honk / lane change
      if (gap < 12 && tr.speed < 1) {
        tr.blockedT += dt;
        if (byPlayer && tr.blockedT > 2.5 && (tr.hornT -= dt) < 0) { tr.hornT = rand(3, 6); g.audio && g.audio.horn(v); }
        if (!tr.turn && e.lanes > 1 && tr.blockedT > 2 && !byPlayer) this.tryLaneChange(v, tr);
      } else tr.blockedT = 0;

      // --- move
      let heading;
      if (tr.turn) {
        const T = tr.turn;
        T.t += (tr.speed * dt) / T.len;
        const t = Math.min(1, T.t), u = 1 - t;
        const x = u * u * T.p0.x + 2 * u * t * T.p1.x + t * t * T.p2.x;
        const z = u * u * T.p0.z + 2 * u * t * T.p1.z + t * t * T.p2.z;
        const tx = 2 * u * (T.p1.x - T.p0.x) + 2 * t * (T.p2.x - T.p1.x), tz = 2 * u * (T.p1.z - T.p0.z) + 2 * t * (T.p2.z - T.p1.z);
        v.pos.x = x; v.pos.z = z;
        heading = Math.atan2(tx, tz);
        if (T.t >= 1) {
          tr.edge = T.next; tr.lane = T.lane; tr.s = 0; tr.off = laneOffset(T.next.width, T.lane); tr.turn = null;
        }
      } else {
        tr.s += tr.speed * dt;
        const want = laneOffset(e.width, tr.lane);
        const prevOff = tr.off;
        tr.off = damp(tr.off, want, 1.6, dt);
        const sAlong = e.startTrim + tr.s;
        v.pos.x = e.a.x + e.dx * sAlong + e.rx * tr.off;
        v.pos.z = e.a.z + e.dz * sAlong + e.rz * tr.off;
        heading = Math.atan2(e.dx, e.dz) - Math.atan2((tr.off - prevOff) / Math.max(dt, 1e-3), Math.max(tr.speed, 1)) ;
        if (tr.s >= e.laneLen) this.startTurn(v, tr);
      }
      v.heading = v.heading + wrapAngle(heading - v.heading) * Math.min(1, dt * 12);
      v.pos.y = g.physics.groundHeight(v.pos.x, v.pos.z, v.pos.y + 0.5, 0.6);
      v.vel.set(Math.sin(v.heading) * tr.speed, 0, Math.cos(v.heading) * tr.speed);
      v.controls.brake = desired < tr.speed - 0.5 ? 1 : 0;
      v.yawRate = 0;
    }
  }

  tryLaneChange(v, tr) {
    const e = tr.edge;
    const other = tr.lane === 0 ? 1 : tr.lane - 1;
    if (other >= e.lanes) return;
    const off = laneOffset(e.width, other);
    const sAlong = e.startTrim + tr.s;
    const x = e.a.x + e.dx * sAlong + e.rx * off, z = e.a.z + e.dz * sAlong + e.rz * off;
    for (const o of this.game.vehicles.list) {
      if (o !== v && Math.abs(o.pos.x - x) < 9 && Math.abs(o.pos.z - z) < 9) return;
    }
    tr.lane = other;
    tr.blockedT = 0;
  }

  startTurn(v, tr) {
    const e = tr.edge, roads = this.game.roads;
    let opts = e.b.out.filter((n) => n.b !== e.a);
    if (!opts.length) opts = e.b.out;
    // prefer going straight
    let next = pick(opts);
    const straight = opts.find((n) => n.dx === e.dx && n.dz === e.dz);
    if (straight && Math.random() < 0.55) next = straight;
    const cross = e.dx * next.dz - e.dz * next.dx; // >0 => left turn (towards +X when heading +Z)
    let lane = Math.min(tr.lane, next.lanes - 1);
    if (Math.abs(cross) > 0.5) lane = cross < 0 ? 0 : next.lanes - 1; // right turns into the kerb lane
    const p0 = { x: v.pos.x, z: v.pos.z };
    const p2 = roads.lanePos(next, lane, next.startTrim, { x: 0, z: 0 });
    let p1;
    if (Math.abs(cross) < 0.5) p1 = { x: (p0.x + p2.x) / 2, z: (p0.z + p2.z) / 2 };
    else {
      const k = (p2.x - p0.x) * e.dx + (p2.z - p0.z) * e.dz;
      p1 = { x: p0.x + e.dx * k, z: p0.z + e.dz * k };
    }
    const len = Math.hypot(p1.x - p0.x, p1.z - p0.z) + Math.hypot(p2.x - p1.x, p2.z - p1.z);
    tr.turn = { p0, p1, p2, len: Math.max(1, len * 0.92), t: 0, next, lane };
  }
}

return { Traffic };
})();

// ---- ai/AIDriver.js
const { AIDriver } = (() => {
// Steering brain for physics-driven NPC vehicles (police pursuit, fleeing
// targets, racers): A* over the road graph, lane-aware waypoints, direct
// pursuit with target leading, obstacle feelers and stuck recovery.


const _t = new THREE.Vector3();

class AIDriver {
  constructor(game, vehicle, opts = {}) {
    this.game = game;
    this.v = vehicle;
    this.mode = opts.mode || 'goto';   // goto | pursue | flee | race
    this.target = opts.target || null; // Vector3 | () => Vector3 | vehicle
    this.speedMul = opts.speedMul ?? 1;
    this.aggressive = !!opts.aggressive;
    this.path = [];
    this.idx = 0;
    this.repathT = 0;
    this.stuckT = 0;
    this.reverseT = 0;
    this.lastSteer = 0;
    this.arriveDist = opts.arriveDist ?? 8;
    this.stopNear = opts.stopNear ?? 0;
    this.fleeGoal = null;
    this.waypoints = opts.waypoints || null; // race checkpoints
    this.wpIdx = 0;
    vehicle.engineOn = true;
    vehicle.mode = 'physics';
  }

  targetPos(out) {
    const t = this.target;
    if (!t) return null;
    if (typeof t === 'function') return out.copy(t());
    if (t.pos) return out.copy(t.pos);
    return out.copy(t);
  }

  update(dt) {
    const v = this.v, g = this.game, c = v.controls;
    if (v.destroyed) { c.throttle = 0; c.brake = 0; return; }
    let tgt = null;
    if (this.mode === 'race' && this.waypoints) {
      tgt = _t.copy(this.waypoints[Math.min(this.wpIdx, this.waypoints.length - 1)]);
      if (Math.hypot(tgt.x - v.pos.x, tgt.z - v.pos.z) < 14 && this.wpIdx < this.waypoints.length) this.wpIdx++;
    } else if (this.mode === 'flee') {
      const threat = this.targetPos(_t);
      this.repathT -= dt;
      if (!this.fleeGoal || this.repathT < -3 || Math.hypot(this.fleeGoal.x - v.pos.x, this.fleeGoal.z - v.pos.z) < 40) {
        const dx = v.pos.x - threat.x, dz = v.pos.z - threat.z, d = Math.hypot(dx, dz) || 1;
        const a = Math.atan2(dx / d, dz / d) + rand(-0.7, 0.7);
        this.fleeGoal = new THREE.Vector3(v.pos.x + Math.sin(a) * 300, 0, v.pos.z + Math.cos(a) * 300);
        this.fleeGoal.x = clamp(this.fleeGoal.x, -760, 1140); this.fleeGoal.z = clamp(this.fleeGoal.z, -760, 1140);
        this.repathT = 0;
      }
      tgt = _t.copy(this.fleeGoal);
    } else tgt = this.targetPos(_t);
    if (!tgt) { c.throttle = 0; c.brake = 1; return; }

    const dist = Math.hypot(tgt.x - v.pos.x, tgt.z - v.pos.z);
    // decide between graph path and direct steering
    const direct = dist < 60 && g.physics.lineOfSight(v.pos.x, v.pos.y + 1, v.pos.z, tgt.x, tgt.y + 1, tgt.z);
    let aimX = tgt.x, aimZ = tgt.z;
    if (this.mode === 'pursue' && this.target && this.target.vel) {
      aimX += this.target.vel.x * Math.min(1.2, dist / 25);
      aimZ += this.target.vel.z * Math.min(1.2, dist / 25);
    }
    if (!direct && this.mode !== 'race') {
      this.repathT -= dt;
      if (this.repathT <= 0 || this.idx >= this.path.length) {
        this.repathT = 1.5;
        const roads = g.roads;
        this.path = roads.path(roads.nearestNode(v.pos.x, v.pos.z), roads.nearestNode(tgt.x, tgt.z));
        this.idx = 0;
        // skip nodes behind us
        if (this.path.length > 1) {
          const n0 = this.path[0], n1 = this.path[1];
          const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
          if ((n0.x - v.pos.x) * fx + (n0.z - v.pos.z) * fz < 0 && (n1.x - v.pos.x) * fx + (n1.z - v.pos.z) * fz > 0) this.idx = 1;
        }
      }
      if (this.idx < this.path.length) {
        const n = this.path[this.idx];
        const next = this.path[this.idx + 1];
        let ox = 0, oz = 0;
        if (next) { const dx = next.x - n.x, dz = next.z - n.z, d = Math.hypot(dx, dz) || 1; ox = (-dz / d) * 3; oz = (dx / d) * 3; }
        aimX = n.x + ox; aimZ = n.z + oz;
        if (Math.hypot(aimX - v.pos.x, aimZ - v.pos.z) < 11) this.idx++;
      }
    }
    // steering
    const desired = Math.atan2(aimX - v.pos.x, aimZ - v.pos.z);
    const fwdSpeed = v.forwardSpeed;
    let diff = wrapAngle(desired - v.heading);
    let steer = clamp(diff * 2.4, -1, 1);
    let speedT = v.type.maxSpeed * this.speedMul * (this.mode === 'pursue' ? 0.95 : 0.8);
    speedT *= clamp(1 - Math.abs(diff) * 0.75, 0.22, 1);
    if (this.stopNear && dist < this.stopNear) speedT = 0;
    if (this.mode === 'goto' && dist < this.arriveDist) speedT = 0;

    // feelers against walls
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    const look = 5 + Math.abs(fwdSpeed) * 0.7;
    const y = v.pos.y + 0.8;
    const ph = g.physics;
    const hitC = ph.segmentHit(v.pos.x, y, v.pos.z, v.pos.x + fx * look, y, v.pos.z + fz * look);
    if (hitC >= 0) {
      const aL = v.heading + 0.6, aR = v.heading - 0.6;
      const hl = ph.segmentHit(v.pos.x, y, v.pos.z, v.pos.x + Math.sin(aL) * look, y, v.pos.z + Math.cos(aL) * look);
      const hr = ph.segmentHit(v.pos.x, y, v.pos.z, v.pos.x + Math.sin(aR) * look, y, v.pos.z + Math.cos(aR) * look);
      const left = hl < 0 ? 2 : hl, right = hr < 0 ? 2 : hr;
      steer = clamp(steer + (left > right ? 0.8 : -0.8), -1, 1);
      if (hitC < 0.35) speedT = Math.min(speedT, 6);
    }
    // other vehicles in front (not our target)
    for (const o of g.vehicles.list) {
      if (o === v || o === this.target || (this.target && this.target === g.player && o === g.player.vehicle && this.aggressive)) continue;
      const dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z;
      if (Math.abs(dx) > 25 || Math.abs(dz) > 25) continue;
      const f = dx * fx + dz * fz, l = dx * fz - dz * fx;
      if (f > 0 && f < look + 6 && Math.abs(l) < 2.6) { steer += l > 0 ? -0.5 : 0.5; if (f < 8) speedT = Math.min(speedT, Math.max(4, o.speed)); }
    }
    steer = clamp(steer, -1, 1);

    // stuck recovery
    if (this.reverseT > 0) {
      this.reverseT -= dt;
      c.throttle = 0; c.brake = 1; c.steer = -this.lastSteer; c.handbrake = false;
      return;
    }
    if (speedT > 3 && v.speed < 1.2) {
      this.stuckT += dt;
      if (this.stuckT > 1.3) { this.stuckT = 0; this.reverseT = 1.3; this.lastSteer = steer >= 0 ? 1 : -1; this.repathT = 0; }
    } else this.stuckT = Math.max(0, this.stuckT - dt);

    c.steer = steer;
    if (speedT < 0.5) { c.throttle = 0; c.brake = fwdSpeed > 1 ? 1 : 0; c.handbrake = Math.abs(fwdSpeed) <= 1; return; }
    if (fwdSpeed < speedT - 1) { c.throttle = 1; c.brake = 0; }
    else if (fwdSpeed > speedT + 3) { c.throttle = 0; c.brake = 1; }
    else { c.throttle = 0.3; c.brake = 0; }
    c.handbrake = this.aggressive && Math.abs(diff) > 1.2 && fwdSpeed > 14;
  }
}

return { AIDriver };
})();

// ---- ai/Police.js
const { Police } = (() => {
// Law enforcement: crimes and witnesses, 1-5 star wanted levels, line-of-
// sight detection, search areas, escalating responses (patrol cars, tactical
// SUVs, officers on foot, helicopters with searchlights, roadblocks) and arrests.


const CRIMES = {
  gunfire: { min: 1, inc: 0, needCop: false, civ: true },
  assault: { min: 1, inc: 0, civ: true },
  hitPed: { min: 1, inc: 0, civ: true },
  carjack: { min: 1, inc: 0, civ: true, civChance: 0.5 },
  steal: { min: 1, inc: 0, needCop: true },
  stealCop: { min: 2, inc: 0, civ: true },
  murder: { min: 1, inc: 1, civ: true },
  assaultCop: { min: 2, inc: 0, civ: true },
  killCop: { min: 3, inc: 1, civ: true },
  destroyCop: { min: 3, inc: 1, civ: true },
  explosion: { min: 2, inc: 0, civ: true },
};
const CARS_BY_LEVEL = [0, 2, 3, 5, 7, 9];

class Police {
  constructor(game) {
    this.game = game;
    this.level = 0;
    this.seen = false;
    this.unseenT = 0;
    this.lastKnown = new THREE.Vector3();
    this.searchR = 0;
    this.units = [];
    this.helis = [];
    this.roadblocks = [];
    this.spawnT = 0;
    this.rbT = 20;
    this.lastInc = {};
    this.pending = [];
    this.escapeNeeded = 10;
    this.flash = false;
    this.lockLevel = false;
  }

  get active() { return this.level > 0; }

  setLevel(n, silent = false) {
    n = clamp(Math.round(n), 0, 5);
    const prev = this.level;
    this.level = n;
    const g = this.game;
    if (n > prev) {
      this.seen = true;
      this.unseenT = 0;
      this.lastKnown.copy(g.player.position);
      if (!silent) { g.audio && g.audio.wantedUp(); }
      g.player.stats.maxWanted = Math.max(g.player.stats.maxWanted, n);
      g.events.emit('wantedChanged', n);
    } else if (n === 0 && prev > 0) {
      g.events.emit('wantedCleared');
      for (const u of this.units) u.leaving = true;
      for (const h of this.helis) h.leaving = true;
    }
  }

  reportCrime(kind, pos, n = 1) {
    if (this.game.passive) return;
    const c = CRIMES[kind];
    if (!c) return;
    const g = this.game;
    const now = performance.now();
    // police witnesses
    let copSees = this.copCanSee(pos, 70);
    let civ = false;
    if (!copSees && c.civ && !c.needCop) {
      for (const p of g.peds.list) {
        if (p.role !== 'civ' || p.state === 'dead') continue;
        if ((p.x - pos.x) ** 2 + (p.z - pos.z) ** 2 < 40 * 40) { civ = true; break; }
      }
      if (civ && c.civChance && Math.random() > c.civChance) civ = false;
    }
    if (!copSees && !civ && this.level === 0) return;
    const apply = () => {
      if (this.lockLevel) return;
      let target = Math.max(this.level, c.min);
      if (c.inc && this.level >= c.min && (!this.lastInc[kind] || now - this.lastInc[kind] > 5000)) {
        target = Math.max(target, this.level + c.inc);
        this.lastInc[kind] = now;
      }
      if (target > this.level) this.setLevel(Math.min(5, target));
      if (copSees || this.level > 0) { this.lastKnown.set(pos.x, 0, pos.z); }
    };
    if (copSees || this.level > 0) apply();
    else setTimeout(apply, 2500); // a civilian phones it in
  }

  copCanSee(pos, range) {
    const g = this.game, ph = g.physics;
    const py = (pos.y ?? g.player.position.y) + 1.2;
    for (const u of this.units) {
      const v = u.vehicle;
      if (v.destroyed) continue;
      const d = Math.hypot(v.pos.x - pos.x, v.pos.z - pos.z);
      if (d < range && ph.lineOfSight(v.pos.x, v.pos.y + 1.4, v.pos.z, pos.x, py, pos.z)) return true;
    }
    for (const p of g.peds.list) {
      if ((p.role !== 'cop' && p.role !== 'swat') || p.state === 'dead') continue;
      const d = Math.hypot(p.x - pos.x, p.z - pos.z);
      if (d < range * 0.8 && ph.lineOfSight(p.x, p.y + 1.6, p.z, pos.x, py, pos.z)) return true;
    }
    for (const h of this.helis) {
      if (h.vehicle.destroyed) continue;
      const d = Math.hypot(h.vehicle.pos.x - pos.x, h.vehicle.pos.z - pos.z);
      if (d < 170) return true;
    }
    return false;
  }

  releaseUnit(v) {
    const u = this.units.find((q) => q.vehicle === v);
    if (u) { this.units.splice(this.units.indexOf(u), 1); v.police = null; v.ai = null; }
  }
  officerDown(ped) {
    for (const u of this.units) { const i = u.officers.indexOf(ped); if (i >= 0) u.officers.splice(i, 1); }
    for (const rb of this.roadblocks) { const i = rb.officers.indexOf(ped); if (i >= 0) rb.officers.splice(i, 1); }
    ped.unit = null;
  }

  // ----------------------------------------------------------------- spawning
  spawnPoint(minD, maxD) {
    const g = this.game, p = g.player.position, roads = g.roads;
    for (let k = 0; k < 20; k++) {
      const n = pick(roads.nodes);
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (d < minD || d > maxD || !n.out.length) continue;
      const e = pick(n.out);
      const off = laneOffset(e.width, 0);
      const x = n.x + e.dx * (e.startTrim + 3) + e.rx * off, z = n.z + e.dz * (e.startTrim + 3) + e.rz * off;
      if (g.vehicles.nearest(x, z, 6)) continue;
      return { x, z, heading: Math.atan2(p.x - x, p.z - z) };
    }
    return null;
  }

  spawnUnit() {
    const g = this.game;
    const sp = this.spawnPoint(130, 230);
    if (!sp) return;
    const tactical = this.level >= 4 && Math.random() < 0.5;
    const v = g.vehicles.spawn(tactical ? 'suv' : 'police', sp.x, sp.z, sp.heading, { mode: 'physics', driver: 'cop', color: tactical ? 0x0b0b0b : undefined });
    v.engineOn = true;
    v.siren = true;
    v.police = true;
    v.isPolice = true;
    const unit = { vehicle: v, officers: [], state: 'pursue', crew: tactical ? 'swat' : 'cop', searchPt: null, searchT: 0, deadT: 0, leaving: false };
    unit.ai = new AIDriver(g, v, { mode: 'pursue', aggressive: true, target: () => this.unitTarget(unit), speedMul: 1 });
    v.ai = unit.ai;
    this.units.push(unit);
  }

  unitTarget(unit) {
    const g = this.game;
    if (unit.leaving) return unit.leaveTo || (unit.leaveTo = unit.vehicle.pos.clone().add(new THREE.Vector3(rand(-300, 300), 0, rand(-300, 300))));
    if (this.seen) return g.player.vehicle ? g.player.vehicle.pos : g.player.position;
    if (!unit.searchPt || unit.searchT <= 0 || Math.hypot(unit.searchPt.x - unit.vehicle.pos.x, unit.searchPt.z - unit.vehicle.pos.z) < 15) {
      unit.searchT = 10;
      const a = rand(0, Math.PI * 2), r = rand(0, this.searchR);
      unit.searchPt = new THREE.Vector3(this.lastKnown.x + Math.cos(a) * r, 0, this.lastKnown.z + Math.sin(a) * r);
    }
    return unit.searchPt;
  }

  spawnHeli() {
    const g = this.game, p = g.player.position;
    const a = rand(0, Math.PI * 2);
    const v = g.vehicles.spawn('policeHeli', p.x + Math.cos(a) * 260, p.z + Math.sin(a) * 260, 0, { mode: 'remote', driver: 'cop' });
    v.pos.y = 90;
    v.rotor = 1;
    v.engineOn = true;
    v.siren = true;
    v.police = true;
    v.isPolice = true;
    const light = new THREE.SpotLight(0xe8f0ff, 0, 160, 0.22, 0.5, 1);
    light.position.set(0, 0.5, 1.5);
    v.mesh.add(light);
    g.scene.add(light.target);
    this.helis.push({ vehicle: v, light, orbit: rand(0, 6.28), fireCd: 3, vel: new THREE.Vector3(), leaving: false });
  }

  spawnRoadblock() {
    const g = this.game, pl = g.player;
    const pv = pl.vehicle;
    if (!pv) return;
    const fx = Math.sin(pv.heading), fz = Math.cos(pv.heading);
    const ax = pv.pos.x + fx * 150, az = pv.pos.z + fz * 150;
    const node = g.roads.nearestNode(ax, az);
    if (Math.hypot(node.x - pv.pos.x, node.z - pv.pos.z) < 90) return;
    const rb = { cars: [], officers: [], t: 60 };
    const dirX = node.x - pv.pos.x, dirZ = node.z - pv.pos.z, dl = Math.hypot(dirX, dirZ);
    const px = -dirZ / dl, pz = dirX / dl;
    for (const s of [-1, 1]) {
      const x = node.x + px * s * 3.5, z = node.z + pz * s * 3.5;
      const v = g.vehicles.spawn('police', x, z, Math.atan2(px, pz) + (s > 0 ? 0 : Math.PI), { mode: 'parked', driver: null });
      v.siren = true; v.police = true; v.keep = true;
      rb.cars.push(v);
      const o = g.peds.spawn('cop', x - dirX / dl * 4, z - dirZ / dl * 4, { state: 'combat', hostile: true, keep: true });
      if (o) { o.target = 'player'; o.unit = rb; rb.officers.push(o); }
    }
    this.roadblocks.push(rb);
    g.hud && g.hud.notify('Roadblock ahead!', 'warn', 3);
  }

  // ----------------------------------------------------------------- update
  update(dt) {
    const g = this.game, pl = g.player;
    const target = pl.vehicle ? pl.vehicle.pos : pl.position;
    if (this.level > 0 && pl.alive) {
      this.seen = this.copCanSee(target, 70 + this.level * 12);
      if (this.seen) { this.unseenT = 0; this.lastKnown.copy(target); }
      else this.unseenT += dt;
      this.searchR = 70 + this.level * 30;
      this.flash = !this.seen && this.unseenT > 1;
      const outside = Math.hypot(target.x - this.lastKnown.x, target.z - this.lastKnown.z) > this.searchR;
      const need = 6 + this.level * 3.5;
      if (!this.seen && outside && this.unseenT > need && !this.lockLevel) {
        this.setLevel(0);
        pl.stats.escapes++;
        g.hud && g.hud.notify('You lost the police.', 'money', 3);
        g.audio && g.audio.ui('lose');
      }
      // spawn
      this.spawnT -= dt;
      const live = this.units.filter((u) => !u.vehicle.destroyed && !u.leaving).length;
      if (this.spawnT <= 0 && live < CARS_BY_LEVEL[this.level]) { this.spawnT = this.level >= 3 ? 1.5 : 3; this.spawnUnit(); }
      const wantHeli = this.level >= 5 ? 2 : this.level >= 3 ? 1 : 0;
      if (this.helis.filter((h) => !h.vehicle.destroyed && !h.leaving).length < wantHeli) this.spawnHeli();
      if (this.level >= 3) { this.rbT -= dt; if (this.rbT <= 0) { this.rbT = rand(25, 40); this.spawnRoadblock(); } }
    } else {
      this.seen = false; this.flash = false;
    }
    this.updateUnits(dt);
    this.updateHelis(dt);
    this.updateRoadblocks(dt);
  }

  updateUnits(dt) {
    const g = this.game, pl = g.player;
    const tp = pl.vehicle ? pl.vehicle.pos : pl.position;
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      const v = u.vehicle;
      const d = Math.hypot(v.pos.x - tp.x, v.pos.z - tp.z);
      if (v.destroyed || (v.driver !== 'cop' && v !== pl.vehicle)) {
        u.deadT += dt;
        if (u.deadT > 25 || d > 300) { this.units.splice(i, 1); v.police = null; v.ai = null; if (v !== pl.vehicle) v.keep = false; }
        continue;
      }
      if (u.leaving || this.level === 0) {
        u.leaving = true;
        v.siren = false;
        for (const o of u.officers) { o.state = 'goto'; o.goal = { x: v.pos.x, z: v.pos.z }; o.after = 'board'; }
        if (d > 200) {
          for (const o of u.officers) g.peds.remove(o);
          this.units.splice(i, 1);
          g.vehicles.remove(v);
          continue;
        }
      }
      u.searchT -= dt;
      v.siren = !u.leaving && this.level > 0;
      if (u.state === 'pursue') {
        u.ai.mode = this.seen && !u.leaving ? 'pursue' : 'goto';
        u.ai.update(dt);
        // deploy officers when the player is on foot nearby
        if (!pl.vehicle && pl.alive && this.seen && d < 28 && !u.leaving) {
          u.state = 'deployed';
          v.controls.throttle = 0; v.controls.brake = 0; v.controls.handbrake = true;
          const n = 2;
          for (let k = 0; k < n; k++) {
            const side = k === 0 ? 1 : -1;
            const x = v.pos.x + Math.cos(v.heading) * side * 1.6, z = v.pos.z - Math.sin(v.heading) * side * 1.6;
            const o = g.peds.spawn(u.crew, x, z, { state: 'combat', hostile: true, keep: true });
            if (o) { o.target = 'player'; o.unit = u; u.officers.push(o); }
          }
        }
      } else if (u.state === 'deployed') {
        v.controls.throttle = 0; v.controls.brake = 0; v.controls.steer = 0; v.controls.handbrake = true;
        const recall = (pl.vehicle && d > 45) || !pl.alive || this.level === 0 || u.officers.length === 0;
        if (recall) {
          let back = true;
          for (const o of [...u.officers]) {
            const od = Math.hypot(o.x - v.pos.x, o.z - v.pos.z);
            if (od < 3) { g.peds.remove(o); u.officers.splice(u.officers.indexOf(o), 1); }
            else { o.state = 'goto'; o.goal = { x: v.pos.x, z: v.pos.z }; o.runSpeed = 5.5; o.after = 'idle'; back = false; }
          }
          if (back || u.officers.length === 0) { u.state = 'pursue'; v.controls.handbrake = false; }
        }
      }
    }
  }

  updateHelis(dt) {
    const g = this.game, pl = g.player, night = g.env.night;
    const tp = pl.vehicle ? pl.vehicle.pos : pl.position;
    for (let i = this.helis.length - 1; i >= 0; i--) {
      const h = this.helis[i], v = h.vehicle;
      if (v.destroyed) {
        if (v.mode === 'remote') { v.mode = 'physics'; v.engineOn = false; h.light.intensity = 0; }
        h.deadT = (h.deadT || 0) + dt;
        if (h.deadT > 30) { this.helis.splice(i, 1); g.scene.remove(h.light.target); g.vehicles.remove(v); }
        continue;
      }
      const leave = h.leaving || this.level === 0;
      h.orbit += dt * 0.25;
      const focus = this.seen ? tp : this.lastKnown;
      let goal;
      if (leave) goal = new THREE.Vector3(v.pos.x + Math.sin(v.heading) * 100, 160, v.pos.z + Math.cos(v.heading) * 100);
      else {
        const gy = g.physics.groundHeight(focus.x, focus.z, 500, 1);
        goal = new THREE.Vector3(focus.x + Math.cos(h.orbit) * 40, Math.max(gy, 0) + 48, focus.z + Math.sin(h.orbit) * 40);
      }
      const dx = goal.x - v.pos.x, dy = goal.y - v.pos.y, dz = goal.z - v.pos.z;
      const d = Math.hypot(dx, dz);
      const sp = Math.min(38, d * 0.8);
      h.vel.x = damp(h.vel.x, (dx / (d || 1)) * sp, 1.2, dt);
      h.vel.z = damp(h.vel.z, (dz / (d || 1)) * sp, 1.2, dt);
      h.vel.y = damp(h.vel.y, clamp(dy, -8, 8), 1.5, dt);
      v.pos.addScaledVector(h.vel, dt);
      const look = leave ? Math.atan2(h.vel.x, h.vel.z) : Math.atan2(focus.x - v.pos.x, focus.z - v.pos.z);
      v.heading = dampAngle(v.heading, look, 1.5, dt);
      const lf = h.vel.x * Math.sin(v.heading) + h.vel.z * Math.cos(v.heading);
      const lr = -(h.vel.x * Math.cos(v.heading) - h.vel.z * Math.sin(v.heading));
      v.tiltP = damp(v.tiltP, clamp(lf / 80, -0.3, 0.3), 2, dt);
      v.tiltR = damp(v.tiltR, clamp(lr / 80, -0.3, 0.3), 2, dt);
      v.pitch = -v.tiltP; v.roll = v.tiltR;
      v.vel.copy(h.vel);
      h.light.intensity = night > 0.3 && !leave ? 800 : 0;
      h.light.target.position.set(tp.x, tp.y, tp.z);
      h.light.position.set(0, -0.3, 1.5);
      if (leave && Math.hypot(v.pos.x - tp.x, v.pos.z - tp.z) > 400) {
        this.helis.splice(i, 1); g.scene.remove(h.light.target); g.vehicles.remove(v); continue;
      }
      // marksman
      if (!leave && this.level >= 4 && this.seen && pl.alive) {
        h.fireCd -= dt;
        if (h.fireCd <= 0) {
          h.fireCd = rand(1.8, 3.2);
          const o = v.pos.clone().add(new THREE.Vector3(0, -0.8, 0));
          const aim = new THREE.Vector3(tp.x, tp.y + 1, tp.z).sub(o).normalize();
          g.combat.fire(v, o, aim, { id: 'rifle', dmg: 30, speed: 500, sound: 'rifle' }, 0.03);
        }
      }
    }
  }

  updateRoadblocks(dt) {
    const g = this.game, p = g.player.position;
    for (let i = this.roadblocks.length - 1; i >= 0; i--) {
      const rb = this.roadblocks[i];
      rb.t -= dt;
      const far = rb.cars.every((c) => Math.hypot(c.pos.x - p.x, c.pos.z - p.z) > 250);
      if ((rb.t < 0 && far) || (this.level === 0 && far)) {
        for (const c of rb.cars) { c.keep = false; c.police = null; if (c !== g.player.vehicle) g.vehicles.remove(c); }
        for (const o of rb.officers) g.peds.remove(o);
        this.roadblocks.splice(i, 1);
      }
    }
  }

  clearAll() {
    const g = this.game;
    this.setLevel(0);
    for (const u of this.units) { for (const o of u.officers) g.peds.remove(o); if (u.vehicle !== g.player.vehicle) g.vehicles.remove(u.vehicle); }
    for (const h of this.helis) { g.scene.remove(h.light.target); g.vehicles.remove(h.vehicle); }
    for (const rb of this.roadblocks) { for (const c of rb.cars) g.vehicles.remove(c); for (const o of rb.officers) g.peds.remove(o); }
    this.units = []; this.helis = []; this.roadblocks = [];
  }
}

return { Police };
})();

// ---- missions/Missions.js
const { MISSIONS, RANDOM_EVENTS, PACKAGE_SPOTS } = (() => {
// Story and side missions, random world events and hidden packages.
//
// STORY: Marco Reyes, a former getaway driver, returns to Port Solana. His
// old friend Dez (mechanic, Torque & Chrome) and the fixer Lena Vasquez pull
// him into a war with the Cobra crew, while crooked Detective Hale plays
// every side. It ends with one last score at Solana Savings & Trust.


const N = (i, j) => ({ x: lineX(i), z: lineZ(j) });
const V3 = (p, y = 0) => new THREE.Vector3(p.x, y, p.z);
const giver = {
  Dez: (c) => ({ shirt: c(0xd35400), pants: c(0x2d3436), skin: c(0x8d5524), hair: c(0x111111), shoes: c(0x222222) }),
  Lena: (c) => ({ shirt: c(0x7b1fa2), pants: c(0x111111), skin: c(0xe0ac69), hair: c(0x2a1a0e), shoes: c(0x111111) }),
  Hale: (c) => ({ shirt: c(0x8d8d7a), pants: c(0x3b3b3b), skin: c(0xf1c27d), hair: c(0x6b4a2b), shoes: c(0x3a2a1a) }),
  Rook: (c) => ({ shirt: c(0x1e3799), pants: c(0x222f3e), skin: c(0x6b4226), hair: c(0x111111), shoes: c(0xffffff) }),
};

function randomSidewalk(g, minD, maxD) {
  const p = g.player.position;
  for (let k = 0; k < 60; k++) {
    const ci = randInt(0, N_CELLS - 1), cj = randInt(0, N_CELLS - 1);
    if (isAirportCell(ci, cj)) continue;
    const r = lotRect(ci, cj);
    const side = randInt(0, 3);
    const x = side < 2 ? rand(r.x0 + 6, r.x1 - 6) : side === 2 ? r.x0 + 1.5 : r.x1 - 1.5;
    const z = side >= 2 ? rand(r.z0 + 6, r.z1 - 6) : side === 0 ? r.z0 + 1.5 : r.z1 - 1.5;
    const d = Math.hypot(x - p.x, z - p.z);
    if (d >= minD && d <= maxD) return { x, z };
  }
  return { x: p.x + 100, z: p.z };
}

const MISSIONS = [
  // ------------------------------------------------------------------ MAIN
  {
    id: 'm1', title: 'Homecoming', type: 'main', letter: 'D', giverName: 'Dez', giverColors: giver.Dez,
    start: (c) => c.spots.dez,
    reward: (m) => 1000 + Math.round((m.vars.health || 0) / 2),
    run: function* (m) {
      yield* m.say([
        ['Dez', 'Marco Reyes! Six years and you still walk like you own the block.'],
        ['Marco', 'Missed the smog. You said you had work.'],
        ['Dez', 'A Vesper GT for Lena Vasquez, downtown. She pays well for clean delivery. Clean, Marco.'],
      ]);
      const s = m.spots.dez;
      const car = m.vehicle('sports', s.x + 7, s.z + 2, Math.PI, { color: 0xc0392b });
      m.failIf(() => car.destroyed, 'The Vesper was destroyed.');
      const b = m.blip(car, { color: '#5fb8ff', label: 'Vesper GT', route: false });
      yield* m.until(() => { m.objective('Get in the <b class="b">Vesper GT</b>. Press <kbd>F</kbd>.'); return m.player.vehicle === car; });
      m.unblip(b);
      m.help('<kbd>W</kbd>/<kbd>S</kbd> drive and brake · <kbd>Space</kbd> handbrake · <kbd>V</kbd> camera · <kbd>H</kbd> horn');
      m.timer(170, 'Lena got tired of waiting.');
      const l = m.spots.lena;
      yield* m.reach(l.x, l.z, 6, { vehicle: car, stop: true, text: 'Deliver the Vesper to <b class="y">Vasquez Holdings</b> in Meridian.', ifNot: 'Get back in the <b class="b">Vesper GT</b>.' });
      m.clearTimer();
      m.vars.health = car.health;
      yield* m.say([
        ['Lena', `Mostly in one piece. ${car.health > 800 ? 'Impressive.' : 'Dez said you were good, not careful.'}`],
        ['Lena', 'I have bigger jobs. Come see me when you are ready.'],
      ]);
    },
  },
  {
    id: 'm2', title: 'Rush Hour', type: 'main', letter: 'L', giverName: 'Lena', giverColors: giver.Lena, requires: ['m1'],
    start: (c) => c.spots.lena,
    reward: (m) => 1500 + Math.round((m.vars.left || 0) * 25),
    run: function* (m) {
      yield* m.say([
        ['Lena', 'Before I trust you with my money, I want to see how you drive under pressure.'],
        ['Lena', 'A full loop of downtown. Beat my clock.'],
      ]);
      const l = m.spots.lena;
      const car = m.vehicle('sports', l.x + 8, l.z + 4, Math.PI / 2, { color: 0x111111 });
      m.failIf(() => car.destroyed, 'Your car was destroyed.');
      yield* m.until(() => { m.objective('Get in the <b class="b">car</b>.'); return m.player.vehicle === car; });
      yield* m.say([['Lena', 'Three... two... one. Go.']]);
      m.timer(120, 'Too slow. Lena is not impressed.');
      const cps = [[10, 7], [12, 7], [12, 11], [9, 11], [7, 11], [7, 8], [9, 6], [9, 9]];
      for (let i = 0; i < cps.length; i++) {
        const p = N(...cps[i]);
        yield* m.reach(p.x, p.z, 10, { vehicle: car, text: `Hit checkpoint <b class="y">${i + 1}/${cps.length}</b>.`, ifNot: 'Get back in the car!' });
      }
      m.vars.left = m.timeLeft;
      m.clearTimer();
      yield* m.say([['Lena', 'Fast and alive. Dez has a job for you next.']]);
    },
  },
  {
    id: 'm3', title: 'Repo Job', type: 'main', letter: 'D', giverName: 'Dez', giverColors: giver.Dez, requires: ['m2'],
    start: (c) => c.spots.dez, reward: 4000,
    run: function* (m) {
      yield* m.say([
        ['Dez', 'A movie producer up in Canyon Crest stopped paying for his Ronin X9.'],
        ['Dez', 'We repossess it. The alarm will bring heat, so lose the cops before you bring it here.'],
      ]);
      const s = m.spots.mansionCar;
      const car = m.vehicle('super', s.x, s.z, s.heading || 0, { color: 0xf1c40f });
      m.failIf(() => car.destroyed, 'The Ronin was destroyed.');
      const b = m.blip(car, { color: '#5fb8ff', label: 'Ronin X9' });
      yield* m.until(() => { m.objective('Steal the <b class="b">Ronin X9</b> in Canyon Crest.'); return m.player.vehicle === car; });
      m.unblip(b);
      m.game.audio.alarm(car);
      m.wanted(2);
      yield* m.until(() => {
        m.objective(m.player.vehicle === car ? 'Lose the <b class="r">cops</b>.' : 'Get back in the <b class="b">Ronin X9</b>.');
        return m.game.police.level === 0 && m.player.vehicle === car;
      });
      const r = m.spots.respray;
      yield* m.reach(r.x, r.z, 5, { vehicle: car, stop: true, text: 'Bring the Ronin to <b class="y">Torque & Chrome</b>.', ifNot: 'Get back in the <b class="b">Ronin X9</b>.' });
      yield* m.say([['Dez', 'Look at her. The producer is going to cry into his oat latte.']]);
    },
  },
  {
    id: 'm4', title: 'Freight Pickup', type: 'main', letter: 'L', giverName: 'Lena', giverColors: giver.Lena, requires: ['m3'],
    start: (c) => c.spots.lena, reward: 3500,
    run: function* (m) {
      yield* m.say([
        ['Lena', 'A shipment of mine is sitting in the Ironworks freight yard. The Cobra crew got there first.'],
        ['Lena', 'Take this Viper SMG. Bring my package to Coral Bay Pier.'],
      ]);
      m.give('smg', 150);
      m.player.armor = Math.max(m.player.armor, 50);
      const f = m.spots.freight;
      yield* m.reach(f.x - 40, f.z, 30, { text: 'Go to the <b class="y">freight yard</b> in Ironworks.' });
      for (let i = 0; i < 6; i++) {
        const g = m.ped('gang', f.x - 25 + rand(-14, 10), f.z + rand(-22, 22), { state: 'idle', hostile: true, weapon: i % 2 ? 'smg' : 'pistol', alertR: 50 });
        if (g) m.blip(g, { color: '#ff4d4d', route: false, size: 5 });
      }
      let got = false;
      m.pickup('package', f.x - 4, f.z, { onCollect: () => { got = true; } });
      m.blip({ x: f.x - 4, z: f.z }, { color: '#7be07b', label: 'Package', route: false });
      yield* m.until(() => { m.objective('Grab the <b class="g">package</b>. The Cobra crew is guarding it.'); return got; });
      m.blips.length = 0;
      const van = m.vehicle('van', f.x - 10, f.z + 22, 0, { color: 0xffffff });
      m.blip(van, { color: '#5fb8ff', label: 'Van', route: false });
      m.help('A van is parked nearby, or take any car.');
      yield* m.reach(PIER.x1 - 60, (PIER.z0 + PIER.z1) / 2, 7, { stop: true, ground: PIER.deckY + 1, text: 'Deliver the package to <b class="y">Coral Bay Pier</b>.' });
      yield* m.say([['Lena', 'My package. Untouched. You keep surprising me, Marco.']]);
    },
  },
  {
    id: 'm5', title: 'Loose Ends', type: 'main', letter: 'H', giverName: 'Hale', giverColors: giver.Hale, requires: ['m4'],
    start: (c) => c.spots.police, reward: 4000,
    run: function* (m) {
      yield* m.say([
        ['Hale', 'Detective Hale, PSPD. Relax, Reyes, I am not here for you.'],
        ['Hale', 'A Cobra courier is driving around with evidence that sinks your friends and me with them.'],
        ['Hale', 'Take the unmarked car. Stop him. Permanently.'],
      ]);
      const s = m.spots.police;
      const car = m.vehicle('police', s.x + 8, s.z + 6, 0);
      const sp = randomSidewalk(m.game, 140, 220);
      const roads = m.game.roads;
      const n = roads.nearestNode(sp.x, sp.z);
      const target = m.vehicle('sports', n.x + 4, n.z + 4, rand(0, 6.28), { color: 0x2e7d32, mode: 'physics' });
      target.driver = 'mission';
      target.health = 600;
      target.ai = new AIDriver(m.game, target, { mode: 'flee', target: () => m.player.position, speedMul: 0.82 });
      m.blip(target, { color: '#ff4d4d', label: 'Courier' });
      let lost = 0;
      yield* m.until(() => {
        m.objective(m.player.vehicle ? 'Take out the <b class="r">Cobra courier</b>.' : 'Get in a vehicle. Use the <b class="b">unmarked car</b>.');
        if (!target.destroyed && target.driver === 'mission') target.ai.update(m.dt);
        lost = m.dist(target) > 400 ? lost + m.dt : 0;
        if (lost > 6) { m.vars.failReason = 'The courier got away.'; return true; }
        return target.destroyed;
      });
      if (!target.destroyed) return 'fail';
      yield* m.say([['Hale', 'Clean. Well, loud. This never happened, understood?']]);
    },
  },
  {
    id: 'm6', title: 'Snake Pit', type: 'main', letter: 'D', giverName: 'Dez', giverColors: giver.Dez, requires: ['m5'],
    start: (c) => c.spots.dez, reward: 6000,
    run: function* (m) {
      yield* m.say([
        ['Dez', 'The Cobras torched my tow truck last night. They want a war.'],
        ['Dez', 'Their warehouse is two blocks north. Here is a Carbine and a vest. Bring back their ledger.'],
      ]);
      m.give('rifle', 150);
      m.player.armor = 100;
      const c = m.spots.cobra;
      yield* m.reach(c.x, c.z + 45, 14, { text: 'Go to the <b class="y">Cobra Freight</b> warehouse.' });
      const spawnWave = (pts, weapon) => pts.map((p) => {
        const e = m.ped('gang', p.x + rand(-1, 1), p.z + rand(-1, 1), { state: 'combat', hostile: true, weapon, alertR: 70, accuracy: 0.35 });
        if (e) { e.target = 'player'; m.blip(e, { color: '#ff4d4d', route: false, size: 5 }); }
        return e;
      }).filter(Boolean);
      let enemies = spawnWave(m.spots.cobraEnemies, 'smg');
      const alive = () => enemies.filter((e) => e.state !== 'dead' && !e.dead).length;
      yield* m.until(() => { m.objective(`Wipe out the <b class="r">Cobra crew</b>: ${alive()} left.`); return alive() === 0; });
      m.subtitle('Dez', 'More coming from the back! Stay sharp!', 3);
      enemies = spawnWave([{ x: c.x - 20, z: c.z - 18 }, { x: c.x, z: c.z - 20 }, { x: c.x + 20, z: c.z - 18 }, { x: c.x + 8, z: c.z - 22 }], 'rifle');
      yield* m.until(() => { m.objective(`Second wave: <b class="r">${alive()}</b> left.`); return alive() === 0; });
      let got = false;
      m.pickup('package', c.x, c.z - 4, { onCollect: () => { got = true; } });
      m.blip({ x: c.x, z: c.z - 4 }, { color: '#7be07b', label: 'Ledger', route: false });
      yield* m.until(() => { m.objective('Grab the <b class="g">ledger</b>.'); return got; });
      yield* m.say([['Dez', 'Names, dates, payments... and Hale is all over it. Take it to Lena.']]);
    },
  },
  {
    id: 'm7', title: 'High Flyer', type: 'main', letter: 'L', giverName: 'Lena', giverColors: giver.Lena, requires: ['m6'],
    start: (c) => c.spots.lena, reward: 7500,
    run: function* (m) {
      yield* m.say([
        ['Lena', 'Hale is selling us out to the Cobras. I need eyes over the whole city for what comes next.'],
        ['Lena', 'Borrow a helicopter from the airport and run a recon route up to the Solana sign.'],
      ]);
      const h = m.spots.airportHeli;
      const heli = m.vehicle('heli', h.x, h.z, h.heading || 0, { color: 0x1f3a5f });
      m.failIf(() => heli.destroyed, 'The Kestrel was destroyed.');
      const b = m.blip(heli, { color: '#5fb8ff', label: 'Kestrel' });
      yield* m.until(() => { m.objective('Steal the <b class="b">Kestrel helicopter</b> at Port Solana International.'); return m.player.vehicle === heli; });
      m.unblip(b);
      m.help('<kbd>Shift</kbd> climb · <kbd>Space</kbd> descend · <kbd>W</kbd><kbd>S</kbd> pitch · <kbd>A</kbd><kbd>D</kbd> strafe · <kbd>Q</kbd><kbd>E</kbd> turn', 9);
      m.wanted(2);
      const route = [[560, 620], [260, 520], [-120, 420], [-320, 120], [-220, -260], [20, -560], [130, -780]];
      for (let i = 0; i < route.length; i++) {
        const [x, z] = route[i];
        const top = m.game.physics.groundHeight(x, z, 2000, 1);
        const nx = route[i + 1] ? route[i + 1][0] : VIEWPOINT.x, nz = route[i + 1] ? route[i + 1][1] : VIEWPOINT.z;
        const heading = Math.atan2(nx - x, nz - z) + Math.PI / 2;
        yield* m.reach(x, z, 10, { air: true, y: Math.max(top, 0) + 45, heading, vehicle: heli, text: `Fly through the rings <b class="y">${i + 1}/${route.length}</b>.`, ifNot: 'Get back in the <b class="b">Kestrel</b>.' });
      }
      yield* m.reach(VIEWPOINT.x, VIEWPOINT.z, 9, { vehicle: heli, stop: true, text: 'Land at the <b class="y">Solana sign viewpoint</b>.', ifNot: 'Get back in the <b class="b">Kestrel</b>.' });
      if (m.game.police.level > 0) yield* m.until(() => { m.objective('Lose the <b class="r">cops</b>.'); return m.game.police.level === 0; });
      yield* m.say([['Lena', 'I saw everything I needed. Tomorrow we take what Hale has been hiding in the bank.']]);
    },
  },
  {
    id: 'm8', title: 'Last Call', type: 'main', letter: 'L', giverName: 'Lena', giverColors: giver.Lena, requires: ['m7'], final: true,
    start: (c) => c.spots.lena, reward: 50000,
    run: function* (m) {
      yield* m.say([
        ['Lena', 'Hale keeps his payoffs in a private vault at Solana Savings & Trust.'],
        ['Lena', 'Get inside, crack it, and get out. The whole city will come down on you. Do not stop.'],
        ['Marco', 'One last score. Same as always.'],
      ]);
      m.player.armor = 100;
      m.give('rifle', 120);
      const v = m.spots.vault, b = m.spots.bank;
      yield* m.reach(b.x, b.z, 4, { onFoot: true, small: true, text: 'Go to <b class="y">Solana Savings & Trust</b> on foot.', ifNot: 'Get out of the vehicle at the bank.' });
      m.wanted(3);
      m.game.police.lockLevel = true;
      const guards = [];
      for (let i = 0; i < 5; i++) {
        const e = m.ped('gang', v.x + rand(-14, 14), v.z + rand(4, 16), { state: 'combat', hostile: true, weapon: 'smg', colors: { shirt: new THREE.Color(0x1d1d1d), pants: new THREE.Color(0x1d1d1d), skin: new THREE.Color(0xc68642), hair: new THREE.Color(0x111111), shoes: new THREE.Color(0x111111) } });
        if (e) { e.target = 'player'; guards.push(e); }
      }
      const mk = m.marker('small', v.x, m.game.physics.groundHeight(v.x, v.z, 50, 1), v.z, 0x7be07b, { radius: 6 });
      let held = 0;
      yield* m.until(() => {
        const inside = Math.hypot(m.player.position.x - v.x, m.player.position.z - v.z) < 6 && !m.player.vehicle;
        if (inside) held += m.dt;
        m.objective(inside ? `Cracking the vault... <b class="g">${Math.min(100, Math.floor((held / 25) * 100))}%</b>` : 'Stay in the <b class="g">vault zone</b> to crack it.');
        return held >= 25;
      });
      m.removeMarker(mk);
      m.game.police.lockLevel = false;
      m.wanted(4);
      m.player.money += 0;
      m.help('Vault cracked. Get to the getaway car!');
      const car = m.vehicle('super', b.x + 12, b.z + 6, Math.PI / 2, { color: 0x111111 });
      m.blip(car, { color: '#5fb8ff', label: 'Getaway car', route: false });
      yield* m.until(() => {
        m.objective(m.game.police.level > 0 ? 'Lose the <b class="r">cops</b>. The getaway car is outside.' : 'You are clear.');
        return m.game.police.level === 0;
      });
      const s = m.spots.safehouse;
      yield* m.reach(s.x, s.z, 5, { text: 'Lie low at the <b class="y">safehouse</b>.' });
      yield* m.say([
        ['Lena', 'Hale is finished. The ledger is with the papers and his money is with us.'],
        ['Dez', 'To Port Solana. May it never change.'],
        ['Marco', 'It never does.'],
      ]);
    },
  },

  // ------------------------------------------------------------------ SIDE
  {
    id: 's1', title: 'Coastal Sprint', type: 'side', letter: 'R', giverName: 'Street Racer', repeatable: true, requires: ['m1'],
    start: () => ({ x: -754, z: -140 }), reward: 3000,
    run: function* (m) {
      const g = m.game;
      yield* m.say([['Racer', 'Coastal Sprint. Down the beach road, through Rosewood, back to Midtown. Winner takes the pot.']]);
      const car = m.vehicle('super', -771, -150, 0, { color: 0xe84393 });
      const cps = [N(0, 8), N(0, 12), N(0, 17), N(3, 17), N(3, 13), N(6, 13), N(6, 10)].map((p) => V3(p));
      const racers = [];
      const colors = [0x00cec9, 0xfdcb6e, 0x6c5ce7];
      for (let i = 0; i < 3; i++) {
        const r = m.vehicle(i === 2 ? 'sports' : 'super', -764 - (i % 2) * 4.5, -160 - i * 9, 0, { color: colors[i], mode: 'physics' });
        r.driver = 'mission';
        r.ai = new AIDriver(g, r, { mode: 'race', waypoints: cps.map((c) => c.clone().add(new THREE.Vector3(rand(-3, 3), 0, rand(-3, 3)))), speedMul: 0.84 + i * 0.04 });
        r.engineOn = true;
        racers.push(r);
        m.blip(r, { color: '#ff7675', route: false, size: 5 });
      }
      m.failIf(() => car.destroyed, 'Your car was wrecked.');
      yield* m.until(() => { m.objective('Get in your <b class="b">race car</b>.'); return m.player.vehicle === car; });
      car.engineOn = false;
      for (const n of ['3', '2', '1']) { m.game.hud.bigCount(n); g.audio.ui('tick'); yield* m.wait(1); }
      m.game.hud.bigCount('GO');
      g.audio.ui('go');
      car.engineOn = true;
      const finished = [];
      for (let i = 0; i < cps.length; i++) {
        const c = cps[i];
        const gen = m.reach(c.x, c.z, 11, { vehicle: car, text: `Checkpoint <b class="y">${i + 1}/${cps.length}</b>`, ifNot: 'Get back in your car!' });
        for (let r = gen.next(); !r.done; r = gen.next()) {
          for (const rc of racers) {
            if (rc.destroyed) continue;
            rc.ai.update(m.dt);
            if (rc.ai.wpIdx >= cps.length && !finished.includes(rc)) finished.push(rc);
          }
          const myProg = i + 1 - Math.hypot(car.pos.x - c.x, car.pos.z - c.z) / 1000;
          const pos = 1 + racers.filter((rc) => !rc.destroyed && (finished.includes(rc) || rc.ai.wpIdx - Math.hypot(rc.pos.x - cps[Math.min(rc.ai.wpIdx, cps.length - 1)].x, rc.pos.z - cps[Math.min(rc.ai.wpIdx, cps.length - 1)].z) / 1000 > myProg)).length;
          m.game.hud.setRacePos(pos, 4);
          yield;
        }
      }
      m.game.hud.setRacePos(null);
      const place = 1 + finished.length;
      if (place > 1) { m.vars.failReason = `You finished ${place === 2 ? '2nd' : place === 3 ? '3rd' : '4th'}.`; return 'fail'; }
      yield* m.say([['Racer', 'First place. The pot is yours.']]);
    },
  },
  {
    id: 's2', title: 'Fare Game', type: 'side', letter: 'T', giverName: 'Cab Dispatcher', repeatable: true, requires: ['m1'],
    start: (c) => c.spots.taxi, reward: (m) => m.vars.earned || 0,
    run: function* (m) {
      const g = m.game;
      yield* m.say([['Dispatch', 'Short a driver tonight. Three fares, tips depend on speed.']]);
      const s = m.spots.taxi;
      const cab = m.vehicle('taxi', s.x + 6, s.z + 14, 0);
      m.failIf(() => cab.destroyed, 'The cab was wrecked.');
      m.vars.earned = 0;
      for (let f = 0; f < 3; f++) {
        yield* m.until(() => { m.objective('Get in the <b class="b">taxi</b>.'); return m.player.vehicle === cab; });
        const pickupPt = randomSidewalk(g, 120, 320);
        const fare = m.ped('civ', pickupPt.x, pickupPt.z, { state: 'idle' });
        if (fare) fare.faceTarget = cab.pos;
        yield* m.reach(pickupPt.x, pickupPt.z, 9, { vehicle: cab, stop: true, text: `Fare ${f + 1}/3: pick up the <b class="b">passenger</b>.`, ifNot: 'Get back in the <b class="b">taxi</b>.' });
        if (fare) g.peds.remove(fare);
        g.audio.ui('confirm');
        const dest = randomSidewalk(g, 300, 650);
        const dist = Math.hypot(dest.x - pickupPt.x, dest.z - pickupPt.z);
        m.timer(dist / 10 + 25, 'The passenger gave up and got out.');
        yield* m.reach(dest.x, dest.z, 9, { vehicle: cab, stop: true, text: `Take the passenger to the <b class="y">destination</b>.`, ifNot: 'Get back in the <b class="b">taxi</b>.' });
        const pay = 180 + Math.round(Math.max(0, m.timeLeft) * 9);
        m.clearTimer();
        m.vars.earned += pay;
        g.hud.notify(`Fare paid: $${pay}`, 'money', 3);
      }
    },
  },
  {
    id: 's3', title: 'Bounty: Viper', type: 'side', letter: 'B', giverName: 'Rook', giverColors: giver.Rook, requires: ['m2'],
    start: (c) => c.spots.arms, reward: 3500,
    run: function* (m) {
      yield* m.say([
        ['Rook', 'Bail bonds. "Viper" Okafor skipped court and is holding court in Rosewood Park with his bodyguards.'],
        ['Rook', 'Bring him down. Dead or alive pays the same.'],
      ]);
      const c = m.game.city;
      const park = c.pois.filter((p) => p.type === 'park').sort((a, b) => b.z - a.z)[0];
      const target = m.ped('civ', park.x + 6, park.z + 4, { state: 'idle', colors: { shirt: new THREE.Color(0xf1c40f), pants: new THREE.Color(0x111111), skin: new THREE.Color(0x6b4226), hair: new THREE.Color(0x111111), shoes: new THREE.Color(0xffffff) } });
      target.health = 160;
      m.blip(target, { color: '#ff4d4d', label: 'Viper' });
      for (let i = 0; i < 3; i++) m.ped('gang', park.x + rand(-8, 8), park.z + rand(-8, 8), { state: 'idle', hostile: true, weapon: 'pistol', alertR: 35 });
      let fled = false;
      yield* m.until(() => {
        const d = m.dist(target);
        if (!fled && d < 40) { fled = true; target.state = 'flee'; target.timer = 999; target.fleeFrom = m.player.position; target.walkSpeed = 2; }
        if (fled && target.state === 'flee') target.fleeFrom = m.player.position;
        m.objective(fled ? '<b class="r">Viper</b> is running! Take him down.' : 'Find <b class="r">Viper</b> in the park.');
        if (fled && d > 260) { m.vars.failReason = 'Viper escaped.'; return true; }
        return target.state === 'dead' || target.dead;
      });
      if (!(target.state === 'dead' || target.dead)) return 'fail';
      yield* m.say([['Rook', 'Viper is off the board. Pleasure doing business.']]);
    },
  },
];

// ------------------------------------------------------------------ events
const RANDOM_EVENTS = [
  // purse snatcher
  (g) => {
    const p = g.player.position;
    const victim = g.peds.list.find((q) => q.role === 'civ' && q.state === 'walk' && Math.hypot(q.x - p.x, q.z - p.z) > 25 && Math.hypot(q.x - p.x, q.z - p.z) < 70);
    if (!victim) return null;
    const thief = g.peds.spawn('civ', victim.x + 1.5, victim.z + 1.5, { state: 'flee', keep: true, colors: { shirt: new THREE.Color(0x222222), pants: new THREE.Color(0x333333), skin: new THREE.Color(0xc68642), hair: new THREE.Color(0x111111), shoes: new THREE.Color(0x111111) } });
    if (!thief) return null;
    thief.timer = 999; thief.fleeFrom = { x: victim.x, z: victim.z }; thief.health = 70;
    victim.state = 'cower'; victim.timer = 6;
    g.hud.subtitle('Woman', 'My bag! Someone stop him!', 3);
    g.hud.notify('Random event: <b>purse snatcher</b>. Tackle him or take him down.', 'mission', 5);
    let t = 0;
    return {
      blip: () => ({ x: thief.x, z: thief.z, color: '#ff4d4d', route: false, size: 6 }),
      update(dt) {
        t += dt;
        thief.fleeFrom = { x: g.player.position.x, z: g.player.position.z };
        const d = Math.hypot(thief.x - g.player.position.x, thief.z - g.player.position.z);
        if (d < 1.6 && !g.player.vehicle && thief.state !== 'knocked' && thief.state !== 'dead') {
          g.peds.knock(thief, (thief.x - g.player.position.x) * 2, 2, (thief.z - g.player.position.z) * 2);
          thief.timer = 0;
        }
        if (thief.state === 'knocked' || thief.state === 'dead' || thief.dead) {
          g.combat.spawnPickup('cash', thief.x, thief.y, thief.z, randInt(250, 500));
          g.hud.notify('You stopped the thief. Grab the wallet.', 'money', 4);
          thief.keep = false;
          return true;
        }
        if (t > 70 || d > 230) { g.hud.notify('The thief got away.', 'warn', 3); return false; }
        return undefined;
      },
      cleanup() { thief.keep = false; if (thief.state !== 'dead') { thief.state = 'flee'; thief.timer = 8; } },
    };
  },
  // stranded motorist
  (g) => {
    const pv = g.player.vehicle;
    if (!pv || pv.isAir || pv.isBike) return null;
    const p = g.player.position;
    const e = g.roads.nearestEdge(p.x + Math.sin(pv.heading) * 90, p.z + Math.cos(pv.heading) * 90);
    if (!e.edge) return null;
    const pos = g.roads.lanePos(e.edge, e.edge.lanes - 1, e.edge.startTrim + Math.min(e.s, e.edge.laneLen - 4), { x: 0, z: 0 });
    const car = g.vehicles.spawn('sedan', pos.x + e.edge.rx * 2, pos.z + e.edge.rz * 2, Math.atan2(e.edge.dx, e.edge.dz));
    car.health = 300; car.keep = true;
    const ped = g.peds.spawn('civ', pos.x + e.edge.rx * 5.5, pos.z + e.edge.rz * 5.5, { state: 'idle', keep: true });
    if (!ped) return null;
    ped.faceTarget = g.player.position;
    g.hud.notify('Random event: <b>stranded motorist</b> needs a ride.', 'mission', 5);
    let stage = 0, dest = null, t = 0;
    return {
      blip: () => (stage === 0 ? { x: ped.x, z: ped.z, color: '#5fb8ff', route: true, size: 6 } : { x: dest.x, z: dest.z, color: '#ffd23f', route: true, size: 8 }),
      update(dt) {
        t += dt;
        const v = g.player.vehicle;
        if (stage === 0) {
          if (t > 90 || ped.state === 'dead' || ped.state === 'flee') return false;
          if (v && Math.hypot(v.pos.x - ped.x, v.pos.z - ped.z) < 8 && v.speed < 2) {
            g.peds.remove(ped);
            stage = 1;
            dest = randomSidewalk(g, 300, 600);
            g.hud.subtitle('Motorist', 'Thank you! Can you take me across town?', 3);
          }
        } else {
          if (!v) { g.hud.notify('The motorist walked off.', 'warn', 3); return false; }
          if (Math.hypot(v.pos.x - dest.x, v.pos.z - dest.z) < 9 && v.speed < 2) {
            g.player.money += 400; g.hud.moneyDelta(400); g.audio.cash();
            g.hud.subtitle('Motorist', 'Lifesaver. Here, take this.', 3);
            return true;
          }
          if (t > 200) return false;
        }
        return undefined;
      },
      cleanup() { car.keep = false; ped.keep = false; if (stage === 0) g.peds.remove(ped); },
    };
  },
];

// ------------------------------------------------------------------ hidden packages
let pkgCache = null;
function PACKAGE_SPOTS(city) {
  if (pkgCache) return pkgCache;
  const s = city.spots;
  const parks = city.pois.filter((p) => p.type === 'park');
  const list = [
    { x: PIER.x0 + 5, z: (PIER.z0 + PIER.z1) / 2, y: PIER.deckY + 1 },
    { x: VIEWPOINT.x + 4, z: VIEWPOINT.z - 3 },
    s.garageRoof && { x: s.garageRoof.x, z: s.garageRoof.z, y: s.garageRoof.y + 0.5 },
    s.hospitalRoof && { x: s.hospitalRoof.x, z: s.hospitalRoof.z, y: s.hospitalRoof.y + 0.5 },
    { x: 948, z: 990 },
    { x: shoreX(980) + 25, z: 980 },
    { x: shoreX(-640) + 20, z: -640 },
    parks[0] && { x: parks[0].x + 7, z: parks[0].z + 7 },
    parks[2] && { x: parks[2].x - 7, z: parks[2].z - 7 },
    s.freight && { x: s.freight.x, z: s.freight.z + 10 },
    { x: AIRPORT.runwayX1 - 10, z: AIRPORT.runwayZ + 30 },
    city.canyonCurve && (() => { const p = city.canyonCurve.getPointAt(0.55); return { x: p.x + 9, z: p.z }; })(),
    { x: CITY_MIN - 10, z: 1120 },
  ].filter(Boolean);
  pkgCache = list;
  return list;
}


return { MISSIONS, RANDOM_EVENTS, PACKAGE_SPOTS };
})();

// ---- missions/MissionSystem.js
const { Marker, MissionSystem } = (() => {
// Mission framework: story progression and unlocks, mission-giver NPCs,
// start markers, generator-based mission scripts with objectives,
// checkpoints, blips + GPS routes, timers, fail conditions, rewards,
// completion/failure screens, random world events, hidden packages and saving.


const SAVE_KEY = 'portsolana.save.v1';

function gradientTexture(color) {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  void color;
  return t;
}
function letterTexture(letter, color) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(64, 64, 58, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#000'; ctx.lineWidth = 6; ctx.stroke();
  ctx.fillStyle = '#111'; ctx.font = 'bold 76px Impact, Arial Black, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(letter, 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

class Marker {
  constructor(scene, kind, x, y, z, color = 0xffc83a, opts = {}) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.position.set(x, y, z);
    this.kind = kind;
    const grad = Marker.grad || (Marker.grad = gradientTexture());
    const r = opts.radius || (kind === 'start' ? 1.3 : kind === 'small' ? 1.6 : 5);
    const h = kind === 'start' ? 1.8 : kind === 'small' ? 2 : 14;
    if (kind === 'ring') {
      const tor = new THREE.Mesh(new THREE.TorusGeometry(r, 0.5, 8, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, toneMapped: false }));
      tor.rotation.y = opts.heading || 0;
      this.group.add(tor);
      this.ring = tor;
    } else {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 32, 1, true),
        new THREE.MeshBasicMaterial({ color, map: grad, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, opacity: 0.9 }));
      cyl.position.y = h / 2;
      this.group.add(cyl);
      const disc = new THREE.Mesh(new THREE.RingGeometry(r * 0.75, r, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }));
      disc.position.y = 0.08;
      this.group.add(disc);
      if (opts.letter) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: letterTexture(opts.letter, '#' + new THREE.Color(color).getHexString()), depthTest: false, toneMapped: false }));
        s.scale.set(1.2, 1.2, 1);
        s.position.y = h + 1.4;
        s.renderOrder = 5;
        this.group.add(s);
        this.sprite = s;
      }
    }
    scene.add(this.group);
    this.t = Math.random() * 6;
  }
  update(dt) {
    this.t += dt;
    if (this.sprite) this.sprite.position.y = 3.2 + Math.sin(this.t * 2) * 0.15;
    if (this.ring) this.ring.material.opacity = 0.6 + Math.sin(this.t * 4) * 0.2;
    this.group.children[0].rotation.y += dt * 0.5;
  }
  set visible(v) { this.group.visible = v; }
  dispose() { this.scene.remove(this.group); }
}

class MissionContext {
  constructor(sys, def) {
    this.sys = sys;
    this.game = sys.game;
    this.def = def;
    this.vehicles = [];
    this.peds = [];
    this.pickups = [];
    this.markers = [];
    this.blips = [];
    this.fails = [];
    this.deadline = null;
    this.vars = {};
    this.startTime = sys.game.time;
    this.dt = 0;
  }
  get player() { return this.game.player; }
  get city() { return this.game.city; }
  get spots() { return this.game.city.spots; }

  objective(html) { this.game.hud.setObjective(html); }
  help(html, sec = 6) { this.game.hud.notify(html, 'mission', sec); }
  subtitle(who, text, sec) { this.game.hud.subtitle(who, text, sec); }
  *say(lines) {
    for (const [who, text] of lines) {
      const sec = clamp(text.length / 15 + 1.2, 2.5, 7);
      this.subtitle(who, text, sec);
      yield* this.wait(sec);
    }
  }
  *wait(sec) {
    const end = this.game.time + sec;
    while (this.game.time < end) yield;
  }
  *until(fn) { while (!fn()) yield; }

  blip(target, opts = {}) {
    const b = { target, color: opts.color || '#ffd23f', label: opts.label || '', route: opts.route !== false, kind: opts.kind || 'objective', size: opts.size || 8 };
    this.blips.push(b);
    return b;
  }
  unblip(b) { const i = this.blips.indexOf(b); if (i >= 0) this.blips.splice(i, 1); }

  marker(kind, x, y, z, color, opts) {
    const m = new Marker(this.game.scene, kind, x, y, z, color, opts);
    this.markers.push(m);
    return m;
  }
  removeMarker(m) { const i = this.markers.indexOf(m); if (i >= 0) this.markers.splice(i, 1); m.dispose(); }

  *reach(x, z, r = 6, opts = {}) {
    const g = this.game;
    const y = opts.y ?? g.physics.groundHeight(x, z, opts.ground ?? 500, 1);
    const air = opts.air;
    const m = this.marker(air ? 'ring' : opts.small ? 'small' : 'check', x, air ? opts.y : y, z, opts.color || 0xffc83a, { radius: air ? 9 : r, heading: opts.heading });
    const b = this.blip({ x, z }, { color: opts.blipColor || '#ffd23f', label: opts.label, route: !air });
    if (opts.text) this.objective(opts.text);
    for (;;) {
      const p = g.player;
      const pos = p.vehicle ? p.vehicle.pos : p.position;
      const okVeh = !opts.vehicle || p.vehicle === opts.vehicle;
      const okFoot = !opts.onFoot || !p.vehicle;
      const anyVeh = !opts.inVehicle || !!p.vehicle;
      const d = Math.hypot(pos.x - x, pos.z - z);
      const dy = Math.abs(pos.y - (air ? opts.y : y));
      if (d < (air ? 10 : r) && okVeh && okFoot && anyVeh && dy < (air ? 10 : 6) && (!opts.stop || !p.vehicle || p.vehicle.speed < 2)) break;
      if (opts.ifNot && !okVeh) this.objective(opts.ifNot);
      else if (opts.text) this.objective(opts.text);
      yield;
    }
    this.removeMarker(m);
    this.unblip(b);
    g.audio.checkpoint();
  }

  vehicle(type, x, z, heading = 0, opts = {}) {
    const v = this.game.vehicles.spawn(type, x, z, heading, { mode: opts.mode || 'parked', color: opts.color, y: opts.y });
    v.missionTag = this.def.id;
    v.keep = true;
    this.vehicles.push(v);
    return v;
  }
  ped(role, x, z, opts = {}) {
    const p = this.game.peds.spawn(role, x, z, { ...opts, missionTag: this.def.id, keep: true });
    if (p) this.peds.push(p);
    return p;
  }
  pickup(kind, x, z, opts = {}) {
    const y = this.game.physics.groundHeight(x, z, 500, 1);
    const p = this.game.combat.spawnPickup(kind, x, y, z, opts.amount || 0, opts.weaponId, { permanent: true, onCollect: opts.onCollect });
    this.pickups.push(p);
    return p;
  }
  failIf(fn, reason) { this.fails.push({ fn, reason }); }
  clearFails() { this.fails = []; }
  timer(sec, reason = 'You ran out of time.') { this.deadline = this.game.time + sec; this.deadlineReason = reason; }
  clearTimer() { this.deadline = null; }
  get timeLeft() { return this.deadline === null ? null : this.deadline - this.game.time; }
  wanted(n) { this.game.police.setLevel(n); }
  give(id, ammo) { this.game.player.give(id, ammo); this.game.hud.notify(`Received: ${id.toUpperCase()}`, 'info', 3); }
  cine(pos, target, sec) { this.game.cameraCtl.setCinematic(pos, target, sec); }
  dist(a) { const p = this.game.player; const pos = p.vehicle ? p.vehicle.pos : p.position; return Math.hypot(pos.x - (a.x ?? a.pos.x), pos.z - (a.z ?? a.pos.z)); }

  cleanup(passed) {
    const g = this.game;
    for (const m of this.markers) m.dispose();
    this.markers = [];
    this.blips = [];
    for (const p of this.pickups) g.combat.removePickup(p);
    for (const v of this.vehicles) {
      v.missionTag = null;
      if (v.ai && !v.police) v.ai = null;
      if (!passed && v !== g.player.vehicle) g.vehicles.remove(v);
      else { v.keep = v === g.player.vehicle; if (v.driver === 'mission') v.driver = null; }
    }
    for (const p of this.peds) { p.missionTag = null; p.keep = false; if (!passed || p.role === 'giver') g.peds.remove(p); }
    g.hud.setObjective('');
    g.police.lockLevel = false;
  }
}

class MissionSystem {
  constructor(game) {
    this.game = game;
    this.defs = MISSIONS;
    this.completed = new Set();
    this.active = null;
    this.gen = null;
    this.startMarkers = new Map();
    this.givers = new Map();
    this.eventT = 90;
    this.event = null;
    this.packages = new Set();
    this.packagePickups = [];
    this.ended = false;
    this.cooldown = 0;
  }

  init() {
    this.load();
    for (const def of this.defs) {
      const s = def.start(this.game.city);
      def._pos = s;
      const color = def.type === 'main' ? 0xffc83a : 0x5fb8ff;
      const m = new Marker(this.game.scene, 'start', s.x, this.game.physics.groundHeight(s.x, s.z, 500, 1), s.z, color, { letter: def.letter });
      this.startMarkers.set(def.id, m);
    }
    PACKAGE_SPOTS(this.game.city).forEach((p, i) => {
      if (this.packages.has(i)) return;
      const y = this.game.physics.groundHeight(p.x, p.z, p.y ?? 500, 1);
      const pk = this.game.combat.spawnPickup('package', p.x, y, p.z, 0, null, { permanent: true, onCollect: () => this.collectPackage(i) });
      this.packagePickups.push(pk);
    });
    this.refreshMarkers();
  }

  available(def) {
    if (this.completed.has(def.id) && !def.repeatable) return false;
    return (def.requires || []).every((r) => this.completed.has(r));
  }

  refreshMarkers() {
    for (const def of this.defs) {
      const m = this.startMarkers.get(def.id);
      m.visible = !this.active && this.available(def);
    }
  }

  blips() {
    const out = [];
    if (this.active) {
      for (const b of this.active.blips) {
        const t = b.target;
        const x = t.pos ? t.pos.x : t.x, z = t.pos ? t.pos.z : t.z;
        if (t.state === 'dead' || t.destroyed) continue;
        out.push({ x, z, color: b.color, route: b.route, label: b.label, size: b.size });
      }
    } else {
      for (const def of this.defs) {
        if (!this.available(def)) continue;
        out.push({ x: def._pos.x, z: def._pos.z, color: def.type === 'main' ? '#ffc83a' : '#5fb8ff', letter: def.letter, label: def.title, route: false, size: 9 });
      }
    }
    if (this.event && this.event.blip) out.push(this.event.blip());
    return out;
  }

  start(def) {
    const g = this.game;
    if (this.active) return;
    const ctx = new MissionContext(this, def);
    this.active = ctx;
    this.gen = def.run(ctx);
    this.refreshMarkers();
    g.hud.missionTitle(def.title, def.type === 'main' ? 'MAIN MISSION' : 'SIDE MISSION');
    g.audio.missionStart();
    g.events.emit('missionStart', def);
    this.giversVisible(false);
  }

  pass() {
    const g = this.game, ctx = this.active, def = ctx.def;
    ctx.cleanup(true);
    this.active = null; this.gen = null;
    this.completed.add(def.id);
    const reward = typeof def.reward === 'function' ? def.reward(ctx) : def.reward;
    g.player.money += reward;
    g.hud.moneyDelta(reward);
    if (def.onPass) def.onPass(g);
    const t = g.time - ctx.startTime;
    g.hud.banner('MISSION COMPLETE', `${def.title}  ·  ${formatMoney(reward)}  ·  ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, 'pass');
    g.audio.missionPass();
    const unlocked = this.defs.filter((d) => (d.requires || []).includes(def.id) && this.available(d));
    for (const u of unlocked) g.hud.notify(`New mission available: <b>${u.title}</b> (${u.giverName})`, 'mission', 7);
    this.cooldown = 4;
    this.refreshMarkers();
    this.save();
    g.events.emit('missionPassed', def);
    if (def.final && !this.ended) {
      this.ended = true;
      setTimeout(() => g.hud.banner('PORT SOLANA', 'Story complete. The city is yours. Keep exploring, racing and taking side jobs.', 'pass', 9), 5500);
    }
  }

  fail(reason) {
    const g = this.game, ctx = this.active;
    if (!ctx) return;
    const def = ctx.def;
    ctx.cleanup(false);
    this.active = null; this.gen = null;
    g.hud.banner('MISSION FAILED', reason, 'fail', 6, [{ label: 'Retry (Enter)', key: 'Enter', fn: () => this.retry(def) }]);
    g.audio.missionFail();
    this.lastFailed = def;
    this.cooldown = 5;
    this.refreshMarkers();
    g.events.emit('missionFailed', def);
  }

  retry(def) {
    const g = this.game;
    if (this.active || !g.player.alive) return;
    const s = def._pos;
    g.player.teleport(s.x + 3, s.z + 3);
    g.police.clearAll();
    this.start(def);
  }

  giversVisible(v) {
    if (v) return;
    for (const p of this.givers.values()) if (p) this.game.peds.remove(p);
    this.givers.clear();
  }

  manageGivers() {
    const g = this.game, pp = g.player.position;
    for (const def of this.defs) {
      if (!def.giverName || !def.giverColors) continue;
      const key = def.giverName;
      const near = Math.hypot(def._pos.x - pp.x, def._pos.z - pp.z) < 120 && !this.active && this.available(def);
      const cur = this.givers.get(key);
      if (near && !cur) {
        const p = g.peds.spawn('giver', def._pos.x + 1.8, def._pos.z - 1.2, { state: 'idle', keep: true, colors: def.giverColors(g.peds.c) });
        if (p) { p.faceTarget = g.player.position; p.health = 9999; this.givers.set(key, p); }
      } else if (!near && cur && (!this.available(def) || Math.hypot(def._pos.x - pp.x, def._pos.z - pp.z) > 150 || this.active)) {
        g.peds.remove(cur);
        this.givers.delete(key);
      }
    }
  }

  update(dt) {
    const g = this.game;
    this.cooldown -= dt;
    for (const m of this.startMarkers.values()) if (m.group.visible) m.update(dt);
    if (this.active) {
      for (const m of this.active.markers) m.update(dt);
      const ctx = this.active;
      ctx.dt = dt;
      if (!g.player.alive) { this.fail(g.player.state === 'busted' ? 'You were arrested.' : 'You were taken down.'); return; }
      for (const f of ctx.fails) if (f.fn()) { this.fail(f.reason); return; }
      if (ctx.deadline !== null && g.time > ctx.deadline) { this.fail(ctx.deadlineReason); return; }
      g.hud.setTimer(ctx.timeLeft);
      let r;
      try { r = this.gen.next(); }
      catch (e) { console.error('Mission script error', e); this.fail('Mission error.'); return; }
      if (r.done && this.active === ctx) {
        if (r.value === 'fail') this.fail(ctx.vars.failReason || 'Mission failed.');
        else this.pass();
      }
    } else {
      g.hud.setTimer(null);
      this.manageGivers();
      // start markers
      if (this.cooldown <= 0 && g.player.alive) {
        const p = g.player;
        const pos = p.vehicle ? p.vehicle.pos : p.position;
        for (const def of this.defs) {
          if (!this.available(def)) continue;
          const d = Math.hypot(pos.x - def._pos.x, pos.z - def._pos.z);
          if (d < 2.4 && (!p.vehicle || p.vehicle.speed < 2)) {
            if (g.police.level > 0) { g.hud.help('Lose the cops before starting a mission.'); continue; }
            this.start(def);
            break;
          }
        }
      }
      this.updateEvents(dt);
    }
    if (g.input.pressed('Enter') && this.lastFailed && !this.active && g.hud.bannerOpen) this.retry(this.lastFailed);
  }

  updateEvents(dt) {
    const g = this.game;
    if (this.event) {
      const r = this.event.update(dt);
      if (r !== undefined) { this.event.cleanup(); this.event = null; this.eventT = rand(70, 140); }
      return;
    }
    this.eventT -= dt;
    if (this.eventT <= 0 && g.police.level === 0) {
      const ev = pick(RANDOM_EVENTS);
      this.event = ev(g);
      if (!this.event) this.eventT = 20;
    }
  }

  collectPackage(i) {
    const g = this.game;
    this.packages.add(i);
    g.player.stats.packages = this.packages.size;
    const total = PACKAGE_SPOTS(g.city).length;
    g.player.money += 500;
    g.hud.moneyDelta(500);
    g.hud.notify(`Hidden package ${this.packages.size}/${total} found`, 'money', 4);
    if (this.packages.size === total) {
      g.player.money += 25000;
      g.player.give('sniper', 30);
      g.hud.banner('ALL PACKAGES FOUND', '+$25,000 and the Longshot .50', 'pass');
    }
    this.save();
  }

  // ----------------------------------------------------------- persistence
  save() {
    const p = this.game.player;
    const data = {
      money: p.money, completed: [...this.completed], packages: [...this.packages],
      weapons: Object.fromEntries(Object.entries(p.weapons).map(([k, v]) => [k, { owned: v.owned, clip: v.clip, ammo: v.ammo }])),
      stats: p.stats, skills: p.skills, armor: p.armor, time: this.game.env.time,
    };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* ignore */ }
  }
  load() {
    if (this.game.mode === 'new') return;
    let d = null;
    try { d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch { d = null; }
    if (!d) return;
    const p = this.game.player;
    p.money = d.money ?? p.money;
    (d.completed || []).forEach((id) => this.completed.add(id));
    (d.packages || []).forEach((i) => this.packages.add(i));
    if (d.weapons) for (const [k, v] of Object.entries(d.weapons)) if (p.weapons[k]) Object.assign(p.weapons[k], v);
    if (d.stats) Object.assign(p.stats, d.stats);
    if (d.skills) Object.assign(p.skills, d.skills);
    p.armor = d.armor || 0;
    if (d.time !== undefined) this.game.env.time = d.time;
  }
  static hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } }
  static wipe() { try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ } }
}

return { Marker, MissionSystem };
})();

// ---- ui/Minimap.js
const { toMap, renderMapCanvas, MapDrawer, drawIcon } = (() => {
// Map rendering: a pre-rendered top-down city map used by the rotating
// radar-style minimap and the full-screen pause map (with GPS routes,
// blips, police, search areas and waypoints).


const MAP_SIZE = 2048;
const SCALE = MAP_SIZE / (WORLD_HALF * 2); // px per metre
const toMap = (x, z) => [(x + WORLD_HALF) * SCALE, (z + WORLD_HALF) * SCALE];

const POI_STYLE = {
  hospital: ['#ff4757', 'H'], police: ['#3c8dff', 'P'], gas: ['#ffa502', 'G'], arms: ['#ff7f50', 'A'], respray: ['#2ed573', 'R'],
  safehouse: ['#ffffff', 'S'], airport: ['#a4b0be', 'X'], shop: ['#eccc68', '$'], taxi: ['#f7c600', 'T'], pier: ['#70a1ff', 'W'],
  view: ['#c8d6e5', 'V'], garage: ['#57606f', 'P'], lena: ['#d6a2e8', ''], bank: ['#f6e58d', '$'], park: null,
};

function renderMapCanvas(city) {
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

class MapDrawer {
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

function drawIcon(ctx, x, y, color, letter, r = 7, fg = '#111') {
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

return { toMap, renderMapCanvas, MapDrawer, drawIcon };
})();

// ---- ui/HUD.js
const { HUD } = (() => {
// In-game HUD: minimap with health/armour/stamina, wanted stars, money,
// weapon + ammo, objectives, subtitles, notifications, area/vehicle names,
// speedometer, crosshair, mission timer, banners, weapon wheel and chat.


const STAR_SVG = '<svg viewBox="0 0 24 24" class="star"><path fill="#fff" stroke="#000" stroke-width="1" d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 21l1.6-7L2 9.2l7.1-.6z"/></svg>';

class HUD {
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


return { HUD };
})();

// ---- ui/Menus.js
const { Menus } = (() => {
// Front-end screens: loading, title menu, pause menu (map with waypoints,
// missions, character & stats, settings, online, controls) and the shop.


const CONTROLS = [
  ['On foot', ''],
  ['Move', 'W A S D'], ['Look', 'Mouse'], ['Sprint', 'Shift'], ['Jump', 'Space'], ['Crouch', 'C'], ['Walk toggle', 'X'],
  ['Aim / Fire', 'Right mouse / Left mouse'], ['Reload', 'R'], ['Weapon wheel', 'Hold Tab'], ['Select weapon', '1-7 / Mouse wheel'],
  ['Enter / exit vehicle', 'F'], ['Interact (shop, save, repair)', 'E'], ['Camera mode', 'V'],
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

class Menus {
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

return { Menus };
})();

// ---- audio/AudioEngine.js
const { AudioEngine } = (() => {
// Fully synthesized audio (Web Audio API) — no external files:
// engine loops per vehicle class, tyre squeal, sirens, gunshots, explosions,
// impacts, footsteps, city/beach/night ambience, rain & thunder, wind,
// UI sounds, mission stingers and two generative in-car radio stations.


const _v = new THREE.Vector3();

class AudioEngine {
  constructor(game) {
    this.game = game;
    this.ctx = null;
    this.ready = false;
    this.radioIdx = 1;
    this.stations = ['OFF', 'NEON FM 98.4', 'COASTLINE LO-FI'];
  }
  get radioName() { return this.game.player && this.game.player.vehicle && this.ready && this.radioIdx ? this.stations[this.radioIdx] : ''; }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    comp.connect(this.master);
    this.bus = comp;
    this.sfx = ctx.createGain(); this.sfx.connect(comp);
    this.music = ctx.createGain(); this.music.connect(comp);
    this.amb = ctx.createGain(); this.amb.connect(comp);
    // noise buffer
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // brown noise
    this.brownBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = this.brownBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    this.buildLoops();
    this.applyVolumes();
    this.game.settings.onChange(() => this.applyVolumes());
    this.ready = true;
    this.radioNext = 0;
    this.step = 0;
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = this.game.settings;
    this.master.gain.value = s.get('master');
    this.sfx.gain.value = s.get('sfx');
    this.music.gain.value = s.get('music') * 0.55;
    this.amb.gain.value = s.get('ambient');
  }

  noise(buf = this.noiseBuf) {
    const n = this.ctx.createBufferSource();
    n.buffer = buf; n.loop = true;
    n.start(0, Math.random());
    return n;
  }

  buildLoops() {
    const ctx = this.ctx;
    // engine: saw + square through lowpass with waveshaper growl
    const eng = (this.eng = {});
    eng.o1 = ctx.createOscillator(); eng.o1.type = 'sawtooth';
    eng.o2 = ctx.createOscillator(); eng.o2.type = 'square';
    eng.sub = ctx.createOscillator(); eng.sub.type = 'sine';
    eng.f = ctx.createBiquadFilter(); eng.f.type = 'lowpass'; eng.f.Q.value = 3;
    eng.g = ctx.createGain(); eng.g.gain.value = 0;
    const ws = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = (i / 128) - 1; curve[i] = Math.tanh(x * 2.5); }
    ws.curve = curve;
    const g1 = ctx.createGain(); g1.gain.value = 0.35;
    const g2 = ctx.createGain(); g2.gain.value = 0.2;
    const g3 = ctx.createGain(); g3.gain.value = 0.5;
    eng.o1.connect(g1).connect(ws); eng.o2.connect(g2).connect(ws); eng.sub.connect(g3).connect(eng.f);
    ws.connect(eng.f); eng.f.connect(eng.g); eng.g.connect(this.sfx);
    // turbine / rotor noise layer
    eng.n = this.noise(); eng.nf = ctx.createBiquadFilter(); eng.nf.type = 'bandpass'; eng.nf.Q.value = 0.8;
    eng.ng = ctx.createGain(); eng.ng.gain.value = 0;
    eng.lfo = ctx.createGain(); eng.lfo.gain.value = 1;
    eng.n.connect(eng.nf).connect(eng.ng).connect(eng.lfo).connect(this.sfx);
    for (const o of [eng.o1, eng.o2, eng.sub]) o.start();
    // tyres
    this.tyre = { n: this.noise(), f: ctx.createBiquadFilter(), g: ctx.createGain() };
    this.tyre.f.type = 'bandpass'; this.tyre.f.frequency.value = 1400; this.tyre.f.Q.value = 6;
    this.tyre.g.gain.value = 0;
    this.tyre.n.connect(this.tyre.f).connect(this.tyre.g).connect(this.sfx);
    // siren (nearest police vehicle)
    this.siren = { o: ctx.createOscillator(), g: ctx.createGain(), pan: ctx.createStereoPanner(), lfo: ctx.createOscillator(), lg: ctx.createGain() };
    this.siren.o.type = 'square';
    this.siren.o.frequency.value = 900;
    this.siren.lfo.frequency.value = 0.5;
    this.siren.lg.gain.value = 320;
    this.siren.lfo.connect(this.siren.lg).connect(this.siren.o.frequency);
    const sf = ctx.createBiquadFilter(); sf.type = 'lowpass'; sf.frequency.value = 2200;
    this.siren.g.gain.value = 0;
    this.siren.o.connect(sf).connect(this.siren.g).connect(this.siren.pan).connect(this.sfx);
    this.siren.o.start(); this.siren.lfo.start();
    // ambience: city hum, waves, wind, rain
    const mk = (buf, type, freq, q = 0.7) => {
      const n = this.noise(buf), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
      n.connect(f).connect(g).connect(this.amb);
      return { n, f, g };
    };
    this.city = mk(this.brownBuf, 'lowpass', 420);
    this.traffic = mk(this.brownBuf, 'bandpass', 180, 0.6);
    this.waves = mk(this.brownBuf, 'lowpass', 700);
    this.wind = mk(this.noiseBuf, 'bandpass', 500, 0.5);
    this.rain = mk(this.noiseBuf, 'highpass', 2500);
    this.ambT = 2;
  }

  // ------------------------------------------------------------ helpers
  env(node, a, d, peak, t0 = this.ctx.currentTime) {
    node.gain.setValueAtTime(0.0001, t0);
    node.gain.exponentialRampToValueAtTime(peak, t0 + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }
  spatial(pos, maxD = 250) {
    // returns [gain, pan]
    if (!pos) return [1, 0];
    const cam = this.game.gfx.camera;
    const dx = pos.x - cam.position.x, dz = pos.z - cam.position.z, dy = (pos.y ?? 0) - cam.position.y;
    const d = Math.hypot(dx, dy, dz);
    const gain = clamp(1 / (1 + d * d / 900), 0, 1) * (d > maxD ? 0 : 1);
    cam.getWorldDirection(_v);
    const rx = -_v.z, rz = _v.x; // camera right
    const pan = clamp((dx * rx + dz * rz) / (d + 1e-3), -1, 1) * Math.min(1, d / 6);
    return [gain, pan];
  }
  osc(type, freq, dur, vol, opts = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + (opts.delay || 0);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
    this.env(g, opts.a || 0.005, dur, vol, t);
    let out = g;
    if (opts.pan !== undefined) { const p = ctx.createStereoPanner(); p.pan.value = opts.pan; g.connect(p); out = p; }
    o.connect(g); out.connect(opts.bus || this.sfx);
    o.start(t); o.stop(t + dur + 0.1);
  }
  burst(dur, vol, filter, freq, opts = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + (opts.delay || 0);
    const n = ctx.createBufferSource(); n.buffer = opts.brown ? this.brownBuf : this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = filter; f.frequency.setValueAtTime(freq, t); f.Q.value = opts.q || 0.8;
    if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
    const g = ctx.createGain();
    this.env(g, opts.a || 0.002, dur, vol, t);
    let out = g;
    if (opts.pan !== undefined) { const p = ctx.createStereoPanner(); p.pan.value = opts.pan; g.connect(p); out = p; }
    n.connect(f).connect(g); out.connect(opts.bus || this.sfx);
    n.start(t, Math.random()); n.stop(t + dur + 0.2);
  }

  // ------------------------------------------------------------ one-shots
  ui(kind) {
    if (!this.ready) return;
    const m = {
      hover: () => this.osc('sine', 1200, 0.04, 0.03, { bus: this.master }),
      tick: () => this.osc('square', 900, 0.03, 0.04, { bus: this.master }),
      confirm: () => { this.osc('triangle', 660, 0.08, 0.12, { bus: this.master }); this.osc('triangle', 990, 0.12, 0.1, { delay: 0.07, bus: this.master }); },
      empty: () => this.osc('square', 220, 0.04, 0.08),
      notify: () => { this.osc('sine', 880, 0.12, 0.1); this.osc('sine', 1320, 0.18, 0.08, { delay: 0.1 }); },
      go: () => this.osc('square', 1320, 0.4, 0.12),
      lose: () => { [523, 659, 784].forEach((f, i) => this.osc('triangle', f, 0.2, 0.1, { delay: i * 0.1 })); },
    }[kind];
    if (m) m();
  }
  missionStart() { [392, 523, 659].forEach((f, i) => this.osc('triangle', f, 0.25, 0.1, { delay: i * 0.12 })); }
  missionPass() {
    const notes = [523, 659, 784, 1046, 784, 1046];
    notes.forEach((f, i) => { this.osc('sawtooth', f, 0.35, 0.06, { delay: i * 0.12 }); this.osc('triangle', f / 2, 0.4, 0.08, { delay: i * 0.12 }); });
    this.burst(0.8, 0.08, 'highpass', 6000, { delay: 0.6 });
  }
  missionFail() { [392, 330, 262, 196].forEach((f, i) => this.osc('sawtooth', f, 0.4, 0.07, { delay: i * 0.18 })); }
  wantedUp() { this.osc('square', 700, 0.12, 0.08); this.osc('square', 1050, 0.2, 0.08, { delay: 0.12 }); }
  checkpoint() { this.osc('sine', 1046, 0.15, 0.12); this.osc('sine', 1568, 0.2, 0.1, { delay: 0.08 }); }
  cash() { this.osc('square', 1567, 0.06, 0.06); this.osc('square', 2093, 0.18, 0.06, { delay: 0.06 }); }
  pickup() { this.osc('sine', 600, 0.15, 0.1, { to: 1400 }); }
  reload() { this.burst(0.05, 0.12, 'bandpass', 2500, { q: 3 }); this.burst(0.05, 0.12, 'bandpass', 1800, { q: 3, delay: 0.35 }); }
  whoosh() { this.burst(0.18, 0.08, 'bandpass', 600, { to: 2400, q: 1.5 }); }
  punch() { this.burst(0.08, 0.35, 'lowpass', 400); this.osc('sine', 120, 0.1, 0.3, { to: 50 }); }
  splash() { this.burst(0.6, 0.25, 'lowpass', 1800, { to: 300 }); }
  footstep(speed) { if (!this.ready) return; this.burst(0.05, 0.03 + Math.min(0.05, speed * 0.006), 'bandpass', 900 + Math.random() * 400, { q: 2 }); }
  enterVehicle(v) { this.burst(0.08, 0.2, 'lowpass', 600); this.burst(0.08, 0.25, 'lowpass', 400, { delay: 0.25 }); if (!v.isAir) this.osc('sawtooth', 60, 0.6, 0.12, { to: 120, delay: 0.3 }); }
  exitVehicle() { this.burst(0.08, 0.25, 'lowpass', 400); }
  thunder() { this.burst(3.5, 0.6, 'lowpass', 300, { brown: true, a: 0.05, to: 80 }); }

  gunshot(kind, pos) {
    if (!this.ready) return;
    const [g, pan] = this.spatial(pos, 600);
    if (g < 0.003) return;
    const P = { pistol: [0.12, 1800, 0.5], smg: [0.08, 2200, 0.35], shotgun: [0.3, 900, 0.8], rifle: [0.14, 2600, 0.55], sniper: [0.45, 1200, 0.9] }[kind] || [0.12, 1800, 0.5];
    this.burst(P[0], P[2] * g, 'lowpass', P[1], { pan, to: 300 });
    this.osc('sine', 140, P[0] * 0.8, P[2] * 0.6 * g, { to: 40, pan });
    if (g < 0.3) this.burst(P[0] * 3, P[2] * 0.15, 'lowpass', 500, { pan, delay: 0.08 }); // distant echo
  }
  ricochet(pos) { const [g, pan] = this.spatial(pos); this.osc('triangle', rand(2500, 4000), 0.06, 0.05 * g, { pan, to: 1500 }); }
  explosion(pos) {
    if (!this.ready) return;
    const [g, pan] = this.spatial(pos, 1500);
    const v = Math.max(0.15, g);
    this.burst(1.8, 0.9 * v, 'lowpass', 900, { pan, to: 60, brown: false });
    this.burst(2.5, 0.6 * v, 'lowpass', 200, { brown: true, a: 0.01 });
    this.osc('sine', 80, 0.8, 0.7 * v, { to: 25 });
  }
  impact(strength, pos) {
    if (!this.ready) return;
    const [g, pan] = this.spatial(pos);
    const v = clamp(strength / 25, 0.15, 1) * g;
    this.burst(0.35, 0.7 * v, 'lowpass', 1200, { pan, to: 200 });
    this.burst(0.25, 0.25 * v, 'bandpass', 3500, { pan, q: 2, delay: 0.02 }); // glass/metal
  }
  thud(pos, sp) { const [g, pan] = this.spatial(pos); this.burst(0.2, clamp(sp / 20, 0.2, 0.8) * g, 'lowpass', 300, { pan }); }
  horn(v) {
    if (!this.ready) return;
    const [g, pan] = this.spatial(v.pos);
    const base = v.type.mass > 4000 ? 220 : v.isBike ? 600 : 390;
    this.osc('square', base, 0.45, 0.06 * g, { pan, a: 0.02 });
    this.osc('square', base * 1.26, 0.45, 0.05 * g, { pan, a: 0.02 });
  }
  alarm(v) {
    for (let i = 0; i < 8; i++) this.osc('square', i % 2 ? 1100 : 800, 0.22, 0.04, { delay: i * 0.25 });
    void v;
  }
  voice(ped, kind) {
    if (!this.ready) return;
    const [g, pan] = this.spatial({ x: ped.x, y: ped.y + 1.6, z: ped.z }, 80);
    if (g < 0.02) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const base = (ped.id % 3 === 0 ? 220 : 150) * (kind === 'scream' ? 2.2 : 1);
    o.frequency.setValueAtTime(base, t);
    o.frequency.linearRampToValueAtTime(base * (kind === 'scream' ? 1.4 : kind === 'angry' ? 0.8 : 1.2), t + 0.3);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = kind === 'scream' ? 1100 : 700; f1.Q.value = 6;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = kind === 'scream' ? 2600 : 1200; f2.Q.value = 8;
    const gg = ctx.createGain(); this.env(gg, 0.02, kind === 'scream' ? 0.6 : 0.3, 0.25 * g, t);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    o.connect(f1); o.connect(f2); f1.connect(gg); f2.connect(gg); gg.connect(p).connect(this.sfx);
    o.start(t); o.stop(t + 0.8);
  }

  nextStation() {
    this.radioIdx = (this.radioIdx + 1) % this.stations.length;
    this.game.hud.notify(`Radio: <b>${this.stations[this.radioIdx]}</b>`, 'info', 2);
    this.osc('sine', 1500, 0.05, 0.03);
  }

  // ------------------------------------------------------------ per-frame
  update(dt) {
    if (!this.ready) return;
    const g = this.game, ctx = this.ctx, t = ctx.currentTime;
    const pl = g.player, v = pl.vehicle;
    const set = (param, val, k = 0.08) => param.setTargetAtTime(val, t, k);
    // engine
    const e = this.eng;
    if (v && v.engineOn && !v.destroyed && !g.paused) {
      const type = v.type.engine;
      const rpm = v.rpm ?? 0.3;
      if (type === 'heli') {
        set(e.g.gain, 0.0);
        set(e.ng.gain, 0.35 * v.rotor);
        set(e.nf.frequency, 300 + v.rotor * 200);
        set(e.lfo.gain, 0.5 + 0.5 * Math.abs(Math.sin(t * 2 * Math.PI * (4 + v.rotor * 14))));
        set(e.sub.frequency, 40); set(e.o1.frequency, 30); set(e.o2.frequency, 30);
      } else if (type === 'jet') {
        set(e.g.gain, 0.05); set(e.ng.gain, 0.25 + v.throttleLevel * 0.35); set(e.nf.frequency, 1200 + v.throttleLevel * 2500); set(e.lfo.gain, 1);
        set(e.o1.frequency, 200 + v.throttleLevel * 400); set(e.o2.frequency, 100); set(e.sub.frequency, 50); set(e.f.frequency, 800);
      } else if (type === 'prop') {
        const f = 40 + v.throttleLevel * 70;
        set(e.g.gain, 0.16); set(e.ng.gain, 0.04); set(e.lfo.gain, 1);
        set(e.o1.frequency, f); set(e.o2.frequency, f * 2); set(e.sub.frequency, f / 2); set(e.f.frequency, 500 + v.throttleLevel * 800);
      } else {
        const P = { sport: [55, 190], super: [65, 240], sedan: [40, 120], suv: [35, 105], truck: [25, 75], bike: [70, 280] }[type] || [40, 140];
        const f = P[0] + (P[1] - P[0]) * rpm;
        const load = v.controls.throttle;
        set(e.o1.frequency, f, 0.03); set(e.o2.frequency, f * 0.5, 0.03); set(e.sub.frequency, f * 0.5, 0.03);
        set(e.f.frequency, 300 + rpm * 1800 + load * 600, 0.05);
        set(e.g.gain, 0.09 + load * 0.08);
        set(e.ng.gain, 0.01 + v.speed * 0.0015); set(e.nf.frequency, 600); set(e.lfo.gain, 1);
      }
      set(this.tyre.g.gain, v.onGround && !v.isAir && v.slip > 3.5 && v.speed > 3 ? clamp((v.slip - 3) * 0.04, 0, 0.18) : 0, 0.05);
      set(this.wind.g.gain, clamp(v.speed / 80, 0, 0.25) + (v.isAir ? 0.05 : 0));
    } else {
      set(e.g.gain, 0); set(e.ng.gain, 0); set(this.tyre.g.gain, 0);
      set(this.wind.g.gain, 0.02 + (pl.position.y > 60 ? 0.08 : 0));
    }
    // siren: loudest active police vehicle
    let best = null, bd = 1e9;
    for (const q of g.vehicles.list) {
      if (!q.siren || q.destroyed) continue;
      const d = q.pos.distanceTo(g.gfx.camera.position);
      if (d < bd) { bd = d; best = q; }
    }
    if (best && !g.paused) {
      const [gain, pan] = this.spatial(best.pos, 400);
      set(this.siren.g.gain, (best === v ? 0.05 : 0.09) * Math.max(gain, 0.05), 0.1);
      set(this.siren.pan.pan, pan, 0.1);
    } else set(this.siren.g.gain, 0, 0.2);
    // ambience
    const env = g.env, night = env.night, pp = pl.position;
    const inCity = g.city && pp.x > -780 && pp.z > -780;
    set(this.city.g.gain, g.paused ? 0 : (inCity ? 0.14 : 0.04) * (1 - night * 0.5), 0.5);
    let near = 0;
    for (const q of g.vehicles.list) if (q.mode === 'traffic' && q.pos.distanceTo(pp) < 60) near += q.vel.length();
    set(this.traffic.g.gain, g.paused ? 0 : clamp(near / 300, 0, 0.25), 0.4);
    const beachD = Math.max(0, pp.x - (-905));
    set(this.waves.g.gain, g.paused ? 0 : clamp(1 - beachD / 220, 0, 1) * (0.25 + 0.15 * Math.sin(t * 0.6)), 0.3);
    set(this.rain.g.gain, g.paused ? 0 : env.w.rain * 0.35 * (v && !v.isBike ? 0.5 : 1), 0.5);
    this.ambT -= dt;
    if (this.ambT <= 0 && !g.paused) {
      this.ambT = rand(2, 6);
      if (night < 0.5 && Math.random() < 0.5 && !inCity === false) this.birds();
      if (night > 0.6) this.crickets();
      if (inCity && Math.random() < 0.35) this.distantHorn();
      if (inCity && Math.random() < 0.12 && g.police.level === 0) this.distantSiren();
    }
    // radio
    if (v && this.radioIdx > 0 && !g.paused && !v.isAir) this.radio();
    if (g.input.pressed('Period') && v) this.nextStation();
  }

  birds() { const n = Math.floor(rand(2, 5)); for (let i = 0; i < n; i++) this.osc('sine', rand(2500, 4200), 0.07, 0.015, { delay: i * 0.12, to: rand(3000, 5000), bus: this.amb }); }
  crickets() { for (let i = 0; i < 6; i++) this.osc('sine', 4300, 0.03, 0.01, { delay: i * 0.06, bus: this.amb }); }
  distantHorn() { const f = rand(300, 450); this.osc('square', f, 0.3, 0.012, { bus: this.amb, pan: rand(-1, 1) }); }
  distantSiren() { for (let i = 0; i < 4; i++) this.osc('square', i % 2 ? 960 : 720, 0.45, 0.008, { delay: i * 0.45, bus: this.amb, pan: rand(-1, 1) }); }

  // generative radio
  radio() {
    const ctx = this.ctx;
    const lofi = this.radioIdx === 2;
    const bpm = lofi ? 78 : 104;
    const stepDur = 60 / bpm / 4;
    if (this.radioNext < ctx.currentTime) this.radioNext = ctx.currentTime + 0.05;
    const prog = lofi ? [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]] : [[45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59], [40, 47, 52, 55]];
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    while (this.radioNext < ctx.currentTime + 0.2) {
      const t = this.radioNext, s = this.step % 16, bar = Math.floor(this.step / 16) % 4;
      const chord = prog[bar];
      const play = (type, freq, dur, vol, opts = {}) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
        o.type = type; o.frequency.value = freq;
        f.type = 'lowpass'; f.frequency.value = opts.cut || 2000;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (opts.a || 0.01)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(f).connect(g).connect(this.music);
        if (opts.detune) o.detune.value = opts.detune;
        o.start(t); o.stop(t + dur + 0.05);
      };
      const drum = (filter, freq, dur, vol, pitch) => {
        if (pitch) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(pitch, t); o.frequency.exponentialRampToValueAtTime(40, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(this.music); o.start(t); o.stop(t + dur); return; }
        const n = ctx.createBufferSource(); n.buffer = this.noiseBuf; const f = ctx.createBiquadFilter(); f.type = filter; f.frequency.value = freq; const g = ctx.createGain();
        g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.connect(f).connect(g).connect(this.music); n.start(t, Math.random()); n.stop(t + dur);
      };
      if (s % 4 === 0) drum(null, 0, 0.3, 0.5, 120);
      if (s === 4 || s === 12) drum('bandpass', lofi ? 1500 : 2200, 0.18, 0.25);
      if (!lofi && s % 2 === 1) drum('highpass', 8000, 0.04, 0.06);
      if (lofi && s % 4 === 2) drum('highpass', 6000, 0.05, 0.05);
      if (s % (lofi ? 8 : 4) === 0) play(lofi ? 'triangle' : 'sawtooth', mtof(chord[0] - 12), stepDur * (lofi ? 7 : 3.5), 0.12, { cut: lofi ? 600 : 500 });
      if (s === 0) for (const n of chord) { play(lofi ? 'sine' : 'sawtooth', mtof(n), stepDur * 15, lofi ? 0.04 : 0.025, { a: 0.3, cut: lofi ? 1200 : 1600, detune: rand(-8, 8) }); }
      if (!lofi && s % 2 === 0) play('square', mtof(chord[(s / 2) % 4] + 12), stepDur * 1.5, 0.018, { cut: 3000 });
      if (lofi && (s === 6 || s === 14) && Math.random() < 0.7) play('sine', mtof(pick(chord) + 12), stepDur * 3, 0.05, { cut: 2500 });
      this.radioNext += stepDur;
      this.step++;
    }
  }
}

return { AudioEngine };
})();

// ---- multiplayer/NetClient.js
const { NetClient } = (() => {
// Multiplayer client: WebSocket session join, 15 Hz state upload,
// interpolated remote players (characters + vehicles with name tags),
// shared time/weather, replicated gunfire, PvP hits and chat.


const COLORS = ['#ff6b6b', '#4ecdc4', '#ffe66d', '#a29bfe', '#fd79a8', '#55efc4', '#fab1a0', '#74b9ff'];

function nameTag(name, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.font = 'bold 30px Segoe UI, Arial';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  const w = ctx.measureText(name).width + 24;
  ctx.fillRect(128 - w / 2, 10, w, 44);
  ctx.fillStyle = color;
  ctx.fillText(name, 128, 43);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, toneMapped: false }));
  s.scale.set(2.4, 0.6, 1);
  s.renderOrder = 10;
  return s;
}

class RemotePlayer {
  constructor(game, id, name, color) {
    this.game = game;
    this.id = id; this.name = name; this.color = color;
    const c = new THREE.Color(color);
    this.rig = new Humanoid({
      shirt: new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }),
      pants: new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.9 }),
      skin: new THREE.MeshStandardMaterial({ color: 0xc68642, roughness: 0.7 }),
      hair: new THREE.MeshStandardMaterial({ color: 0x111111 }),
      shoes: new THREE.MeshStandardMaterial({ color: 0x111111 }),
    });
    game.scene.add(this.rig.root);
    this.tag = nameTag(name, color);
    game.scene.add(this.tag);
    this.pos = new THREE.Vector3();
    this.heading = 0;
    this.buf = [];
    this.vehicle = null;
    this.vtype = null;
    this.ch = new Float32Array(NCH);
    this.phase = 0;
    this.layers = { aim: 0, dead: 0, ride: 0, crouch: 0, swim: 0 };
  }
  push(s, t) {
    this.buf.push({ t, s });
    if (this.buf.length > 20) this.buf.shift();
  }
  update(dt, now) {
    const g = this.game;
    const rt = now - 120; // interpolation delay (ms)
    let a = null, b = null;
    for (let i = 0; i < this.buf.length - 1; i++) if (this.buf[i].t <= rt && this.buf[i + 1].t >= rt) { a = this.buf[i]; b = this.buf[i + 1]; break; }
    if (!a) { a = b = this.buf[this.buf.length - 1]; }
    if (!a) return;
    const k = b === a ? 0 : clamp((rt - a.t) / (b.t - a.t), 0, 1);
    const sa = a.s, sb = b.s;
    const prev = this.pos.clone();
    this.pos.set(lerp(sa.p[0], sb.p[0], k), lerp(sa.p[1], sb.p[1], k), lerp(sa.p[2], sb.p[2], k));
    this.heading = sa.h + wrapAngle(sb.h - sa.h) * k;
    const speed = prev.distanceTo(this.pos) / Math.max(dt, 1e-3);
    // vehicles
    const vt = sb.v ? sb.v.t : null;
    if (vt !== this.vtype) {
      if (this.vehicle) { g.vehicles.remove(this.vehicle); this.vehicle = null; }
      this.vtype = vt;
      if (vt) {
        const v = new Vehicle(g, vt, sb.v.c);
        v.mode = 'remote';
        v.driver = 'remote';
        v.remote = this;
        g.vehicles.list.push(v);
        this.vehicle = v;
      }
    }
    if (this.vehicle) {
      const v = this.vehicle;
      v.vel.subVectors(this.pos, v.pos).divideScalar(Math.max(dt, 1e-3));
      v.pos.copy(this.pos);
      v.heading = this.heading;
      v.pitch = lerp(sa.v ? sa.v.pi : 0, sb.v.pi, k); v.roll = lerp(sa.v ? sa.v.ro : 0, sb.v.ro, k);
      v.siren = !!sb.v.si; v.rotor = sb.v.ro2 ?? v.rotor; v.engineOn = true;
      v.steerAngle = sb.v.st || 0;
      if (sb.v.d && !v.destroyed) { v.destroyed = true; v.explode(null); }
    }
    this.rig.root.visible = !this.vehicle || this.vehicle.isBike;
    if (this.vehicle && this.vehicle.isBike) {
      this.rig.root.position.copy(this.pos);
      this.rig.root.rotation.set(0, this.heading, 0);
    } else {
      this.rig.root.position.copy(this.pos);
      this.rig.root.rotation.set(0, this.heading, 0);
    }
    const L = this.layers;
    this.phase += dt * speed * 2.4;
    const s = speed < 1.8 ? speed / 1.8 : speed < 4.7 ? 1 + (speed - 1.8) / 2.9 : 2 + (speed - 4.7) / 2.7;
    poseLocomotion(this.ch, this.phase, this.vehicle ? 0 : s, 0);
    L.aim = lerp(L.aim, sb.a ? 1 : 0, 0.2);
    L.dead = lerp(L.dead, sb.dead ? 1 : 0, 0.1);
    L.ride = this.vehicle && this.vehicle.isBike ? 1 : 0;
    L.crouch = sb.c ? 1 : 0;
    L.swim = sb.sw ? 1 : 0; L.swimPhase = this.phase;
    applyLayers(this.ch, L);
    this.rig.apply(this.ch);
    this.tag.position.set(this.pos.x, this.pos.y + (this.vehicle ? this.vehicle.type.hgt + 1.6 : 2.3), this.pos.z);
  }
  dispose() {
    const g = this.game;
    g.scene.remove(this.rig.root);
    g.scene.remove(this.tag);
    if (this.vehicle) g.vehicles.remove(this.vehicle);
  }
}

class NetClient {
  constructor(game) {
    this.game = game;
    this.ws = null;
    this.connected = false;
    this.id = null;
    this.room = null;
    this.remotes = new Map();
    this.names = new Map();
    this.sendT = 0;
    this.error = null;
    this.color = COLORS[Math.floor(Math.random() * COLORS.length)];
  }

  defaultUrl() {
    if (location.protocol === 'http:' || location.protocol === 'https:') return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
    return 'ws://localhost:3000/ws';
  }

  async listRooms(url) {
    try {
      const http = url.replace(/^ws/, 'http').replace(/\/ws$/, '/api/sessions');
      const r = await fetch(http);
      return await r.json();
    } catch { return null; }
  }

  connect(url, name, room, onOk, onErr) {
    this.disconnect();
    this.error = null;
    let ws;
    try { ws = new WebSocket(url || this.defaultUrl()); } catch (e) { onErr && onErr('Invalid server address'); return; }
    this.ws = ws;
    const timeout = setTimeout(() => { if (!this.connected) { ws.close(); this.error = 'Server did not respond'; onErr && onErr(this.error); } }, 5000);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', name, room, color: this.color }));
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === 'welcome') {
        clearTimeout(timeout);
        this.connected = true;
        this.id = m.id; this.room = m.room;
        for (const p of m.players) if (p.id !== this.id) this.names.set(p.id, p);
        this.applyWorld(m.tod, m.weather);
        this.game.hud.notify(`Joined online session <b>${m.room}</b>`, 'money', 4);
        onOk && onOk();
      } else this.handle(m);
    };
    ws.onerror = () => { this.error = 'Could not connect. Is the server running (npm start)?'; onErr && onErr(this.error); };
    ws.onclose = () => {
      clearTimeout(timeout);
      if (this.connected) this.game.hud.notify('Disconnected from session.', 'warn', 4);
      this.connected = false;
      this.cleanup();
    };
  }

  disconnect() {
    if (this.ws) { try { this.ws.close(); } catch { /* ignore */ } }
    this.ws = null;
    this.connected = false;
    this.cleanup();
  }
  cleanup() {
    for (const r of this.remotes.values()) r.dispose();
    this.remotes.clear();
    this.game.env.locked = false;
  }

  applyWorld(tod, weather) {
    const env = this.game.env;
    env.locked = true;
    if (tod !== undefined && Math.abs(env.time - tod) > 0.05) env.time = tod;
    if (weather) env.setWeather(weather);
  }

  handle(m) {
    const now = performance.now();
    switch (m.t) {
      case 'join':
        this.names.set(m.p.id, m.p);
        this.game.hud.notify(`<b style="color:${m.p.color}">${m.p.name}</b> joined`, 'info', 3);
        break;
      case 'leave': {
        const r = this.remotes.get(m.id);
        if (r) { this.game.hud.notify(`<b>${r.name}</b> left`, 'info', 3); r.dispose(); this.remotes.delete(m.id); }
        this.names.delete(m.id);
        break;
      }
      case 'snap':
        this.applyWorld(m.tod, m.weather);
        for (const p of m.players) {
          if (p.id === this.id) continue;
          let r = this.remotes.get(p.id);
          if (!r) {
            const info = this.names.get(p.id) || { name: 'Player ' + p.id, color: '#ffffff' };
            r = new RemotePlayer(this.game, p.id, info.name, info.color);
            this.remotes.set(p.id, r);
          }
          r.push(p.s, now);
        }
        break;
      case 'chat': {
        const info = this.names.get(m.id);
        this.game.hud.chat(m.name, m.msg, m.id === this.id ? '#ffd23f' : info ? info.color : '#9fd0ff');
        break;
      }
      case 'shot':
        if (m.a && m.b) {
          this.game.fx.tracer(m.a[0], m.a[1], m.a[2], m.b[0], m.b[1], m.b[2]);
          this.game.audio.gunshot('pistol', new THREE.Vector3(m.a[0], m.a[1], m.a[2]));
        }
        break;
      case 'hit': {
        const info = this.names.get(m.from);
        this.game.player.damage(m.dmg, null, 'pvp');
        if (!this.game.player.alive && info) this.game.hud.notify(`Taken down by <b style="color:${info.color}">${info.name}</b>`, 'warn', 4);
        break;
      }
    }
  }

  send(obj) { if (this.ws && this.connected && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); }
  sendChat(msg) { this.send({ t: 'chat', msg }); }
  sendShot(a, b) { this.send({ t: 'shot', a: [a.x, a.y, a.z], b: [b.x, b.y, b.z] }); }
  sendHit(target, dmg) { this.send({ t: 'hit', target, dmg }); }

  update(dt) {
    if (!this.connected) return;
    const g = this.game, pl = g.player;
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = 1 / 15;
      const v = pl.vehicle;
      const p = v ? v.pos : pl.position;
      const s = { p: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], h: +(v ? v.heading : pl.heading).toFixed(3), a: pl.aiming ? 1 : 0, c: pl.crouching ? 1 : 0, sw: pl.swimming ? 1 : 0, dead: pl.alive ? 0 : 1 };
      if (v) s.v = { t: v.typeKey, c: v.color, pi: +v.pitch.toFixed(3), ro: +v.roll.toFixed(3), si: v.siren ? 1 : 0, ro2: +v.rotor.toFixed(2), st: +v.steerAngle.toFixed(2), d: v.destroyed ? 1 : 0 };
      this.send({ t: 'state', s });
    }
    const now = performance.now();
    for (const r of this.remotes.values()) r.update(dt, now);
  }
}

return { NetClient };
})();

// ---- main.js
const {  } = (() => {
// Port Solana — entry point and game loop.


class Game {
  constructor() {
    this.root = document.getElementById('app');
    this.settings = new Settings();
    this.events = new Emitter();
    this.gfx = new Graphics(this.root, this.settings);
    this.scene = this.gfx.scene;
    setMaxAnisotropy(this.gfx.maxAniso);
    this.input = new Input(this.gfx.renderer.domElement);
    this.audio = new AudioEngine(this);
    this.menus = new Menus(this, this.root);
    this.state = 'loading';
    this.time = 0;
    this.frame = 0;
    this.paused = true;
    this.timeScale = 1;
    this.timeScaleTarget = 1;
    this.clock = new THREE.Clock();
    this.deathT = 0;
  }

  async init() {
    const step = async (p, msg) => { this.menus.setLoading(p, msg); await new Promise((r) => setTimeout(r, 20)); };
    await step(0.03, 'Painting facades and streets');
    this.lib = new MaterialLibrary();
    this.physics = new WorldPhysics();
    this.roads = new RoadGraph();
    await step(0.08, 'Raising the hills and filling the ocean');
    this.terrain = buildTerrain();
    this.scene.add(this.terrain);
    this.ocean = buildOcean();
    this.scene.add(this.ocean);
    this.env = new Environment(this);
    await step(0.14, 'Building Port Solana');
    this.city = new City(this);
    await this.city.build((p) => this.menus.setLoading(0.14 + p * 0.62, 'Building Port Solana'));
    this.scene.add(buildLandmarks(this.city));
    await step(0.8, 'Waking up the city');
    this.fx = new Particles(this.scene);
    this.player = new Player(this);
    this.cameraCtl = new CameraController(this);
    this.vehicles = new VehicleManager(this);
    this.peds = new Pedestrians(this);
    this.traffic = new Traffic(this);
    this.police = new Police(this);
    this.combat = new Combat(this);
    this.hud = new HUD(this, this.root);
    this.missions = new MissionSystem(this);
    this.net = new NetClient(this);
    const sh = this.city.spots.safehouse;
    this.player.teleport(sh.x, sh.z, null, Math.PI);
    this.player.rig.root.visible = false;
    this.env.time = 18.1;
    this.env.update(0);
    await step(0.9, 'Compiling shaders');
    try { this.gfx.renderer.compile(this.scene, this.gfx.camera); } catch (e) { console.warn(e); }
    await step(1, 'Ready');
    this.menus.hideLoading();
    this.menus.showTitle(MissionSystem.hasSave());
    this.state = 'title';
    this.input.onUnlock = () => this.onUnlock();
    addEventListener('keydown', (e) => this.onKey(e));
    this.gfx.renderer.domElement.addEventListener('click', () => {
      if (this.state === 'playing' && !this.paused && !this.input.locked && !this.menus.shopOpen) this.input.requestLock();
    });
    this.events.on('playerDied', () => this.onDeath('dead'));
    this.events.on('playerBusted', () => this.onDeath('busted'));
    this.gfx.renderer.setAnimationLoop(() => this.loop());
    window.game = this; // handy for debugging in the console
  }

  // ------------------------------------------------------------- flow
  startGame(mode) {
    if (this.state === 'playing') return;
    this.mode = mode;
    if (mode === 'new') MissionSystem.wipe();
    this.audio.unlock();
    this.menus.hideTitle();
    this.hud.show(true);
    this.missions.init();
    const pl = this.player;
    pl.rig.root.visible = true;
    const s = mode === 'new' ? this.city.spots.dez : this.city.spots.safehouse;
    pl.teleport(s.x - 4, s.z + 6, null, Math.PI);
    this.cameraCtl.yaw = Math.PI;
    const carSpot = mode === 'new' ? { x: s.x - 10, z: s.z + 12, heading: 0 } : this.city.spots.safehouseCar;
    const starter = this.vehicles.spawn(mode === 'new' ? 'sedan' : 'sports', carSpot.x, carSpot.z, carSpot.heading || 0, { color: mode === 'new' ? 0x4b6584 : 0x1e5aa8 });
    starter.keep = true;
    if (mode === 'new') this.env.time = 17.2;
    this.state = 'playing';
    this.paused = false;
    this.input.requestLock();
    this.hud.notify('Welcome to <b>Port Solana</b>. Yellow markers on the map are story missions, blue ones are side jobs.', 'mission', 8);
    this.hud.help('<kbd>WASD</kbd> move · <kbd>Shift</kbd> sprint · <kbd>F</kbd> enter vehicles · <kbd>RMB</kbd>/<kbd>LMB</kbd> aim and fire · <kbd>Tab</kbd> weapon wheel · <kbd>Esc</kbd> map & menu', 12);
    if (mode === 'new') {
      this.hud.subtitle('', 'Port Solana. Six years later.', 4);
      setTimeout(() => this.hud.subtitle('Marco', 'Same palm trees. Same sirens. Dez\'s garage should be right here.', 5), 4200);
    }
    this.events.emit('gameStarted', mode);
  }

  onUnlock() {
    if (this.state !== 'playing') return;
    if (this.menus.shopOpen || this.hud.chatOpen) return;
    this.pause();
  }
  pause(tab) {
    if (this.paused && this.menus.pauseOpen) return;
    this.paused = true;
    this.input.exitLock();
    this.menus.openPause(tab);
    this.audio.ui('tick');
  }
  resume() {
    this.menus.closePause();
    this.paused = false;
    this.input.requestLock();
  }

  onKey(e) {
    if (this.state !== 'playing') return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    if (e.code === 'F5' || e.code === 'F3') e.preventDefault();
    if (e.code === 'Escape') {
      if (this.menus.shopOpen) this.menus.closeShop();
      else if (this.menus.pauseOpen) this.resume();
      return;
    }
    if (this.paused) { if (e.code === 'KeyM' && this.menus.pauseOpen) this.resume(); return; }
    if (e.code === 'KeyM' || e.code === 'KeyP') this.pause('map');
    if (e.code === 'F3') this.settings.set('showFps', !this.settings.get('showFps'));
    if (e.code === 'F5') { this.missions.save(); this.hud.notify('Game saved.', 'money', 2); }
    if (e.code === 'KeyT' && this.net.connected) { e.preventDefault(); this.hud.openChat(); }
    if (e.code === 'KeyV') this.cameraCtl.cycleMode();
    if (e.code === 'KeyE') this.interact();
  }

  interact() {
    const pl = this.player, hud = this.hud;
    switch (hud.interact) {
      case 'shop': this.menus.openShop(); break;
      case 'save':
        this.missions.save();
        pl.health = pl.maxHealth;
        this.env.time = (this.env.time + 6) % 24;
        hud.banner('GAME SAVED', `You rested for six hours. It is ${this.env.hourString()}.`, 'pass', 3);
        this.audio.ui('confirm');
        break;
      case 'heal':
        if (pl.money >= 200) { pl.money -= 200; hud.moneyDelta(-200); pl.health = pl.maxHealth; this.audio.pickup(); }
        break;
      case 'respray': {
        const v = pl.vehicle;
        const cost = this.police.level > 0 ? 1000 : 300;
        if (!v || pl.money < cost) { hud.notify('Not enough cash.', 'warn', 2); break; }
        if (this.police.level > 0 && this.police.seen) { hud.notify('Not while the cops can see you!', 'warn', 2); break; }
        pl.money -= cost; hud.moneyDelta(-cost);
        v.health = 1000; v.burn = 0;
        const col = pick(v.type.colors.concat([0x2c3e50, 0x8e44ad, 0x16a085, 0xd35400, 0xbdc3c7]));
        if (v.model.bodyMesh) v.model.bodyMesh.material = paint(col);
        v.color = col;
        if (this.police.level > 0) { this.police.setLevel(0); hud.notify('New paint. The cops lost your description.', 'money', 3); }
        else hud.notify('Vehicle repaired and resprayed.', 'money', 3);
        this.audio.cash();
        break;
      }
    }
  }

  onDeath(kind) {
    this.deathT = 5;
    this.deathKind = kind;
    this.timeScaleTarget = 0.35;
    if (kind === 'dead') this.hud.banner('FLATLINED', 'Medical bills: up to $1,000', 'dead', 5);
    else this.hud.banner('ARRESTED', 'Fines: up to $1,500. Weapons confiscated.', 'busted', 5);
    this.audio.missionFail();
  }
  respawn() {
    const pl = this.player;
    this.timeScaleTarget = 1;
    this.police.clearAll();
    if (this.deathKind === 'dead') {
      const fee = Math.min(pl.money, 1000);
      pl.money -= fee;
      const s = this.city.spots.hospital;
      pl.respawn(s.x, s.z, 0);
    } else {
      const fee = Math.min(pl.money, 1500);
      pl.money -= fee;
      for (const [id, w] of Object.entries(pl.weapons)) if (id !== 'fists' && id !== 'pistol') { w.ammo = 0; w.clip = 0; w.owned = false; }
      pl.current = 'pistol';
      const s = this.city.spots.police;
      pl.respawn(s.x, s.z, 0);
    }
    pl.armor = 0;
    this.cameraCtl.yaw = 0;
  }

  // ------------------------------------------------------------- loop
  loop() {
    const rdt = Math.min(0.05, this.clock.getDelta());
    this.timeScale = damp(this.timeScale, this.timeScaleTarget, 8, rdt);
    const dt = rdt * this.timeScale;
    const cam = this.gfx.camera;
    if (this.state === 'title') {
      const t = performance.now() * 0.00004;
      cam.position.set(192 + Math.cos(t) * 520, 170, 96 + Math.sin(t) * 520);
      cam.lookAt(192, 50, 96);
      this.env.update(rdt * 0.02);
      this.fx.update(rdt);
      for (const a of this.city.animated) a.update(rdt, performance.now() / 1000);
    } else if (this.state === 'playing' && !this.paused) {
      this.time += dt;
      this.frame++;
      this.hud.updateWheel(rdt);
      this.player.update(dt);
      this.traffic.update(dt);
      this.police.update(dt);
      this.vehicles.update(dt);
      this.peds.update(dt);
      this.combat.update(dt);
      this.missions.update(dt);
      this.net.update(dt);
      this.env.update(dt);
      this.fx.update(dt);
      const pp = this.player.position;
      this.city.updateSignals(this.time, pp.x, pp.z);
      for (const a of this.city.animated) a.update(dt, this.time);
      this.cameraCtl.update(rdt);
      this.audio.update(rdt);
      this.hud.update(dt, rdt);
      if (this.deathT > 0) {
        this.deathT -= rdt;
        if (this.deathT <= 0) this.respawn();
      }
      // keep the player inside the world
      const lim = 1460;
      if (!this.player.vehicle) { pp.x = clamp(pp.x, -lim, lim); pp.z = clamp(pp.z, -lim, lim); }
    } else if (this.paused) {
      this.audio.update(rdt);
    }
    this.fx.setScale(innerHeight);
    this.city.updateVisibility(cam.position, this.settings.get('viewDistance'));
    this.gfx.render();
    this.input.endFrame();
  }
}

const game = new Game();
game.init().catch((e) => {
  console.error(e);
  const m = document.querySelector('#loading .msg');
  if (m) m.textContent = 'Failed to start: ' + e.message + ' (WebGL 2 is required)';
});


return {  };
})();
