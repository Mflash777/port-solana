// City layout: the single source of truth for where roads, districts,
// landmarks and terrain are. Pure functions, no Three.js.
//
// Coordinates: +X east, -Z north (mountains), +Z south (airport), ocean to the west.

import { clamp, lerp, smoothstep, fbm, RNG } from '../engine/MathUtils.js';

export const CITY_NAME = 'Port Solana';
export const BLOCK = 96;
export const N_LINES = 21;          // road lines 0..20 on each axis
export const N_CELLS = N_LINES - 1; // 20 x 20 city blocks
export const GRID0 = -768;
export const WATER_LEVEL = -1.0;
export const LOT_Y = 0.15;           // height of sidewalks / lots
export const WORLD_HALF = 1480;
export const HIGHWAY_X = 13;          // north-south freeway (x = 480)
export const HIGHWAY_Z = 14;          // east-west freeway (z = 576)

export const lineX = (i) => GRID0 + i * BLOCK;
export const lineZ = (j) => GRID0 + j * BLOCK;
export function roadWidthX(i) { return i === HIGHWAY_X ? 30 : i % 4 === 0 ? 20 : 16; }
export function roadWidthZ(j) { return j === HIGHWAY_Z ? 30 : j % 4 === 0 ? 20 : 16; }
export const CITY_MIN = GRID0 - 10;                    // -778
export const CITY_MAX = lineX(N_LINES - 1) + 10;       // 1162

export function speedLimit(width) { return width >= 30 ? 26 : width >= 20 ? 16 : 13; }
export function laneWidth(w) { return w >= 20 ? 4.5 : 3.5; }
export function lanesPerDir(w) { return w >= 30 ? 3 : 2; }
export function laneOffset(w, lane) { return (w >= 30 ? 1.5 : 0.5) + laneWidth(w) * (lane + 0.5); }

// ---------------------------------------------------------------- districts
export const SPECIAL = {
  lenaTower: [9, 9], bank: [10, 8], hospital: [7, 12], police: [12, 10], mall: [4, 14],
  garage: [11, 11], gas1: [2, 8], gas2: [15, 3], gas3: [8, 17], dez: [16, 8],
  cobra: [18, 4], freight: [15, 11], arms: [6, 8], safehouse: [3, 11], taxi: [13, 12],
  mansion: [8, 1], park1: [5, 10], park2: [5, 11], park3: [3, 3], park4: [11, 16],
  plaza: [10, 10], hotel: [0, 6], observatoryLot: [12, 1],
};
const SPECIAL_BY_CELL = new Map();
for (const [k, [ci, cj]] of Object.entries(SPECIAL)) SPECIAL_BY_CELL.set(ci * 100 + cj, k);

export function isAirportCell(ci, cj) { return ci >= 14 && ci <= 18 && cj >= 15 && cj <= 18; }

export function cellCenter(ci, cj) {
  return [(lineX(ci) + lineX(ci + 1)) / 2, (lineZ(cj) + lineZ(cj + 1)) / 2];
}

