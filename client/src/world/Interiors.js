// Walk-in interiors. Doors are placed on real building facades; stepping
// through one teleports the player into a furnished room that lives high above
// the mountains in the north-east corner of the map (so physics, camera and
// lighting all just work). Rooms are built once at start-up from the shared
// material library plus one emissive lamp material, and two pooled lights
// (created up front, so nothing ever recompiles) light whichever room is in use.

import * as THREE from 'three';
import { MeshBatch } from './MeshBatch.js';
import { LOT_Y, lotRect, GRID0, BLOCK, N_CELLS, cellType, cellDistrict } from './Layout.js';
import { RNG } from '../engine/MathUtils.js';

export const IN = { y: 900, z: -1300, x0: 880, step: 44 };
const C = (h) => new THREE.Color(h);

export const KINDS = {
  shop: { w: 18, d: 13, h: 4, floor: 0xc9c2b2, wall: 0xe8e3d6, label: 'CORNER SHOP', title: 'Shop clerk' },
  cafe: { w: 16, d: 12, h: 3.8, floor: 0x8d6a4a, wall: 0xf0e2c8, label: 'CAFE', title: 'Barista' },
  bar: { w: 18, d: 13, h: 3.8, floor: 0x3a2a22, wall: 0x4a3328, label: 'BAR', title: 'Bartender' },
  hospital: { w: 22, d: 14, h: 4, floor: 0xdfe6e9, wall: 0xf3f6f7, label: 'MEDICAL CENTER', title: 'Triage nurse' },
  police: { w: 22, d: 14, h: 4, floor: 0x9aa2ad, wall: 0xc9d1dc, label: 'POLICE DEPARTMENT', title: 'Desk sergeant' },
  bank: { w: 22, d: 14, h: 4.6, floor: 0xd8cdb8, wall: 0xeadfc6, label: 'SAVINGS & TRUST', title: 'Teller' },
  hotel: { w: 22, d: 14, h: 4.4, floor: 0x7a2f2f, wall: 0xe6d3b8, label: 'HOTEL', title: 'Concierge' },
  apartment: { w: 16, d: 12, h: 3.2, floor: 0xa98562, wall: 0xdcd5c7, label: 'PRIVATE RESIDENCE', title: '' },
  gas: { w: 14, d: 10, h: 3.8, floor: 0xb9b3a6, wall: 0xd9d2c0, label: 'FUEL & GO', title: 'Cashier', rob: { loot: [400, 1100], dur: 7, heat: 2, what: 'the till' } },
  jewelry: { w: 16, d: 11, h: 3.6, floor: 0x35353f, wall: 0xcfc6b6, label: 'JEWELERS', title: 'Jeweler', rob: { loot: [2800, 6500], dur: 10, heat: 3, what: 'the display cases' } },
  casino: { w: 26, d: 18, h: 4.8, floor: 0x5a1020, wall: 0x2a1a34, label: 'CASINO', title: 'Cashier', rob: { loot: [9000, 18000], dur: 14, heat: 4, what: 'the cage' } },
  office: { w: 22, d: 14, h: 4.6, floor: 0xb8b2a6, wall: 0xe4e0d6, label: 'VASQUEZ HOLDINGS', title: 'Security guard' },
};
export const KIND_LIST = Object.keys(KINDS);

const FIRST = ['Marcus', 'Elena', 'Darnell', 'Priya', 'Tomas', 'Yuki', 'Camila', 'Walt', 'Rosa', 'Jamal', 'Ingrid', 'Hector', 'Nadia', 'Felix', 'Mei', 'Omar', 'Sasha', 'Luis', 'Greta', 'Dante', 'Aisha', 'Pete', 'Lucia', 'Ravi', 'Bea', 'Kofi', 'Tessa', 'Noel', 'Anya', 'Cruz'];
const LAST = ['Okafor', 'Reyes', 'Nakamura', 'Brandt', 'Silva', 'Kowalski', 'Haddad', 'Moreau', 'Pak', 'Lindqvist', 'Duarte', 'Hale', 'Osei', 'Ferrari', 'Novak', 'Quinn', 'Rao', 'Vega', 'Stone', 'Tran'];
export const fullName = (n) => FIRST[n % FIRST.length] + ' ' + LAST[(n * 7 + 3) % LAST.length];

const SHOP_NAMES = ['Corner Mart', 'Lucky Seven Market', 'Solana Express', 'Palm Grocery', 'Quick Stop'];
const CAFE_NAMES = ['Bean There', 'Cafe Meridian', 'Sunrise Coffee', 'The Daily Grind'];
const JEWEL_NAMES = ['Gemma Fine Jewelers', 'Aurum & Co.', 'Solana Diamond Exchange', 'Pearl & Crown'];
const CASINO_NAMES = ['Golden Palm Casino', 'Royal Flush Casino'];
const BAR_NAMES = ['The Rusty Anchor', 'Neon Tiger', 'Blue Pelican', 'Last Call'];

