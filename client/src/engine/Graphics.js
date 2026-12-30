// Renderer, camera and post-processing chain:
// RenderPass -> UnrealBloom -> colour grade/vignette -> OutputPass (ACES + sRGB) -> FXAA

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { FX_KEYS, SCREEN_FX_GLSL, SCREEN_FX_UNIFORMS, applyFxSettings, updateScreenFx } from './Effects.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.38 },
    uSat: { value: 1.08 },
    uContrast: { value: 1.04 },
    uTint: { value: new THREE.Vector3(1.03, 1.0, 0.96) },
    uLowHealth: { value: 0 },
    uWet: { value: 0 },
    ...SCREEN_FX_UNIFORMS,
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uVignette, uSat, uContrast, uLowHealth, uWet; uniform vec3 uTint;
    varying vec2 vUv;
    ${SCREEN_FX_GLSL}
    void main(){
      vec2 uv = fxHaze(vUv);
      vec4 c = texture2D(tDiffuse, uv);
      vec3 col = (c.rgb + fxRays(tDiffuse, uv)) * uTint;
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

export class Graphics {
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
    this.lost = false;
    r.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      this.showLost(true);
    });
    r.domElement.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.showLost(false);
      this.buildComposer();
    });
    this.maxAniso = r.capabilities.getMaxAnisotropy();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(settings.get('fov'), innerWidth / innerHeight, 0.15, 5200);
    this.camera.position.set(0, 50, 100);
    this.scene.add(this.camera);

    applyFxSettings(settings);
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
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.5, 0.95);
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
    if (k === 'preset' || FX_KEYS.includes(k)) applyFxSettings(s);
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

  showLost(on) {
    let el = document.getElementById('gl-lost');
    if (!el) {
      el = document.createElement('div');
      el.id = 'gl-lost';
      el.style.cssText = 'position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(0,0,0,.85);color:#fff;font:16px Segoe UI,Arial;z-index:100;text-align:center;gap:14px';
      el.innerHTML = '<div style="font:32px Impact,sans-serif;letter-spacing:1px">GRAPHICS DEVICE RESET</div><div>The browser dropped the 3D context. It usually comes back on its own in a moment.<br>If it does not, lower the graphics preset in Settings, then reload.</div><button style="padding:8px 18px;font:18px Impact,sans-serif;cursor:pointer" onclick="location.reload()">Reload</button>';
      document.body.appendChild(el);
    }
    el.style.display = on ? 'flex' : 'none';
  }

  // game: fills the haze and god-ray uniforms of the grade pass
  updateFx(game, dt) { updateScreenFx(game, this.grade.uniforms, dt); }

  render() {
    if (this.lost) return;
    this.composer.render();
  }
}
