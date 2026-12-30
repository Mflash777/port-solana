// Shared material library. Materials react to night (window/lamp emission)
// and rain (wet, reflective asphalt).

import * as THREE from 'three';
import { patchLeaf, patchRooms } from '../engine/Effects.js';
import { FACADE_STYLES, asphaltTexture, barkTexture, corrugatedTexture, facadeTextures, frondTexture, glowTexture, grassTexture, parkingTexture, roadTexture, roofTexture, roofTileTexture, sandTexture, sidewalkTexture, signTexture } from './Textures.js';

export class MaterialLibrary {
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
      patchRooms(mat, t.style);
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
    m.foliage = patchLeaf(std({ color: 0xffffff, vertexColors: true, roughness: 0.9 }), 1.1);
    m.bark = std({ map: barkTexture(), roughness: 1 });
    m.frond = patchLeaf(std({ map: frondTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, color: 0xd8e8b8 }), 2.6);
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