export class Interiors {
  constructor(game) {
    this.game = game;
    this.doors = [];
    this.rooms = {};
    this.current = null;     // { room, door }
    this.npcs = [];
    this.lampMat = new THREE.MeshBasicMaterial({ color: 0xffd9a8, toneMapped: true });
    this.greenMat = new THREE.MeshBasicMaterial({ color: 0x42ff7a, toneMapped: false });
    this.root = new THREE.Group();
    this.root.name = 'interiors';
    game.scene.add(this.root);
    // pooled lights: created now, only their intensity changes later
    this.light = new THREE.PointLight(0xffe8c8, 0, 60, 1.3);
    this.fill = new THREE.HemisphereLight(0xffe6c4, 0x6a5a4a, 0);
    game.scene.add(this.light, this.fill);
    // fade overlay
    this.fade = document.createElement('div');
    this.fade.style.cssText = 'position:absolute;inset:0;background:#000;opacity:0;pointer-events:none;z-index:40;transition:opacity .35s';
    game.root.appendChild(this.fade);
  }

  // ------------------------------------------------------------ rooms
  buildAll() {
    KIND_LIST.forEach((k, i) => { this.rooms[k] = this.buildRoom(k, i); });
  }

  buildRoom(kind, idx) {
    const g = this.game, def = KINDS[kind], phys = g.physics;
    const { w, d, h } = def;
    const ox = IN.x0 + idx * IN.step, oz = IN.z, oy = IN.y;
    const b = new MeshBatch();
    const room = { rob: def.rob || null, kind, ox, oy, oz, w, d, h, npc: null, hides: [], beds: [], exit: { x: ox + w / 2, z: oz + 1.3 }, spawn: { x: ox + w / 2, z: oz + 2.8 }, lightPos: { x: ox + w / 2, y: oy + h - 0.7, z: oz + d / 2 } };
    const box = (x0, y0, z0, x1, y1, z1, col, key = 'concrete', collide = true) => {
      b.box(key, ox + x0, oy + y0, oz + z0, ox + x1, oy + y1, oz + z1, { color: C(col), su: 3, sv: 3 });
      if (collide) phys.addBox(ox + x0, oy + y0, oz + z0, ox + x1, oy + y1, oz + z1, 'interior');
    };
    const lamp = (x0, y0, z0, x1, y1, z1, key = 'lamp') => b.box(key, ox + x0, oy + y0, oz + z0, ox + x1, oy + y1, oz + z1, { color: C(0xffffff) });
    // shell
    b.box('sidewalk', ox, oy - 0.6, oz, ox + w, oy, oz + d, { color: C(def.floor), top: 'sidewalk', topScale: 3 });
    phys.addBox(ox - 0.5, oy - 3, oz - 0.5, ox + w + 0.5, oy, oz + d + 0.5, 'interior');
    box(-0.5, 0, -0.5, w + 0.5, h, 0, def.wall);                // south (entrance) wall
    box(-0.5, 0, d, w + 0.5, h, d + 0.5, def.wall);
    box(-0.5, 0, 0, 0, h, d, def.wall);
    box(w, 0, 0, w + 0.5, h, d, def.wall);
    box(-0.5, h, -0.5, w + 0.5, h + 0.4, d + 0.5, 0xb9b2a6);    // ceiling
    box(0, 0, 0, w, 0.25, 0.08, 0x555555, 'concrete', false);   // skirting at the door wall
    // ceiling light panels
    for (let ix = 0; ix < Math.floor(w / 5); ix++) for (let iz = 0; iz < Math.floor(d / 5); iz++) {
      lamp(2 + ix * 5, h - 0.06, 2.2 + iz * 5, 4.4 + ix * 5, h, 3.2 + iz * 5);
    }
    // exit door on the entrance wall
    box(w / 2 - 1.2, 0, 0.0, w / 2 + 1.2, 2.6, 0.12, 0x3d4a57, 'paint', false);
    box(w / 2 - 0.9, 0, 0.12, w / 2 + 0.9, 2.4, 0.16, 0x7ab8e8, 'paint', false);
    lamp(w / 2 - 0.7, 2.75, 0.1, w / 2 + 0.7, 3.05, 0.2, 'green');
    // ---- furniture per kind
    const shelf = (x, z, len, along) => {
      const x1 = along === 'z' ? x + 0.55 : x + len, z1 = along === 'z' ? z + len : z + 0.55;
      box(x, 0, z, x1, 1.9, z1, 0x7d838c, 'metal');
      const goods = [0xd63031, 0x00b894, 0xfdcb6e, 0x0984e3, 0xe17055, 0x6c5ce7];
      for (let k = 0; k < 4; k++) {
        const y = 0.3 + k * 0.45;
        for (let t = 0.2; t < len - 0.2; t += 0.45) {
          const c = goods[(k * 3 + Math.floor(t * 2.2)) % goods.length];
          if (along === 'z') box(x - 0.04, y, z + t, x + 0.6, y + 0.3, z + t + 0.32, c, 'paint', false);
          else box(x + t, y, z - 0.04, x + t + 0.32, y + 0.3, z + 0.6, c, 'paint', false);
        }
      }
    };
    const counter = (x0, z0, x1, z1, col = 0x6b4a2f, top = 0xe8e0d0) => {
      box(x0, 0, z0, x1, 1.02, z1, col, 'paint');
      box(x0 - 0.05, 1.02, z0 - 0.05, x1 + 0.05, 1.1, z1 + 0.05, top, 'paint', false);
    };
    const register = (x, z) => { box(x, 1.1, z, x + 0.5, 1.45, z + 0.4, 0x222222, 'metal', false); lamp(x + 0.05, 1.3, z - 0.01, x + 0.45, 1.42, z + 0.02, 'green'); };
    const table = (x, z, r = 0.45) => {
      box(x - r, 0.72, z - r, x + r, 0.78, z + r, 0x8a6a45, 'paint');
      box(x - 0.06, 0, z - 0.06, x + 0.06, 0.72, z + 0.06, 0x333333, 'metal', false);
      for (const [sx, sz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) box(x + sx * 0.8 - 0.2, 0, z + sz * 0.8 - 0.2, x + sx * 0.8 + 0.2, 0.5, z + sz * 0.8 + 0.2, 0xb33939, 'paint', false);
    };
    const plant = (x, z) => { box(x - 0.3, 0, z - 0.3, x + 0.3, 0.5, z + 0.3, 0x6e4b2a, 'paint'); box(x - 0.4, 0.5, z - 0.4, x + 0.4, 1.5, z + 0.4, 0x2f8f4e, 'foliage', false); };
    const sofa = (x, z, len, alongX = true) => {
      const x1 = alongX ? x + len : x + 0.9, z1 = alongX ? z + 0.9 : z + len;
      box(x, 0, z, x1, 0.5, z1, 0x35495e, 'paint');
      if (alongX) box(x, 0.5, z + 0.7, x1, 1.0, z1, 0x2d3e50, 'paint', false); else box(x + 0.7, 0.5, z, x1, 1.0, z1, 0x2d3e50, 'paint', false);
    };
    const wardrobe = (x, z, label = 'closet') => {
      box(x, 0, z, x + 1.6, 2.3, z + 0.8, 0x6b4a2f, 'paint');
      box(x + 0.78, 0.2, z - 0.02, x + 0.82, 2.1, z + 0.02, 0x222222, 'paint', false);
      room.hides.push({ x: ox + x + 0.8, z: oz + z + 0.4, nx: 0, nz: -1, kind: 'closet', label });
    };
    const signLabel = (text, x, y, wd, hh, wallZ) => {
      const key = g.city.sign('in_' + text, text, { bg: '#1a1f26', fg: '#ffffff', w: 512, h: 96 }, 1.0);
      b.quad(key, [[ox + x - wd / 2, oy + y, oz + wallZ], [ox + x + wd / 2, oy + y, oz + wallZ], [ox + x + wd / 2, oy + y + hh, oz + wallZ], [ox + x - wd / 2, oy + y + hh, oz + wallZ]], [0, 0, -1],
        [[0, 0], [1, 0], [1, 1], [0, 1]]);
    };
    const npcAt = (x, z, yaw, role) => { room.npc = { x: ox + x, z: oz + z, yaw, role, title: def.title }; };

    switch (kind) {
      case 'shop':
        counter(10.5, 3.6, 16.5, 4.8);
        register(11.2, 3.8);
        npcAt(13.5, 5.8, Math.PI, 'clerk');
        shelf(2.5, 5.5, 5, 'z'); shelf(5.0, 5.5, 5, 'z'); shelf(7.5, 5.5, 5, 'z');
        shelf(0.4, 2, 9, 'z');
        box(10, 0, 11.4, 17.6, 2.2, 12.9, 0xbfd7ea, 'metal');
        lamp(10.2, 0.4, 11.35, 17.4, 2.0, 11.4, 'lamp');
        box(1.0, 0, 11.3, 2.7, 2.1, 12.8, 0x44484f, 'metal');
        room.hides.push({ x: ox + 1.85, z: oz + 10.9, nx: 0, nz: -1, kind: 'closet', label: 'stock cupboard' });
        signLabel('OPEN 24 HRS', 9, 2.4, 3.6, 0.6, d - 0.02);
        break;
      case 'cafe':
        counter(2.5, 8.6, 13.5, 9.8);
        box(3, 1.1, 9, 4.2, 1.7, 9.6, 0x888888, 'metal', false);
        box(6, 1.1, 8.8, 11, 1.5, 9.6, 0xdfe9f3, 'glass', false);
        npcAt(8, 10.9, Math.PI, 'barista');
        for (const [x, z] of [[3.5, 3.5], [7.5, 3.5], [11.5, 3.5], [5.5, 6.2], [10, 6.2]]) table(x, z);
        plant(14.8, 2.2); plant(1.2, 2.2);
        box(0.1, 1.2, 4, 0.2, 2.6, 8, 0xc7a97b, 'paint', false);
        break;
      case 'bar':
        counter(3, 9.6, 15, 10.9, 0x2b1d14, 0x5a3b26);
        for (let x = 3.8; x < 14.6; x += 1.6) box(x - 0.25, 0, 8.7, x + 0.25, 0.75, 9.2, 0x8e2b2b, 'paint');
        box(2.5, 1.7, 12.5, 15.5, 1.78, 13.0, 0x5a3b26, 'paint', false);
        for (let x = 3; x < 15.2; x += 0.55) box(x, 1.78, 12.6, x + 0.25, 2.3, 12.85, [0x27ae60, 0xe67e22, 0x2980b9, 0xc0392b][Math.floor(x * 3) % 4], 'paint', false);
        lamp(5, 3.2, 12.9, 13, 3.4, 12.95, 'green');
        npcAt(9, 11.9, Math.PI, 'bartender');
        box(1.2, 0, 2.2, 5.6, 0.85, 4.6, 0x1f7a4a, 'paint'); // pool table
        box(1.0, 0.85, 2.0, 5.8, 0.95, 4.8, 0x5a3b26, 'paint', false);
        box(15.6, 0, 2.2, 17.2, 1.9, 3.0, 0x6c2bd9, 'paint');
        lamp(15.7, 1.2, 2.15, 17.1, 1.8, 2.2, 'green');
        table(3, 7.2); table(14.6, 6.5);
        wardrobe(0.4, 11.0, 'storeroom');
        break;
      case 'hospital':
        counter(8, 3.8, 14, 5.0, 0xe6f0f7, 0xffffff);
        npcAt(11, 6.0, Math.PI, 'nurse');
        for (let k = 0; k < 3; k++) { sofa(2 + k * 2.2, 1.6, 1.8, true); }
        for (let k = 0; k < 4; k++) {
          const x = 2 + k * 5;
          box(x, 0, 10.3, x + 2.0, 0.6, 12.8, 0xdfe6e9, 'metal');
          box(x, 0.6, 10.3, x + 2.0, 0.75, 12.8, 0xffffff, 'paint', false);
          box(x - 0.05, 0, 9.9, x + 2.05, 2.1, 9.95, 0x74b9ff, 'paint', false);
        }
        box(20.2, 0, 8.4, 21.8, 2.3, 10.4, 0xdfe6e9, 'metal');
        room.hides.push({ x: ox + 19.9, z: oz + 9.4, nx: -1, nz: 0, kind: 'closet', label: 'supply closet' });
        box(0.4, 1.6, 6, 0.5, 2.8, 9, 0xd63031, 'paint', false);
        plant(20.6, 2.2);
        break;
      case 'police':
        counter(8, 4.0, 15, 5.2, 0x1d2f4a, 0xcfd8e3);
        box(8, 1.1, 4.1, 15, 1.9, 4.2, 0xbfd7ea, 'glass', false);
        npcAt(11.5, 6.2, Math.PI, 'sergeant');
        for (let k = 0; k < 3; k++) sofa(1.8 + k * 2.2, 1.8, 1.8, true);
        for (let k = 0; k < 3; k++) {
          const x0 = 2 + k * 6.2;
          for (let bx = x0; bx <= x0 + 5.0; bx += 0.5) box(bx, 0, 9.8, bx + 0.07, 2.6, 9.87, 0x333a44, 'metal');
          box(x0, 0, 9.8, x0 + 5.07, 0.1, 13.9, 0x888888, 'concrete', false);
          box(x0 + 4.9, 0, 9.8, x0 + 5.0, 2.6, 13.9, 0x555d68, 'concrete');
          box(x0, 0, 12.8, x0 + 1.5, 0.5, 13.9, 0x777777, 'metal');
        }
        box(17.5, 0, 2.0, 19.0, 1.8, 3.0, 0x2c3e50, 'metal');
        signLabel('PORT SOLANA PD', 11.5, 2.6, 5.5, 0.8, d - 0.02);
        break;
      case 'bank':
        for (let k = 0; k < 3; k++) {
          const x = 4 + k * 5.2;
          counter(x, 6.5, x + 3.6, 7.2, 0x3b4a3b, 0xe0d8c4);
          box(x, 1.1, 6.6, x + 3.6, 2.0, 6.65, 0xcfe6f7, 'glass', false);
        }
        npcAt(9.2, 8.2, Math.PI, 'teller');
        box(7.5, 0, 12.3, 14.5, 3.4, 13.9, 0x5c646e, 'metal'); // vault door
        box(10, 1.0, 12.2, 12, 2.4, 12.3, 0xb8b8b8, 'metal', false);
        for (let x = 4; x <= 18; x += 3.5) box(x - 0.05, 0, 3.4, x + 0.05, 1.0, 3.5, 0xc9a227, 'metal', false);
        plant(1.2, 2.2); plant(20.8, 2.2);
        signLabel('SOLANA SAVINGS & TRUST', 11, 3.4, 9, 0.9, d - 0.02);
        break;
      case 'gas':
        counter(8.2, 2.6, 12.6, 3.7, 0x3b4a5a, 0xe0e0e0);
        register(8.8, 2.8);
        npcAt(10.4, 4.5, Math.PI, 'clerk');
        shelf(1.2, 4.2, 4.6, 'x'); shelf(1.2, 6.4, 4.6, 'x');
        box(0.4, 0, 8.4, 4.2, 2.1, 9.6, 0xbfd7ea, 'metal');
        lamp(0.5, 0.4, 8.35, 4.1, 2.0, 8.4, 'lamp');
        box(11.2, 0, 8.2, 13.0, 2.1, 9.6, 0x44484f, 'metal');
        room.hides.push({ x: ox + 12.1, z: oz + 7.8, nx: 0, nz: -1, kind: 'closet', label: 'stock cupboard' });
        signLabel('FUEL & GO', 7, 2.6, 4.2, 0.6, d - 0.02);
        break;
      case 'jewelry': {
        const jcase = (x, z, len, alongX = true) => {
          const x1 = alongX ? x + len : x + 0.8, z1 = alongX ? z + 0.8 : z + len;
          box(x, 0, z, x1, 0.9, z1, 0x1c1c24, 'paint');
          box(x, 0.9, z, x1, 1.45, z1, 0xcfe6f7, 'glass', false);
          const gem = [0xff4d6d, 0x4dd2ff, 0xffd23f, 0xffffff];
          for (let t = 0.3, k = 0; t < len - 0.2; t += 0.5, k++) {
            const gx = alongX ? x + t : x + 0.3, gz = alongX ? z + 0.3 : z + t;
            box(gx, 0.95, gz, gx + 0.18, 1.1, gz + 0.18, gem[k % 4], 'paint', false);
          }
        };
        jcase(1.2, 2.2, 4.4, true); jcase(10.4, 2.2, 4.4, true);
        jcase(0.5, 4.5, 4.5, false); jcase(14.7, 4.5, 4.5, false);
        counter(4.5, 7.2, 11.5, 8.3, 0x1c1c24, 0xd8d0c0);
        register(5.2, 7.4);
        npcAt(8.0, 9.0, Math.PI, 'jeweler');
        plant(1.2, 9.8); plant(14.8, 9.8);
        box(12.6, 0, 8.6, 15.0, 2.2, 10.4, 0x3a3f46, 'metal');
        room.hides.push({ x: ox + 13.8, z: oz + 8.2, nx: 0, nz: -1, kind: 'closet', label: 'back room' });
        signLabel('FINE JEWELERS', 8, 2.6, 5, 0.7, d - 0.02);
        break;
      }
      case 'casino': {
        const slot = (x, z, col) => {
          box(x, 0, z, x + 0.9, 1.9, z + 0.75, col, 'metal');
          lamp(x + 0.1, 1.1, z - 0.02, x + 0.8, 1.6, z + 0.0, 'lamp');
        };
        for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) slot(2.2 + k * 1.2, 3.0 + r * 3.2, [0x7a1c1c, 0x1c3a7a, 0x1c6a3a, 0x6a1c7a][(k + r) % 4]);
        for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) slot(15.2 + k * 1.2, 3.0 + r * 3.2, [0x1c3a7a, 0x7a1c1c, 0x6a1c7a, 0x1c6a3a][(k + r) % 4]);
        const tbl = (x, z) => {
          box(x - 1.5, 0.75, z - 1.1, x + 1.5, 0.88, z + 1.1, 0x0a6b3a, 'paint');
          box(x - 0.2, 0, z - 0.2, x + 0.2, 0.75, z + 0.2, 0x222222, 'metal', false);
        };
        tbl(6.5, 11.2); tbl(13, 11.2); tbl(19.5, 11.2);
        counter(8.5, 15.0, 17.5, 16.0, 0x5a4410, 0xe8d28a);
        box(8.5, 1.1, 15.05, 17.5, 2.6, 15.1, 0xcfe6f7, 'glass', false);
        register(9.4, 15.2);
        npcAt(13.0, 16.9, Math.PI, 'cashier');
        box(22.4, 0, 14.4, 25.0, 2.4, 17.6, 0x3a3f46, 'metal');
        room.hides.push({ x: ox + 23.7, z: oz + 14.0, nx: 0, nz: -1, kind: 'closet', label: 'staff closet' });
        plant(1.2, 1.6); plant(24.8, 1.6);
        signLabel('GOLDEN PALM CASINO', 13, 3.6, 10, 1.0, d - 0.02);
        break;
      }
      case 'hotel':
        counter(8, 4.2, 15, 5.4, 0x3a2a22, 0xd8c9a8);
        npcAt(11.5, 6.4, Math.PI, 'concierge');
        sofa(2, 2.5, 3.6, true); sofa(17, 3, 3.2, false);
        table(6.4, 3.0, 0.5);
        box(8.5, 0, 12.6, 10.5, 3.0, 13.9, 0xb8bcc2, 'metal'); box(11.5, 0, 12.6, 13.5, 3.0, 13.9, 0xb8bcc2, 'metal');
        lamp(9.6, 3.1, 13.8, 12.4, 3.4, 13.9, 'lamp');
        plant(1.0, 12.5); plant(21, 12.5);
        wardrobe(17.4, 11.8, 'luggage closet');
        break;
      case 'apartment':
        box(1.0, 0, 8.2, 3.4, 0.5, 11.8, 0x8e5a3c, 'paint');   // bed
        box(1.0, 0.5, 8.2, 3.4, 0.7, 11.8, 0xf1f2f6, 'paint', false);
        box(1.1, 0.7, 10.9, 3.3, 0.85, 11.7, 0xdfe4ea, 'paint', false);
        room.beds.push({ x: ox + 2.2, z: oz + 9.9 });
        wardrobe(4.2, 10.9, 'wardrobe');
        sofa(8.5, 9.4, 3.2, true);
        box(8.6, 0, 11.6, 11.6, 1.5, 11.95, 0x1a1a1a, 'metal'); lamp(8.8, 0.3, 11.55, 11.4, 1.4, 11.6, 'lamp');
        table(10.0, 7.0, 0.55);
        counter(12.5, 8.2, 15.8, 9.2, 0x7a7f87, 0xdfe6e9);
        box(14.4, 0, 10.5, 15.6, 1.8, 11.7, 0xd0d6dc, 'metal');
        break;
      case 'office':
        counter(8, 4.0, 14.5, 5.2, 0x1b1b22, 0xd6a24a);
        npcAt(11.2, 6.2, Math.PI, 'guard');
        box(8.5, 0, 12.6, 10.5, 3.2, 13.9, 0xc9a227, 'metal'); box(11.5, 0, 12.6, 13.5, 3.2, 13.9, 0xc9a227, 'metal');
        sofa(2.2, 2.2, 3.4, true); sofa(16.5, 2.2, 3.4, true);
        plant(1.0, 12.5); plant(21, 12.5);
        signLabel('VASQUEZ HOLDINGS', 11.2, 3.3, 8, 1.0, d - 0.02);
        break;
      default: break;
    }
    if (kind === 'office' || kind === 'hospital') {
      // elevator to the helipad on the roof
      const lx = kind === 'office' ? 16.6 : 15.0;
      box(lx, 0, d - 1.3, lx + 2.2, 2.7, d, 0x8a929c, 'metal');
      box(lx + 0.3, 0, d - 1.35, lx + 1.9, 2.3, d - 1.3, 0xc9d0d8, 'metal', false);
      lamp(lx + 0.9, 2.45, d - 1.37, lx + 1.3, 2.6, d - 1.33, 'green');
      room.lift = { x: ox + lx + 1.1, z: oz + d - 2.2 };
    }
    const geo = b.build((k) => (k === 'lamp' ? this.lampMat : k === 'green' ? this.greenMat : g.city.mat(k)), { castShadow: false, receiveShadow: false });
    geo.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    this.root.add(geo);
    return room;
  }

  // ------------------------------------------------------------ doors on facades
  scanDoors(city) {
    const rng = new RNG(9191);
    const fps = city.footprints;
    const batch = new MeshBatch();
    const root = new THREE.Group();
    root.name = 'doors';
    const doors = this.doors;
    const cellOf = (x, z) => [Math.floor((x - GRID0) / BLOCK), Math.floor((z - GRID0) / BLOCK)];
    const blocked = (x, z, self) => {
      for (const f of fps) {
        if (f === self) continue;
        if (x > f[0] - 0.8 && x < f[2] + 0.8 && z > f[1] - 0.8 && z < f[3] + 0.8) return true;
      }
      return false;
    };
    const specialKind = { hospital: 'hospital', police: 'police', bank: 'bank', hotel: 'hotel', safehouse: 'apartment', lenaTower: 'office', gas1: 'gas', gas2: 'gas', gas3: 'gas', mall: 'shop' };
    const pickList = ['shop', 'shop', 'cafe', 'bar', 'shop', 'cafe', 'jewelry', 'gas'];
    let casinos = 0;
    const byCell = new Map();
    for (const f of fps) {
      const [ci, cj] = cellOf((f[0] + f[2]) / 2, (f[1] + f[3]) / 2);
      if (ci < 0 || cj < 0 || ci >= N_CELLS || cj >= N_CELLS) continue;
      const key = ci * 100 + cj;
      if (!byCell.has(key)) byCell.set(key, { ci, cj, list: [] });
      byCell.get(key).list.push(f);
    }
    const placeDoor = (f, kind, name) => {
      const [ci, cj] = cellOf((f[0] + f[2]) / 2, (f[1] + f[3]) / 2);
      const r = lotRect(ci, cj);
      const faces = [
        { nx: 0, nz: 1, gap: r.z1 - f[3], L: f[2] - f[0], px: (f[0] + f[2]) / 2, pz: f[3], a0: f[0], a1: f[2] },
        { nx: 0, nz: -1, gap: f[1] - r.z0, L: f[2] - f[0], px: (f[0] + f[2]) / 2, pz: f[1], a0: f[0], a1: f[2] },
        { nx: 1, nz: 0, gap: r.x1 - f[2], L: f[3] - f[1], px: f[2], pz: (f[1] + f[3]) / 2, a0: f[1], a1: f[3] },
        { nx: -1, nz: 0, gap: f[0] - r.x0, L: f[3] - f[1], px: f[0], pz: (f[1] + f[3]) / 2, a0: f[1], a1: f[3] },
      ].filter((q) => q.L >= 5.5).sort((a, b) => a.gap - b.gap);
      for (const fc of faces) {
        const off = (rng.next() - 0.5) * Math.max(0, fc.L - 6) * 0.6;
        const tx = fc.nz, tz = -fc.nx;
        const cx = fc.px + tx * off, cz = fc.pz + tz * off;
        if (blocked(cx + fc.nx * 2.6, cz + fc.nz * 2.6, f) || blocked(cx + fc.nx * 1.3, cz + fc.nz * 1.3, f)) continue;
        if (doors.some((q) => Math.hypot(q.x - cx, q.z - cz) < 5)) continue;
        this.addDoorMesh(batch, city, cx, cz, fc.nx, fc.nz, kind, name, f[4] === 'house');
        doors.push({ x: cx + fc.nx * 1.35, z: cz + fc.nz * 1.35, fx: cx, fz: cz, nx: fc.nx, nz: fc.nz, kind, name });
        return true;
      }
      return false;
    };
    for (const { ci, cj, list } of byCell.values()) {
      const t = cellType(ci, cj), dist = cellDistrict(ci, cj);
      list.sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]));
      if (specialKind[t]) {
        const labels = { hospital: 'St. Aurelia Medical Center', police: 'Port Solana PD', bank: 'Solana Savings & Trust', hotel: 'Coral Bay Hotel', apartment: 'Safehouse', office: 'Vasquez Holdings', shop: 'Solana Mall Store', gas: 'Fuel & Go' };
        const kind = specialKind[t];
        for (const f of list.slice(0, 3)) if (placeDoor(f, kind, labels[kind])) break;
        continue;
      }
      if (dist === 'downtown' || dist === 'midtown' || dist === 'beachfront') {
        const cands = list.filter((f) => f[4] === 'mid' || f[4] === 'b' || f[4] === 'tower');
        for (const f of cands.slice(0, 4)) {
          const kind = (casinos < 2 && rng.chance(0.1)) ? 'casino' : rng.pick(pickList);
          const names = kind === 'shop' || kind === 'gas' ? SHOP_NAMES : kind === 'cafe' ? CAFE_NAMES : kind === 'jewelry' ? JEWEL_NAMES : kind === 'casino' ? CASINO_NAMES : BAR_NAMES;
          if (placeDoor(f, kind, rng.pick(names))) { if (kind === 'casino') casinos++; break; }
        }
      } else if (dist === 'residential' || dist === 'suburbs') {
        if (rng.chance(0.28)) {
          const hs = list.filter((f) => f[4] === 'house');
          if (hs.length) placeDoor(rng.pick(hs), 'apartment', 'Private residence');
        }
      }
    }
    for (const { ci, cj, list } of byCell.values()) {
      if (casinos >= 1) break;
      const dist = cellDistrict(ci, cj);
      if (dist !== 'downtown' && dist !== 'midtown' && dist !== 'beachfront') continue;
      for (const f of list.filter((q) => q[4] === 'mid' || q[4] === 'b' || q[4] === 'tower')) if (placeDoor(f, 'casino', rng.pick(CASINO_NAMES))) { casinos++; break; }
    }
    const main = batch.build((k) => city.mat(k), { castShadow: false });
    root.add(main);
    this.root.add(root);
    for (const d of doors) {
      if (d.kind !== 'apartment') city.pois.push({ type: 'door', x: d.x, z: d.z, label: d.name });
    }
  }

  addDoorMesh(b, city, cx, cz, nx, nz, kind, name, house) {
    const tx = nz, tz = -nx;
    const P = (a, y, off) => [cx + tx * a + nx * off, LOT_Y + y, cz + tz * a + nz * off];
    const wall = (a0, a1, y0, y1, key, col, off, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) =>
      b.quad(key, [P(a0, y0, off), P(a1, y0, off), P(a1, y1, off), P(a0, y1, off)], [nx, 0, nz], uv, col);
    wall(-1.35, 1.35, 0, 3.0, 'paint', C(0x2b2f36), 0.05);
    wall(-0.95, 0.95, 0, 2.5, 'paint', C(house ? 0x7a4b2a : 0x2d6f9e), 0.09);
    wall(-0.7, 0.7, 1.4, 2.3, 'paint', C(0xbfe3f5), 0.11);
    wall(-0.08, 0.08, 0.9, 1.1, 'metal', C(0xdddddd), 0.13);
    // awning
    const ax0 = cx + nx * 0.02 + tx * -1.5, ax1 = cx + nx * 1.1 + tx * 1.5;
    const az0 = cz + nz * 0.02 + tz * -1.5, az1 = cz + nz * 1.1 + tz * 1.5;
    b.box('paint', Math.min(ax0, ax1), LOT_Y + 3.05, Math.min(az0, az1), Math.max(ax0, ax1), LOT_Y + 3.3, Math.max(az0, az1), { color: C(house ? 0x8a6f58 : 0xc0392b) });
    if (!house) {
      const text = KINDS[kind].label === 'CORNER SHOP' || kind === 'shop' ? 'SHOP' : KINDS[kind].label;
      const key = city.sign('door_' + kind, kind === 'shop' ? 'OPEN' : text, { bg: '#10151c', fg: '#ffd23f', w: 512, h: 96 }, 1.3);
      wall(-1.4, 1.4, 3.35, 3.95, key, C(0xffffff), 0.07);
    }
  }

  nearestDoor(x, z, r = 1.9) {
    let best = null, bd = r * r;
    for (const d of this.doors) {
      const q = (d.x - x) ** 2 + (d.z - z) ** 2;
      if (q < bd) { bd = q; best = d; }
    }
    return best;
  }

  // ------------------------------------------------------------ enter / leave
  get inside() { return !!this.current; }

  transition(fn) {
    const f = this.fade;
    f.style.transition = 'none'; f.style.opacity = '1';
    fn();
    requestAnimationFrame(() => requestAnimationFrame(() => { f.style.transition = 'opacity .45s'; f.style.opacity = '0'; }));
  }

  enter(door) {
    const g = this.game, pl = g.player;
    const room = this.rooms[door.kind];
    if (!room || this.current || pl.vehicle) return;
    this.transition(() => {
      this.current = { room, door };
      pl.teleport(room.spawn.x, room.spawn.z, room.oy, 0);
      pl.crouching = false;
      this.light.position.set(room.lightPos.x, room.lightPos.y, room.lightPos.z);
      this.light.intensity = 48;
      this.fill.intensity = 0.28;
      if (g.env && g.env.rain) g.env.rain.visible = false;
      this.spawnNpc(room, door);
      g.cameraCtl.yaw = 0;
      g.events.emit('enterInterior', door);
      const nm = door.kind === 'apartment' ? 'Private residence' : door.name;
      g.hud.notify(`Inside <b>${nm}</b>`, 'info', 2.5);
    });
  }

  spawnNpc(room, door) {
    const g = this.game;
    if (!room.npc) return;
    const n = room.npc;
    const p = g.peds.spawn('civ', n.x, n.z, { state: 'idle', keep: true, y: room.oy, yaw: n.yaw });
    if (!p) return;
    p.faceTarget = { x: n.x, z: n.z - 5 };
    p.shopRole = n.role;
    p.npcName = fullName(Math.abs(Math.floor(door.fx * 3 + door.fz)) + room.kind.length);
    p.npcTitle = n.title;
    p.interiorNpc = true;
    p.walkSpeed = 0;
    this.npcs.push(p);
  }

  // leave the interior to an arbitrary spot (elevator to the roof)
  leaveTo(x, z, y, heading, msg) {
    const g = this.game, pl = g.player;
    if (!this.current) return;
    this.transition(() => {
      for (const p of this.npcs) g.peds.remove(p);
      this.npcs.length = 0;
      this.current = null;
      this.light.intensity = 0;
      this.fill.intensity = 0;
      pl.teleport(x, z, y, heading);
      g.cameraCtl.yaw = heading;
      if (msg) g.hud.notify(msg, 'info', 3);
    });
  }

  leave() {
    const g = this.game, pl = g.player;
    if (!this.current) return;
    const { door } = this.current;
    this.transition(() => {
      for (const p of this.npcs) g.peds.remove(p);
      this.npcs.length = 0;
      this.current = null;
      this.light.intensity = 0;
      this.fill.intensity = 0;
      const heading = Math.atan2(door.nx, door.nz);
      pl.teleport(door.x + door.nx * 0.4, door.z + door.nz * 0.4, null, heading);
      g.cameraCtl.yaw = heading;
      g.events.emit('exitInterior', door);
    });
  }

  update() {
    const g = this.game;
    if (g.env && g.env.rain && !this.current && !g.env.rain.visible) g.env.rain.visible = true;
  }

  // sync a new room light and keep a safe pull-back if the player somehow falls out
  guard() {
    const pl = this.game.player;
    if (this.current && pl.position.y < this.current.room.oy - 3) this.leave();
  }
}
