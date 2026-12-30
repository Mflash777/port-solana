// Graphics upgrades, each one a named technique with its own on/off setting:
//   flakes    clearcoat flake shader   metal flakes under the car lacquer
//   interiors interior mapping         a room behind every facade window, no extra geometry
//   leafGlow  leaf translucency        palms and trees light up when the sun is behind them
//   heatHaze  heat haze distortion     hot air above fires, blasts and jet engines (grade pass)
//   godRays   god rays                 sun shafts between buildings (grade pass)
// The material patches are switched by shared uniforms, so toggling never recompiles a shader.

import * as THREE from 'three';

export const FX_KEYS = ['flakes', 'interiors', 'leafGlow', 'heatHaze', 'godRays'];

const fxu = { uFlake: { value: 1 }, uRooms: { value: 1 }, uLeaf: { value: 1 }, uDay: { value: 1 } };

export function applyFxSettings(s) {
  fxu.uFlake.value = s.get('flakes') ? 1 : 0;
  fxu.uRooms.value = s.get('interiors') ? 1 : 0;
  fxu.uLeaf.value = s.get('leafGlow') ? 1 : 0;
}

const HASH = /* glsl */`
vec3 fxHash(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }`;

// ---------------------------------------------------------------- car paint
// Flakes tilt only the base-coat normal; three keeps its own clearcoat normal, so the lacquer stays smooth.
// Cell size doubles with distance to stay a pixel or two wide, which keeps the sparkle without crawling noise.
export function patchFlakes(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uFlake = fxu.uFlake;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFlk;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlk = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFlk; uniform float uFlake;' + HASH)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
      { vec3 fp = vFlk * 320.0; float fw = max(length(fwidth(fp)) * 0.55, 1e-4);
        if (uFlake > 0.5) {
          float lod = max(0.0, ceil(log2(fw)));
          vec3 r = fxHash(floor(fp * exp2(-lod)) + 71.0) - 0.5;
          float k = (0.3 - 0.035 * lod) * (1.0 - smoothstep(4.0, 6.0, lod));
          normal = normalize(normal + r * k);
        } }`);
  };
  return mat;
}

// ---------------------------------------------------------------- windows
// Window rectangle inside one texture cell, as drawn by facadeTextures(): x0, x1, top, bottom (from the top).
const ROOM_LAYOUT = {
  curtain: { cellsX: 1, rect: [0.04, 0.96, 0.03, 0.84], mull: 0, depth: 6, glass: 1 },
  ribbon: { cellsX: 2, rect: [0.05, 0.95, 0.285, 0.775], mull: 0, depth: 5, glass: 0 },
  punched: { cellsX: 1, rect: [0.27, 0.73, 0.24, 0.74], mull: 0.02, depth: 4, glass: 0 },
  house: { cellsX: 1, rect: [0.27, 0.73, 0.24, 0.72], mull: 0.02, depth: 4, glass: 0 },
  store: { cellsX: 1, rect: [0.08, 0.92, 0.2, 0.92], mull: 0.016, depth: 7, glass: 0 },
};

export function patchRooms(mat, st) {
  const l = ROOM_LAYOUT[st.kind];
  if (!l) return mat;
  const cx = st.cols * l.cellsX;
  const own = {
    uCells: { value: new THREE.Vector2(cx, st.rows) },
    uRect: { value: new THREE.Vector4(...l.rect) },
    uRoom: { value: new THREE.Vector4(st.tileW / cx, st.tileH / st.rows, l.depth, l.mull) },
    uGlass: { value: l.glass },
    uShop: { value: st.kind === 'store' ? 1 : 0 },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, own, { uRooms: fxu.uRooms, uDay: fxu.uDay });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec2 uCells; uniform vec4 uRect, uRoom; uniform float uGlass, uShop, uRooms, uDay;` + HASH)
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
      {
        vec2 rc = vMapUv * uCells, rw = fwidth(rc), rf = fract(rc);
        vec3 P = -vViewPosition, q0 = dFdx(P), q1 = dFdy(P); vec2 s0 = dFdx(vMapUv), s1 = dFdy(vMapUv);
        float px = max(rw.x, rw.y), far = 1.0 - smoothstep(0.07, 0.24, px), yt = 1.0 - rf.y;
        vec2 e = rw * 0.6;
        float win = smoothstep(uRect.x - e.x, uRect.x + e.x, rf.x) * smoothstep(-uRect.y - e.x, -uRect.y + e.x, -rf.x)
                  * smoothstep(uRect.z - e.y, uRect.z + e.y, yt) * smoothstep(-uRect.w - e.y, -uRect.w + e.y, -yt);
        if (uRoom.w > 0.0) win *= smoothstep(uRoom.w - e.x, uRoom.w + e.x, abs(rf.x - 0.5));
        win *= far;
        if (uRooms > 0.5 && win > 0.004) {
          vec3 a = cross(q1, normal), b = cross(normal, q0);
          vec3 T = normalize(a * s0.x + b * s1.x), B = normalize(a * s0.y + b * s1.y), I = normalize(P);
          vec3 d = vec3(dot(I, T), dot(I, B), max(dot(I, -normal), 0.02));
          d.xy += (1.0 - step(1e-4, abs(d.xy))) * 1e-4;
          vec3 S = uRoom.xyz, o = vec3(rf * S.xy, 0.0);           // ray start on the glass, in metres
          vec3 t3 = vec3((step(0.0, d.xy) * S.xy - o.xy) / d.xy, S.z / d.z);
          float t = min(t3.x, min(t3.y, t3.z));
          vec3 h = o + d * t, id = vec3(floor(rc), 7.0), r = fxHash(id), r2 = fxHash(id + 19.0);
          vec3 wall = mix(vec3(0.72, 0.66, 0.56), mix(vec3(0.42, 0.52, 0.56), vec3(0.66, 0.46, 0.36), r.y), step(0.45, r.x) * 0.7);
          vec3 c; float lamp = 0.0;
          if (t == t3.y) {
            if (d.y < 0.0) c = mix(vec3(0.3, 0.2, 0.13), vec3(0.32, 0.32, 0.34), step(0.5, r.z)) * (0.85 + 0.15 * step(0.12, fract(h.x * 1.7)));
            else { c = vec3(0.78); vec2 q = abs(h.xz - vec2(S.x * 0.5, S.z * 0.45)); lamp = step(q.x, S.x * 0.22) * step(q.y, 0.35); }
          } else if (t == t3.z) {
            c = wall * 0.9; vec2 q = abs(h.xy - S.xy * vec2(0.3 + 0.4 * r2.x, 0.6)) / vec2(0.55, 0.4);   // a picture, or shop shelves
            if (max(q.x, q.y) < 1.0) c = mix(vec3(0.12), r2 * 0.8, step(max(q.x, q.y), 0.86));
            if (uShop > 0.5) c = mix(vec3(0.2, 0.16, 0.12), fxHash(floor(h * vec3(3.0, 1.6, 0.0)) + id) * 0.9, step(0.16, fract(h.y * 1.6)));
          } else c = wall * (0.72 + 0.1 * step(d.x, 0.0));
          float zf = S.z * (0.3 + 0.35 * r2.y), tf = zf / d.z;     // one row of furniture standing in the room
          if (tf < t) { vec2 q = o.xy + d.xy * tf; float w = fxHash(vec3(floor(q.x * 0.9 + r.z), id.xy)).x;
            if (q.y < S.y * (0.16 + 0.2 * w) && w > 0.3) { c = mix(vec3(0.16, 0.12, 0.1), r2.zxy * 0.5, 0.5); h = vec3(q, zf); lamp = 0.0; } }
          c *= mix(1.0, 0.42, h.z / S.z) * (0.75 + 0.25 * smoothstep(0.0, 0.5, h.y));
          float shut = step(yt, mix(uRect.z, uRect.w, r2.z * 0.8)) * step(0.62, r.z) * (1.0 - uShop);   // blinds, some way down
          c = mix(c, vec3(0.74, 0.7, 0.62) * (0.72 + 0.28 * step(0.3, fract(yt * S.y * 9.0))), shut); lamp *= 1.0 - shut;
          vec3 lit = totalEmissiveRadiance;                          // already the window's own light at night
          float fr = 0.05 + 0.95 * pow(1.0 - d.z, 5.0);
          vec3 tint = mix(vec3(1.0), diffuseColor.rgb * 1.5 + 0.1, uGlass);             // coloured glass colours the room
          vec3 room = (c * (uDay * mix(0.15, 0.13, uGlass) + lit * 1.7) + lamp * (lit * 2.2 + uDay * 0.3)) * tint;
          totalEmissiveRadiance = mix(lit, room * (1.0 - fr) * mix(1.0, 0.8, uGlass) + lit * 0.12, win);
          diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.05), vec3(0.82), uGlass), win);
          roughnessFactor = mix(roughnessFactor, 0.06, win);
        }
      }`);
  };
  return mat;
}

// ---------------------------------------------------------------- leaves
// Light entering the far side of a leaf leaves it yellower and spreads towards the eye when looking at the sun.
export function patchLeaf(mat, amount) {
  const own = { uLeafK: { value: amount } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, own, { uLeaf: fxu.uLeaf });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLeaf, uLeafK;')
      .replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      if (uLeaf > 0.5) {
        vec3 L = directionalLights[0].direction;
        vec3 sunC = mix(directionalLights[0].color * 0.3, directLight.color, 0.7);    // keep some light inside the crown's own shadow
        float back = max(dot(-normal, L), 0.0) * 0.55 + pow(max(dot(-geometryViewDir, L), 0.0), 5.0) * 1.5;
        reflectedLight.directDiffuse += sunC * diffuseColor.rgb * vec3(1.25, 1.2, 0.35) * back * uLeafK * RECIPROCAL_PI;
      }
      #endif`);
  };
  return mat;
}

