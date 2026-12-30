// Persistent user settings with graphics presets.

const KEY = 'portsolana.settings.v1';

export const QUALITY_PRESETS = {
  low: { viewDistance: 520, shadows: 'off', antialias: 'fxaa', bloom: false, pixelRatio: 0.75, trafficDensity: 0.6, pedDensity: 0.6, flakes: false, interiors: false, leafGlow: false, heatHaze: false, godRays: false },
  medium: { viewDistance: 760, shadows: 'low', antialias: 'fxaa', bloom: true, pixelRatio: 1, trafficDensity: 0.85, pedDensity: 0.85, flakes: true, interiors: true, leafGlow: true, heatHaze: true, godRays: false },
  high: { viewDistance: 1000, shadows: 'high', antialias: 'msaa', bloom: true, pixelRatio: 1, trafficDensity: 1, pedDensity: 1, flakes: true, interiors: true, leafGlow: true, heatHaze: true, godRays: true },
  ultra: { viewDistance: 1400, shadows: 'ultra', antialias: 'msaa', bloom: true, pixelRatio: 1.5, trafficDensity: 1.25, pedDensity: 1.25, flakes: true, interiors: true, leafGlow: true, heatHaze: true, godRays: true },
};

const DEFAULTS = {
  quality: 'high',
  viewDistance: 1000,
  shadows: 'high',
  antialias: 'msaa',
  bloom: true,
  pixelRatio: 1,
  flakes: true,
  interiors: true,
  leafGlow: true,
  heatHaze: true,
  godRays: true,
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

export class Settings {
  constructor() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { saved = {}; }
    // saves from before a setting existed take it from their own preset, so Low stays Low
    this.values = { ...DEFAULTS, ...QUALITY_PRESETS[saved.quality], ...saved };
    this.listeners = [];
  }
  get(k) { return this.values[k]; }
  set(k, v) {
    if (this.values[k] === v) return;
    this.values[k] = v;
    if (['viewDistance', 'shadows', 'antialias', 'bloom', 'pixelRatio', 'trafficDensity', 'pedDensity', 'flakes', 'interiors', 'leafGlow', 'heatHaze', 'godRays'].includes(k)) {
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