export function cellDistrict(ci, cj) {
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

export function cellSpecial(ci, cj) { return SPECIAL_BY_CELL.get(ci * 100 + cj) || null; }

export function cellType(ci, cj) {
  const s = cellSpecial(ci, cj);
  if (s) return s.startsWith('park') ? 'park' : s;
  return cellDistrict(ci, cj);
}

// Lot rectangle (inside the curbs) for a block.
export function lotRect(ci, cj) {
  return {
    x0: lineX(ci) + roadWidthX(ci) / 2, x1: lineX(ci + 1) - roadWidthX(ci + 1) / 2,
    z0: lineZ(cj) + roadWidthZ(cj) / 2, z1: lineZ(cj + 1) - roadWidthZ(cj + 1) / 2,
  };
}

// --------------------------------------------------------------- road graph
// Segment on x-line i between z-lines j and j+1 (runs north-south)
export function segExistsX(i, j) {
  if (j < 0 || j >= N_CELLS || i < 0 || i >= N_LINES) return false;
  const a = i - 1 >= 0 ? isAirportCell(i - 1, j) : true;
  const b = i < N_CELLS ? isAirportCell(i, j) : true;
  return !(a && b);
}
// Segment on z-line j between x-lines i and i+1 (runs east-west)
export function segExistsZ(j, i) {
  if (i < 0 || i >= N_CELLS || j < 0 || j >= N_LINES) return false;
  const a = j - 1 >= 0 ? isAirportCell(i, j - 1) : true;
  const b = j < N_CELLS ? isAirportCell(i, j) : true;
  return !(a && b);
}
export function nodeExists(i, j) {
  return segExistsX(i, j) || segExistsX(i, j - 1) || segExistsZ(j, i) || segExistsZ(j, i - 1);
}

// Is the point on a road surface?
export function onRoad(x, z) {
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
export function shoreX(z) {
  return -905 + 22 * Math.sin(z * 0.0071) + 9 * Math.sin(z * 0.023 + 1.3);
}

// Fort Caldera: military island in the bay, joined to Coral Bay by a bridge.
export const ISLAND = { x: -1250, z: -120, rx: 175, rz: 270, h: 3 };
export const BRIDGE = { x0: -1108, x1: -800, z: -120, w: 12, rampStart: -905 };
// Solana River: a canal through block row 5, west to the sound, with raised bridges.
export const RIVER = { row: 5, z: -240, hw: 18, bed: -3.6, x0: -1000, x1: 1142, deck: 3.6, rampTo: 40 };
export function inRiver(x, z, margin = 0) {
  return Math.abs(z - RIVER.z) < RIVER.hw + margin && x > RIVER.x0 && x < RIVER.x1;
}
export function bridgeDeckHeight(dz) {
  const d = Math.abs(dz);
  if (d <= RIVER.hw + 2) return RIVER.deck;
  if (d >= RIVER.rampTo) return 0;
  return RIVER.deck * (RIVER.rampTo - d) / (RIVER.rampTo - RIVER.hw - 2);
}
export function islandFactor(x, z) {
  const dx = (x - ISLAND.x) / ISLAND.rx, dz = (z - ISLAND.z) / ISLAND.rz;
  return Math.sqrt(dx * dx + dz * dz);
}
export function inBaseZone(x, z) { return islandFactor(x, z) < 0.82; }

export function terrainHeight(x, z) {
  let h = 0;
  if (x < CITY_MIN) {
    const sx = shoreX(z);
    if (x > sx) h = lerp(-1.3, 0.12, (x - sx) / (CITY_MIN - sx));
    else h = -1.3 - Math.min(16, (sx - x) * 0.09);
    if (x < sx - 60) {
      const d = islandFactor(x, z);
      if (d < 1.3) h = Math.max(h, d < 0.86 ? ISLAND.h : lerp(ISLAND.h, -8, smoothstep(0.86, 1.3, d)));
    }
  }
  if (x < CITY_MIN + 4 && x > RIVER.x0) {
    const dz = Math.abs(z - RIVER.z);
    if (dz < RIVER.hw + 10) h = Math.min(h, lerp(h, RIVER.bed, smoothstep(RIVER.hw + 10, RIVER.hw - 2, dz)));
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
export function baseGround(x, z) {
  if (x >= CITY_MIN && x <= CITY_MAX && z >= CITY_MIN && z <= CITY_MAX) {
    if (Math.abs(z - RIVER.z) < RIVER.hw && x < RIVER.x1) return RIVER.bed;
    return onRoad(x, z) ? 0 : LOT_Y;
  }
  return terrainHeight(x, z);
}

// --------------------------------------------------------------- names
const DISTRICT_NAMES = {
  downtown: 'Meridian', midtown: 'Midtown', industrial: 'Ironworks', residential: 'Palmetto Heights',
  suburbs: 'Sunvale', hills: 'Canyon Crest', beachfront: 'Coral Bay', airport: 'Port Solana International',
};
export function districtAt(x, z) {
  if (islandFactor(x, z) < 1.05) return 'Fort Caldera (Restricted)';
  if (Math.abs(z - RIVER.z) < RIVER.rampTo && x > RIVER.x0 && x < RIVER.x1 + 12) return 'Solana Riverwalk';
  if (x < CITY_MIN - 2) return x < shoreX(z) ? 'Solana Sound' : 'Coral Bay Beach';
  if (z < CITY_MIN - 2) return 'Solana Hills';
  if (x > CITY_MAX || z > CITY_MAX) return 'Dry Creek Canyon';
  const ci = clamp(Math.floor((x - GRID0) / BLOCK), 0, N_CELLS - 1);
  const cj = clamp(Math.floor((z - GRID0) / BLOCK), 0, N_CELLS - 1);
  const d = cellDistrict(ci, cj);
  if (d === 'residential' && z > 500) return 'Rosewood';
  return DISTRICT_NAMES[d] || CITY_NAME;
}
export function districtKind(x, z) {
  if (x < CITY_MIN || z < CITY_MIN || x > CITY_MAX || z > CITY_MAX) return 'wild';
  const ci = clamp(Math.floor((x - GRID0) / BLOCK), 0, N_CELLS - 1);
  const cj = clamp(Math.floor((z - GRID0) / BLOCK), 0, N_CELLS - 1);
  return cellDistrict(ci, cj);
}
export const DENSITY = { downtown: 1, midtown: 0.85, beachfront: 0.7, industrial: 0.45, residential: 0.5, suburbs: 0.32, hills: 0.25, airport: 0.2, wild: 0.1 };

// --------------------------------------------------------------- landmarks
export const PIER = { x0: -1010, x1: -772, z0: 188, z1: 212, deckY: 2.6 };
export const HILL_SIGN = { x: 150, z: -960 };
export const VIEWPOINT = { x: 150, z: -905 };
export const AIRPORT = { runwayZ: 760, runwayX0: 600, runwayX1: 1040, terminalZ: 990 };

// Canyon Drive: winding road from the city up to the hill sign viewpoint.
export const CANYON_ROAD = [
  [192, -776], [205, -810], [240, -835], [255, -862], [228, -880], [190, -888], [160, -900], [150, -905],
];

export function makeCityRng() { return new RNG(20261121); }