// ---------------------------------------------------------------- screen: haze + rays, done inside the grade pass
export const SCREEN_FX_UNIFORMS = {
  uHz: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },   // plume base uv, tip uv
  uHd: { value: Array.from({ length: 8 }, () => new THREE.Vector2()) },   // strength, radius in screen heights
  uHN: { value: 0 }, uAsp: { value: 1.78 }, uFxT: { value: 0 },
  uSunP: { value: new THREE.Vector3() }, uSunC: { value: new THREE.Color() },
};
export const SCREEN_FX_GLSL = /* glsl */`
  uniform vec4 uHz[8]; uniform vec2 uHd[8]; uniform float uHN, uAsp, uFxT; uniform vec3 uSunP, uSunC;
  float fxh(vec2 p){ vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float fxn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fxh(i), fxh(i + vec2(1, 0)), f.x), mix(fxh(i + vec2(0, 1)), fxh(i + vec2(1, 1)), f.x), f.y); }
  vec2 fxHaze(vec2 uv){
    vec2 o = vec2(0.0), as = vec2(uAsp, 1.0);
    for (int i = 0; i < 8; i++) { if (float(i) >= uHN) break;
      vec2 a = uHz[i].xy, b = (uHz[i].zw - a) * as, w = (uv - a) * as;
      float t = clamp(dot(w, b) / max(dot(b, b), 1e-6), 0.0, 1.0), d = length(w - b * t) / (uHd[i].y * (0.7 + 0.8 * t));
      if (d < 1.7) { vec2 c = w / uHd[i].y * vec2(4.4, 3.2) - vec2(0.0, uFxT * 3.2);
        o += uHd[i].x * uHd[i].y * exp(-d * d * 1.8) * (1.0 - 0.6 * t) * (vec2(fxn(c), fxn(c + 17.0)) - 0.5); } }
    return clamp(uv + o / as, 0.001, 0.999);
  }
  vec3 fxRays(sampler2D tex, vec2 uv){
    if (uSunP.z < 0.01) return vec3(0.0);
    vec2 s = (uSunP.xy - uv) / 24.0, q = uv + s * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))); float a = 0.0;
    for (int i = 0; i < 24; i++) { vec2 k = (q - uSunP.xy) * vec2(uAsp, 1.0);
      a += smoothstep(1.0, 2.4, dot(texture2D(tex, q).rgb, vec3(0.3, 0.5, 0.2))) * exp(-dot(k, k) * 30.0); q += s; }
    a /= 24.0;
    return uSunC * a * a * 2.6 * uSunP.z;            // squared: blocked paths fall away, open ones read as shafts
  }`;

