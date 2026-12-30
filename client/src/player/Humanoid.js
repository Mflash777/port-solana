// Procedural humanoid rig with layered, blendable pose channels.
// The same rig drives the player (real meshes) and every pedestrian
// (one InstancedMesh per body part, see HumanoidCrowd).

import * as THREE from 'three';
import { lerp } from '../engine/MathUtils.js';

// Pose channels
export const CH = {
  hipY: 0, hipRX: 1, hipRZ: 2, hipRY: 3, spRX: 4, spRY: 5, hdRX: 6, hdRY: 7,
  lShX: 8, lShZ: 9, lElX: 10, rShX: 11, rShZ: 12, rElX: 13,
  lThX: 14, lThZ: 15, lKnX: 16, rThX: 17, rThZ: 18, rKnX: 19, rootRX: 20, rootY: 21,
};
export const NCH = 22;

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
export const PART_SLOTS = ['shirt', 'pants', 'skin', 'hair', 'shirt', 'skin', 'skin', 'shirt', 'skin', 'skin', 'pants', 'pants', 'shoes', 'pants', 'pants', 'shoes'];

export class Humanoid {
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

export function poseLocomotion(out, phase, speed, style = 0) {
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

export function applyLayers(out, st) {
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

export class HumanoidCrowd {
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
