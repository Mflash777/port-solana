// Time of day, physically based sky, sun/moon lighting with player-following
// shadows, fog, clouds, stars, dynamic weather (rain, storm, fog) and
// reflection environment maps.

import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { clamp, lerp, smoothstep, rand } from '../engine/MathUtils.js';
import { cloudTexture } from './Textures.js';

export const WEATHER_TYPES = ['clear', 'cloudy', 'rain', 'storm', 'fog'];
const WEATHER = {
  clear: { cloud: 0.35, rain: 0, fog: 1, dark: 0, wind: 0.2 },
  cloudy: { cloud: 0.85, rain: 0, fog: 1.3, dark: 0.25, wind: 0.4 },
  rain: { cloud: 1, rain: 0.7, fog: 2.0, dark: 0.45, wind: 0.6 },
  storm: { cloud: 1, rain: 1, fog: 2.6, dark: 0.65, wind: 1 },
  fog: { cloud: 0.6, rain: 0, fog: 4.5, dark: 0.3, wind: 0.1 },
};

export class Environment {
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
      this.sun.intensity = day * 2.5 * (1 - w.dark * 0.75) + 0.05;
    } else {
      this.sun.color.copy(this.colors.moon);
      this.sun.intensity = 0.35 * (1 - w.dark * 0.7);
    }
    this.hemi.color.copy(this.colors.hemiSkyNight).lerp(this.colors.hemiSkyDay, day);
    this.hemi.groundColor.copy(this.colors.hemiGroundNight).lerp(this.colors.hemiGroundDay, day);
    this.hemi.intensity = lerp(0.3, 0.85, day) * (1 - w.dark * 0.3) + this.lightning * 3;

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
    g.gfx.renderer.toneMappingExposure = lerp(0.55, 0.7, day) + this.night * 0.22;
    const grade = g.gfx.grade.uniforms;
    grade.uWet.value = w.rain;
    g.gfx.bloom.strength = 0.1 + this.night * 0.45;

    // refresh reflection env map every few seconds
    this.envTimer -= dt;
    if (this.envTimer <= 0) {
      this.envTimer = 20;
      const old = this.envRT;
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 2000);
      this.scene.environment = this.envRT.texture;
      if (old) old.dispose();
    }
  }
}
