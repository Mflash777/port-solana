// Procedural canvas textures: facades (with night-lit window emissive maps),
// roads with lane markings, sidewalks, foliage, signs and billboards.

import * as THREE from 'three';
import { RNG } from '../engine/MathUtils.js';

let ANISO = 8;
export function setMaxAnisotropy(a) { ANISO = Math.min(8, a || 1); }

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
export const FACADE_STYLES = {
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

export function facadeTextures(styleName, seed = 1) {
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
export function asphaltTexture() {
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

export function roadTexture(width) {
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

export function sidewalkTexture() {
  const c = canvas(256, 256), ctx = c.getContext('2d');
  noise(ctx, 256, 256, '#b9b4aa', 16, new RNG(5), 2);
  ctx.fillStyle = 'rgba(60,55,50,0.35)';
  for (let i = 0; i <= 256; i += 64) { ctx.fillRect(i - 1, 0, 2, 256); ctx.fillRect(0, i - 1, 256, 2); }
  return tex(c);
}
export function grassTexture() {
  const c = canvas(256, 256), ctx = c.getContext('2d');
  noise(ctx, 256, 256, '#5d7d3a', 30, new RNG(7), 2);
  const rng = new RNG(8);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(120,150,70,0.5)' : 'rgba(40,70,25,0.45)';
    ctx.fillRect(rng.range(0, 256), rng.range(0, 256), 1, rng.range(2, 5));
  }
  return tex(c);
}
export function sandTexture() {
  const c = canvas(256, 256), ctx = c.getContext('2d');
  noise(ctx, 256, 256, '#d9c49a', 22, new RNG(11), 1);
  return tex(c);
}
export function roofTexture() {
  const c = canvas(128, 128), ctx = c.getContext('2d');
  noise(ctx, 128, 128, '#6f6d69', 34, new RNG(13), 1);
  return tex(c);
}
export function roofTileTexture() {
  const c = canvas(128, 128), ctx = c.getContext('2d');
  ctx.fillStyle = '#a2523a'; ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 16) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, y + 13, 128, 3);
    for (let x = (y / 16) % 2 ? 8 : 0; x < 128; x += 16) { ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(x, y, 2, 16); }
  }
  return tex(c);
}
export function parkingTexture() {
  const c = canvas(256, 256), ctx = c.getContext('2d');
  noise(ctx, 256, 256, '#4a4b4e', 22, new RNG(15), 1);
  ctx.fillStyle = '#e8e8e0';
  // 3m stalls, tile = 12m x 12m, two rows of 5.5m stalls with aisle
  const p = 256 / 12;
  for (let x = 0; x < 12; x += 3) { ctx.fillRect(x * p, 0, 0.15 * p, 5 * p); ctx.fillRect(x * p, 7 * p, 0.15 * p, 5 * p); }
  return tex(c);
}
export function detailNoiseTexture() {
  const c = canvas(256, 256), ctx = c.getContext('2d');
  noise(ctx, 256, 256, '#e4e4e4', 46, new RNG(17), 2);
  return tex(c, { srgb: false });
}
export function corrugatedTexture() {
  const c = canvas(128, 128), ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 8) { ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x, 0, 3, 128); }
  return tex(c);
}

// ---------------------------------------------------------------- sky / fx
export function cloudTexture() {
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
export function glowTexture() {
  const c = canvas(128, 128), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  return tex(c, { repeat: false });
}
export function frondTexture() {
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
export function barkTexture() {
  const c = canvas(64, 128), ctx = c.getContext('2d');
  noise(ctx, 64, 128, '#7a6248', 26, new RNG(31), 2);
  for (let y = 0; y < 128; y += 8) { ctx.fillStyle = 'rgba(40,28,18,0.45)'; ctx.fillRect(0, y, 64, 2); }
  return tex(c);
}
export function signTexture(text, o = {}) {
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

export const AD_COPY = [
  { text: 'NEON FM\n98.4', gradient: ['#ff2a6d', '#7b2ff7'], sub: 'Synthwave all night' },
  { text: "KAI'S TACOS", gradient: ['#ff9f1c', '#e63946'], sub: 'Al pastor. Open late.' },
  { text: 'BRIGHTBURN', gradient: ['#0f2027', '#2c5364'], sub: 'Energy that never sleeps' },
  { text: 'SOLANA AIR', gradient: ['#00b4db', '#0083b0'], sub: 'Fly the coast' },
  { text: 'VESPER GT', gradient: ['#141e30', '#c0392b'], sub: 'Pure speed. Pure Solana.' },
  { text: 'CORAL BAY\nRESORT', gradient: ['#f7971e', '#ffd200'], sub: '' },
  { text: 'PIXELPOP', gradient: ['#11998e', '#38ef7d'], sub: 'The soda of tomorrow' },
];