const _v = new THREE.Vector3(), _f = new THREE.Vector3();
const heat = [];
const blasts = [];

export function addBlastHeat(x, y, z) { blasts.push({ x, y, z, t: 3.5 }); if (blasts.length > 6) blasts.shift(); }

// Once a frame: collect hot things near the camera, find the sun on screen, fill the uniforms.
export function updateScreenFx(game, u, dt) {
  const s = game.settings, cam = game.gfx.camera, env = game.env, cp = cam.position;
  const el = env.sunDir.y, dark = env.w.dark;
  fxu.uDay.value = (1 - env.night) * (1 - dark * 0.5);
  u.uFxT.value = (u.uFxT.value + dt) % 600;
  u.uAsp.value = cam.aspect;
  cam.getWorldDirection(_f);
  const tan = Math.tan(cam.fov * Math.PI / 360);

  for (let i = blasts.length - 1; i >= 0; i--) { blasts[i].t -= dt; if (blasts[i].t <= 0) blasts.splice(i, 1); }
  heat.length = 0;
  if (s.get('heatHaze')) {
    for (const b of blasts) heat.push([b.x, b.y + 1, b.z, b.x, b.y + 9, b.z, 3.2, 0.3 * Math.min(1, b.t / 2)]);
    for (const v of game.vehicles.list) {
      const p = v.pos, t = v.type, sh = Math.sin(v.heading), ch = Math.cos(v.heading);
      if (Math.abs(p.x - cp.x) + Math.abs(p.z - cp.z) > 160) continue;
      if (v.burnOut > 0 || (!v.destroyed && v.health < 160)) {
        const f = v.isAir ? 0 : t.len * 0.32;
        heat.push([p.x + sh * f, p.y + t.hgt + 1.0, p.z + ch * f, p.x + sh * f, p.y + t.hgt + 5, p.z + ch * f, 1.1, 0.26]);
      } else if (t.model === 'jet' && v.driver && !v.destroyed) {
        const k = 0.35 + 0.65 * (v.throttleLevel || 0), cy = Math.cos(v.airPitch || 0), sy = Math.sin(v.airPitch || 0);
        const at = (d) => [p.x - sh * cy * d, p.y + 1.6 - sy * d, p.z - ch * cy * d];
        heat.push([...at(t.len * 0.46), ...at(t.len * (0.75 + 0.8 * k)), 1.3, 0.35 * k]);
      }
    }
    heat.sort((a, b) => Math.hypot(a[0] - cp.x, a[2] - cp.z) - Math.hypot(b[0] - cp.x, b[2] - cp.z));
  }
  let n = 0;
  for (const h of heat) {
    if (n >= 8) break;
    const depth = (h[0] - cp.x) * _f.x + (h[1] - cp.y) * _f.y + (h[2] - cp.z) * _f.z;
    const depth2 = (h[3] - cp.x) * _f.x + (h[4] - cp.y) * _f.y + (h[5] - cp.z) * _f.z;
    if (depth < 1 || depth2 < 0.5) continue;
    const r = h[6] / (depth * tan * 2);
    if (r < 0.004) continue;
    _v.set(h[0], h[1], h[2]).project(cam);
    const ax = _v.x * 0.5 + 0.5, ay = _v.y * 0.5 + 0.5;
    _v.set(h[3], h[4], h[5]).project(cam);
    u.uHz.value[n].set(ax, ay, _v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5);
    u.uHd.value[n].set(h[7], Math.min(r, 0.25));
    n++;
  }
  u.uHN.value = n;

  const f = _f.dot(env.sunDir);
  let k = 0;
  if (s.get('godRays') && f > 0.2 && el > -0.04) {
    k = THREE.MathUtils.smoothstep(f, 0.2, 0.6) * THREE.MathUtils.smoothstep(el, -0.04, 0.05) * (1 - 0.55 * THREE.MathUtils.smoothstep(el, 0.25, 0.8)) * (1 - dark) * (1 - env.w.cloud * 0.35);
    _v.copy(env.sunDir).multiplyScalar(1000).add(cp).project(cam);
    u.uSunP.value.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5, k * 0.55);
    u.uSunC.value.copy(env.sun.color);
  } else u.uSunP.value.z = 0;
}
