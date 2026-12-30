// Terrain heightfield mesh (beach, mountains, canyon rim) and animated ocean shader.

import * as THREE from 'three';
import { terrainHeight, shoreX, CITY_MIN, CITY_MAX, WATER_LEVEL, WORLD_HALF, islandFactor, RIVER } from './Layout.js';
import { fbm, clamp, lerp } from '../engine/MathUtils.js';
import { detailNoiseTexture } from './Textures.js';

export function buildTerrain() {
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
    let h = inCity ? (Math.abs(z - RIVER.z) < RIVER.hw + 12 && x < RIVER.x1 + 12 ? RIVER.bed : -0.12) : terrainHeight(x, z);
    p.setY(i, h);
    const n = fbm(x * 0.01, z * 0.01, 3);
    const isl = x < CITY_MIN ? islandFactor(x, z) : 9;
    if (inCity) c.copy(city);
    else if (isl < 1.3) {
      if (isl < 0.86) c.copy(grass).lerp(dry, 0.55 + n * 0.3);
      else if (h > -1.6) c.copy(sand);
      else c.copy(wetSand).lerp(seabed, clamp((-h - 1.6) / 5, 0, 1));
    } else if (x < CITY_MIN && h < 3) {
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

export function buildOcean() {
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
