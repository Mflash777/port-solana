// Story and side missions, random world events and hidden packages.
//
// STORY: Marco Reyes, a former getaway driver, returns to Port Solana. His
// old friend Dez (mechanic, Torque & Chrome) and the fixer Lena Vasquez pull
// him into a war with the Cobra crew, while crooked Detective Hale plays
// every side. It ends with one last score at Solana Savings & Trust.

import * as THREE from 'three';
import { lineX, lineZ, lotRect, PIER, VIEWPOINT, AIRPORT, shoreX, CITY_MIN, N_CELLS, isAirportCell } from '../world/Layout.js';
import { AIDriver } from '../ai/AIDriver.js';
import { rand, randInt, pick, clamp } from '../engine/MathUtils.js';

const N = (i, j) => ({ x: lineX(i), z: lineZ(j) });
const V3 = (p, y = 0) => new THREE.Vector3(p.x, y, p.z);
const giver = {
  Dez: (c) => ({ shirt: c(0xd35400), pants: c(0x2d3436), skin: c(0x8d5524), hair: c(0x111111), shoes: c(0x222222) }),
  Lena: (c) => ({ shirt: c(0x7b1fa2), pants: c(0x111111), skin: c(0xe0ac69), hair: c(0x2a1a0e), shoes: c(0x111111) }),
  Hale: (c) => ({ shirt: c(0x8d8d7a), pants: c(0x3b3b3b), skin: c(0xf1c27d), hair: c(0x6b4a2b), shoes: c(0x3a2a1a) }),
  Rook: (c) => ({ shirt: c(0x1e3799), pants: c(0x222f3e), skin: c(0x6b4226), hair: c(0x111111), shoes: c(0xffffff) }),
};

function randomSidewalk(g, minD, maxD) {
  const p = g.player.position;
  for (let k = 0; k < 60; k++) {
    const ci = randInt(0, N_CELLS - 1), cj = randInt(0, N_CELLS - 1);
    if (isAirportCell(ci, cj)) continue;
    const r = lotRect(ci, cj);
    const side = randInt(0, 3);
    const x = side < 2 ? rand(r.x0 + 6, r.x1 - 6) : side === 2 ? r.x0 + 1.5 : r.x1 - 1.5;
    const z = side >= 2 ? rand(r.z0 + 6, r.z1 - 6) : side === 0 ? r.z0 + 1.5 : r.z1 - 1.5;
    const d = Math.hypot(x - p.x, z - p.z);
    if (d >= minD && d <= maxD) return { x, z };
  }
  return { x: p.x + 100, z: p.z };
}

export const MISSIONS = [
  // ------------------------------------------------------------------ MAIN
  {
    id: 'm1', title: 'Homecoming', type: 'main', letter: 'D', giverName: 'Dez', giverColors: giver.Dez,
    start: (c) => c.spots.dez,
    reward: (m) => 1000 + Math.round((m.vars.health || 0) / 2),
    run: function* (m) {
      yield* m.say([
        ['Dez', 'Marco Reyes! Six years and you still walk like you own the block.'],
        ['Marco', 'Missed the smog. You said you had work.'],
        ['Dez', 'A Vesper GT for Lena Vasquez, downtown. She pays well for clean delivery. Clean, Marco.'],
      ]);
      const s = m.spots.dez;
      const car = m.vehicle('sports', s.x + 7, s.z + 2, Math.PI, { color: 0xc0392b });
      m.failIf(() => car.destroyed, 'The Vesper was destroyed.');
      const b = m.blip(car, { color: '#5fb8ff', label: 'Vesper GT', route: false });
      yield* m.until(() => { m.objective('Get in the <b class="b">Vesper GT</b>. Press <kbd>F</kbd>.'); return m.player.vehicle === car; });
      m.unblip(b);
      m.help('<kbd>W</kbd>/<kbd>S</kbd> drive and brake · <kbd>Space</kbd> handbrake · <kbd>V</kbd> camera · <kbd>H</kbd> horn');
      m.timer(170, 'Lena got tired of waiting.');
      const l = m.spots.lena;
      yield* m.reach(l.x, l.z, 6, { vehicle: car, stop: true, text: 'Deliver the Vesper to <b class="y">Vasquez Holdings</b> in Meridian.', ifNot: 'Get back in the <b class="b">Vesper GT</b>.' });
      m.clearTimer();
      m.vars.health = car.health;
      yield* m.say([
        ['Lena', `Mostly in one piece. ${car.health > 800 ? 'Impressive.' : 'Dez said you were good, not careful.'}`],
        ['Lena', 'I have bigger jobs. Come see me when you are ready.'],
      ]);
    },
  },
  {
    id: 'm2', title: 'Rush Hour', type: 'main', letter: 'L', giverName: 'Lena', giverColors: giver.Lena, requires: ['m1'],
    start: (c) => c.spots.lena,
    reward: (m) => 1500 + Math.round((m.vars.left || 0) * 25),
    run: function* (m) {
      yield* m.say([
        ['Lena', 'Before I trust you with my money, I want to see how you drive under pressure.'],
        ['Lena', 'A full loop of downtown. Beat my clock.'],
      ]);
      const l = m.spots.lena;
      const car = m.vehicle('sports', l.x + 8, l.z + 4, Math.PI / 2, { color: 0x111111 });
      m.failIf(() => car.destroyed, 'Your car was destroyed.');
      yield* m.until(() => { m.objective('Get in the <b class="b">car</b>.'); return m.player.vehicle === car; });
      yield* m.say([['Lena', 'Three... two... one. Go.']]);
      m.timer(120, 'Too slow. Lena is not impressed.');
      const cps = [[10, 7], [12, 7], [12, 11], [9, 11], [7, 11], [7, 8], [9, 6], [9, 9]];
      for (let i = 0; i < cps.length; i++) {
        const p = N(...cps[i]);
        yield* m.reach(p.x, p.z, 10, { vehicle: car, text: `Hit checkpoint <b class="y">${i + 1}/${cps.length}</b>.`, ifNot: 'Get back in the car!' });
      }
      m.vars.left = m.timeLeft;
      m.clearTimer();
      yield* m.say([['Lena', 'Fast and alive. Dez has a job for you next.']]);
    },
  },
  {
    id: 'm3', title: 'Repo Job', type: 'main', letter: 'D', giverName: 'Dez', giverColors: giver.Dez, requires: ['m2'],
    start: (c) => c.spots.dez, reward: 4000,
    run: function* (m) {
      yield* m.say([
        ['Dez', 'A movie producer up in Canyon Crest stopped paying for his Ronin X9.'],
        ['Dez', 'We repossess it. The alarm will bring heat, so lose the cops before you bring it here.'],
      ]);
      const s = m.spots.mansionCar;
      const car = m.vehicle('super', s.x, s.z, s.heading || 0, { color: 0xf1c40f });
      m.failIf(() => car.destroyed, 'The Ronin was destroyed.');
      const b = m.blip(car, { color: '#5fb8ff', label: 'Ronin X9' });
      yield* m.until(() => { m.objective('Steal the <b class="b">Ronin X9</b> in Canyon Crest.'); return m.player.vehicle === car; });
      m.unblip(b);
      m.game.audio.alarm(car);
      m.wanted(2);
      yield* m.until(() => {
        m.objective(m.player.vehicle === car ? 'Lose the <b class="r">cops</b>.' : 'Get back in the <b class="b">Ronin X9</b>.');
        return m.game.police.level === 0 && m.player.vehicle === car;
      });
      const r = m.spots.respray;
      yield* m.reach(r.x, r.z, 5, { vehicle: car, stop: true, text: 'Bring the Ronin to <b class="y">Torque & Chrome</b>.', ifNot: 'Get back in the <b class="b">Ronin X9</b>.' });
      yield* m.say([['Dez', 'Look at her. The producer is going to cry into his oat latte.']]);
    },
  },
  {
    id: 'm4', title: 'Freight Pickup', type: 'main', letter: 'L', giverName: 'Lena', giverColors: giver.Lena, requires: ['m3'],
    start: (c) => c.spots.lena, reward: 3500,
    run: function* (m) {
      yield* m.say([
        ['Lena', 'A shipment of mine is sitting in the Ironworks freight yard. The Cobra crew got there first.'],
        ['Lena', 'Take this Viper SMG. Bring my package to Coral Bay Pier.'],
      ]);
      m.give('smg', 150);
      m.player.armor = Math.max(m.player.armor, 50);
      const f = m.spots.freight;
      yield* m.reach(f.x - 40, f.z, 30, { text: 'Go to the <b class="y">freight yard</b> in Ironworks.' });
      for (let i = 0; i < 6; i++) {
        const g = m.ped('gang', f.x - 25 + rand(-14, 10), f.z + rand(-22, 22), { state: 'idle', hostile: true, weapon: i % 2 ? 'smg' : 'pistol', alertR: 50 });
        if (g) m.blip(g, { color: '#ff4d4d', route: false, size: 5 });
      }
      let got = false;
      m.pickup('package', f.x - 4, f.z, { onCollect: () => { got = true; } });
      m.blip({ x: f.x - 4, z: f.z }, { color: '#7be07b', label: 'Package', route: false });
      yield* m.until(() => { m.objective('Grab the <b class="g">package</b>. The Cobra crew is guarding it.'); return got; });
      m.blips.length = 0;
      const van = m.vehicle('van', f.x - 10, f.z + 22, 0, { color: 0xffffff });
      m.blip(van, { color: '#5fb8ff', label: 'Van', route: false });
      m.help('A van is parked nearby, or take any car.');
      yield* m.reach(PIER.x1 - 60, (PIER.z0 + PIER.z1) / 2, 7, { stop: true, ground: PIER.deckY + 1, text: 'Deliver the package to <b class="y">Coral Bay Pier</b>.' });
      yield* m.say([['Lena', 'My package. Untouched. You keep surprising me, Marco.']]);
    },
  },
  {
    id: 'm5', title: 'Loose Ends', type: 'main', letter: 'H', giverName: 'Hale', giverColors: giver.Hale, requires: ['m4'],
    start: (c) => c.spots.police, reward: 4000,
    run: function* (m) {
      yield* m.say([
        ['Hale', 'Detective Hale, PSPD. Relax, Reyes, I am not here for you.'],
        ['Hale', 'A Cobra courier is driving around with evidence that sinks your friends and me with them.'],
        ['Hale', 'Take the unmarked car. Stop him. Permanently.'],
      ]);
      const s = m.spots.police;
      const car = m.vehicle('police', s.x + 8, s.z + 6, 0);
      const sp = randomSidewalk(m.game, 140, 220);
      const roads = m.game.roads;
      const n = roads.nearestNode(sp.x, sp.z);
      const target = m.vehicle('sports', n.x + 4, n.z + 4, rand(0, 6.28), { color: 0x2e7d32, mode: 'physics' });
      target.driver = 'mission';
      target.health = 600;
      target.ai = new AIDriver(m.game, target, { mode: 'flee', target: () => m.player.position, speedMul: 0.82 });
      m.blip(target, { color: '#ff4d4d', label: 'Courier' });
      let lost = 0;
      yield* m.until(() => {
        m.objective(m.player.vehicle ? 'Take out the <b class="r">Cobra courier</b>.' : 'Get in a vehicle. Use the <b class="b">unmarked car</b>.');
        if (!target.destroyed && target.driver === 'mission') target.ai.update(m.dt);
        lost = m.dist(target) > 400 ? lost + m.dt : 0;
        if (lost > 6) { m.vars.failReason = 'The courier got away.'; return true; }
        return target.destroyed;
      });
      if (!target.destroyed) return 'fail';
      yield* m.say([['Hale', 'Clean. Well, loud. This never happened, understood?']]);
    },
  },
  {
    id: 'm6', title: 'Snake Pit', type: 'main', letter: 'D', giverName: 'Dez', giverColors: giver.Dez, requires: ['m5'],
    start: (c) => c.spots.dez, reward: 6000,
    run: function* (m) {
      yield* m.say([
        ['Dez', 'The Cobras torched my tow truck last night. They want a war.'],
        ['Dez', 'Their warehouse is two blocks north. Here is a Carbine and a vest. Bring back their ledger.'],
      ]);
      m.give('rifle', 150);
      m.player.armor = 100;
      const c = m.spots.cobra;
      yield* m.reach(c.x, c.z + 45, 14, { text: 'Go to the <b class="y">Cobra Freight</b> warehouse.' });
      const spawnWave = (pts, weapon) => pts.map((p) => {
        const e = m.ped('gang', p.x + rand(-1, 1), p.z + rand(-1, 1), { state: 'combat', hostile: true, weapon, alertR: 70, accuracy: 0.35 });
        if (e) { e.target = 'player'; m.blip(e, { color: '#ff4d4d', route: false, size: 5 }); }
        return e;
      }).filter(Boolean);
      let enemies = spawnWave(m.spots.cobraEnemies, 'smg');
      const alive = () => enemies.filter((e) => e.state !== 'dead' && !e.dead).length;
      yield* m.until(() => { m.objective(`Wipe out the <b class="r">Cobra crew</b>: ${alive()} left.`); return alive() === 0; });
      m.subtitle('Dez', 'More coming from the back! Stay sharp!', 3);
      enemies = spawnWave([{ x: c.x - 20, z: c.z - 18 }, { x: c.x, z: c.z - 20 }, { x: c.x + 20, z: c.z - 18 }, { x: c.x + 8, z: c.z - 22 }], 'rifle');
      yield* m.until(() => { m.objective(`Second wave: <b class="r">${alive()}</b> left.`); return alive() === 0; });
      let got = false;
      m.pickup('package', c.x, c.z - 4, { onCollect: () => { got = true; } });
      m.blip({ x: c.x, z: c.z - 4 }, { color: '#7be07b', label: 'Ledger', route: false });
      yield* m.until(() => { m.objective('Grab the <b class="g">ledger</b>.'); return got; });
      yield* m.say([['Dez', 'Names, dates, payments... and Hale is all over it. Take it to Lena.']]);
    },
  },
  {
    id: 'm7', title: 'High Flyer', type: 'main', letter: 'L', giverName: 'Lena', giverColors: giver.Lena, requires: ['m6'],
    start: (c) => c.spots.lena, reward: 7500,
    run: function* (m) {
      yield* m.say([
        ['Lena', 'Hale is selling us out to the Cobras. I need eyes over the whole city for what comes next.'],
        ['Lena', 'Borrow a helicopter from the airport and run a recon route up to the Solana sign.'],
      ]);
      const h = m.spots.airportHeli;
      const heli = m.vehicle('heli', h.x, h.z, h.heading || 0, { color: 0x1f3a5f });
      m.failIf(() => heli.destroyed, 'The Kestrel was destroyed.');
      const b = m.blip(heli, { color: '#5fb8ff', label: 'Kestrel' });
      yield* m.until(() => { m.objective('Steal the <b class="b">Kestrel helicopter</b> at Port Solana International.'); return m.player.vehicle === heli; });
      m.unblip(b);
      m.help('<kbd>Shift</kbd> climb · <kbd>Space</kbd> descend · <kbd>W</kbd><kbd>S</kbd> pitch · <kbd>A</kbd><kbd>D</kbd> strafe · <kbd>Q</kbd><kbd>E</kbd> turn', 9);
      m.wanted(2);
      const route = [[560, 620], [260, 520], [-120, 420], [-320, 120], [-220, -260], [20, -560], [130, -780]];
      for (let i = 0; i < route.length; i++) {
        const [x, z] = route[i];
        const top = m.game.physics.groundHeight(x, z, 2000, 1);
        const nx = route[i + 1] ? route[i + 1][0] : VIEWPOINT.x, nz = route[i + 1] ? route[i + 1][1] : VIEWPOINT.z;
        const heading = Math.atan2(nx - x, nz - z) + Math.PI / 2;
        yield* m.reach(x, z, 10, { air: true, y: Math.max(top, 0) + 45, heading, vehicle: heli, text: `Fly through the rings <b class="y">${i + 1}/${route.length}</b>.`, ifNot: 'Get back in the <b class="b">Kestrel</b>.' });
      }
      yield* m.reach(VIEWPOINT.x, VIEWPOINT.z, 9, { vehicle: heli, stop: true, text: 'Land at the <b class="y">Solana sign viewpoint</b>.', ifNot: 'Get back in the <b class="b">Kestrel</b>.' });
      if (m.game.police.level > 0) yield* m.until(() => { m.objective('Lose the <b class="r">cops</b>.'); return m.game.police.level === 0; });
      yield* m.say([['Lena', 'I saw everything I needed. Tomorrow we take what Hale has been hiding in the bank.']]);
    },
  },
  {
    id: 'm8', title: 'Last Call', type: 'main', letter: 'L', giverName: 'Lena', giverColors: giver.Lena, requires: ['m7'], final: true,
    start: (c) => c.spots.lena, reward: 50000,
    run: function* (m) {
      yield* m.say([
        ['Lena', 'Hale keeps his payoffs in a private vault at Solana Savings & Trust.'],
        ['Lena', 'Get inside, crack it, and get out. The whole city will come down on you. Do not stop.'],
        ['Marco', 'One last score. Same as always.'],
      ]);
      m.player.armor = 100;
      m.give('rifle', 120);
      const v = m.spots.vault, b = m.spots.bank;
      yield* m.reach(b.x, b.z, 4, { onFoot: true, small: true, text: 'Go to <b class="y">Solana Savings & Trust</b> on foot.', ifNot: 'Get out of the vehicle at the bank.' });
      m.wanted(3);
      m.game.police.lockLevel = true;
      const guards = [];
      for (let i = 0; i < 5; i++) {
        const e = m.ped('gang', v.x + rand(-14, 14), v.z + rand(4, 16), { state: 'combat', hostile: true, weapon: 'smg', colors: { shirt: new THREE.Color(0x1d1d1d), pants: new THREE.Color(0x1d1d1d), skin: new THREE.Color(0xc68642), hair: new THREE.Color(0x111111), shoes: new THREE.Color(0x111111) } });
        if (e) { e.target = 'player'; guards.push(e); }
      }
      const mk = m.marker('small', v.x, m.game.physics.groundHeight(v.x, v.z, 50, 1), v.z, 0x7be07b, { radius: 6 });
      let held = 0;
      yield* m.until(() => {
        const inside = Math.hypot(m.player.position.x - v.x, m.player.position.z - v.z) < 6 && !m.player.vehicle;
        if (inside) held += m.dt;
        m.objective(inside ? `Cracking the vault... <b class="g">${Math.min(100, Math.floor((held / 25) * 100))}%</b>` : 'Stay in the <b class="g">vault zone</b> to crack it.');
        return held >= 25;
      });
      m.removeMarker(mk);
      m.game.police.lockLevel = false;
      m.wanted(4);
      m.player.money += 0;
      m.help('Vault cracked. Get to the getaway car!');
      const car = m.vehicle('super', b.x + 12, b.z + 6, Math.PI / 2, { color: 0x111111 });
      m.blip(car, { color: '#5fb8ff', label: 'Getaway car', route: false });
      yield* m.until(() => {
        m.objective(m.game.police.level > 0 ? 'Lose the <b class="r">cops</b>. The getaway car is outside.' : 'You are clear.');
        return m.game.police.level === 0;
      });
      const s = m.spots.safehouse;
      yield* m.reach(s.x, s.z, 5, { text: 'Lie low at the <b class="y">safehouse</b>.' });
      yield* m.say([
        ['Lena', 'Hale is finished. The ledger is with the papers and his money is with us.'],
        ['Dez', 'To Port Solana. May it never change.'],
        ['Marco', 'It never does.'],
      ]);
    },
  },

  // ------------------------------------------------------------------ SIDE
  {
    id: 's1', title: 'Coastal Sprint', type: 'side', letter: 'R', giverName: 'Street Racer', repeatable: true, requires: ['m1'],
    start: () => ({ x: -754, z: -140 }), reward: 3000,
    run: function* (m) {
      const g = m.game;
      yield* m.say([['Racer', 'Coastal Sprint. Down the beach road, through Rosewood, back to Midtown. Winner takes the pot.']]);
      const car = m.vehicle('super', -771, -150, 0, { color: 0xe84393 });
      const cps = [N(0, 8), N(0, 12), N(0, 17), N(3, 17), N(3, 13), N(6, 13), N(6, 10)].map((p) => V3(p));
      const racers = [];
      const colors = [0x00cec9, 0xfdcb6e, 0x6c5ce7];
      for (let i = 0; i < 3; i++) {
        const r = m.vehicle(i === 2 ? 'sports' : 'super', -764 - (i % 2) * 4.5, -160 - i * 9, 0, { color: colors[i], mode: 'physics' });
        r.driver = 'mission';
        r.ai = new AIDriver(g, r, { mode: 'race', waypoints: cps.map((c) => c.clone().add(new THREE.Vector3(rand(-3, 3), 0, rand(-3, 3)))), speedMul: 0.84 + i * 0.04 });
        r.engineOn = true;
        racers.push(r);
        m.blip(r, { color: '#ff7675', route: false, size: 5 });
      }
      m.failIf(() => car.destroyed, 'Your car was wrecked.');
      yield* m.until(() => { m.objective('Get in your <b class="b">race car</b>.'); return m.player.vehicle === car; });
      car.engineOn = false;
      for (const n of ['3', '2', '1']) { m.game.hud.bigCount(n); g.audio.ui('tick'); yield* m.wait(1); }
      m.game.hud.bigCount('GO');
      g.audio.ui('go');
      car.engineOn = true;
      const finished = [];
      for (let i = 0; i < cps.length; i++) {
        const c = cps[i];
        const gen = m.reach(c.x, c.z, 11, { vehicle: car, text: `Checkpoint <b class="y">${i + 1}/${cps.length}</b>`, ifNot: 'Get back in your car!' });
        for (let r = gen.next(); !r.done; r = gen.next()) {
          for (const rc of racers) {
            if (rc.destroyed) continue;
            rc.ai.update(m.dt);
            if (rc.ai.wpIdx >= cps.length && !finished.includes(rc)) finished.push(rc);
          }
          const myProg = i + 1 - Math.hypot(car.pos.x - c.x, car.pos.z - c.z) / 1000;
          const pos = 1 + racers.filter((rc) => !rc.destroyed && (finished.includes(rc) || rc.ai.wpIdx - Math.hypot(rc.pos.x - cps[Math.min(rc.ai.wpIdx, cps.length - 1)].x, rc.pos.z - cps[Math.min(rc.ai.wpIdx, cps.length - 1)].z) / 1000 > myProg)).length;
          m.game.hud.setRacePos(pos, 4);
          yield;
        }
      }
      m.game.hud.setRacePos(null);
      const place = 1 + finished.length;
      if (place > 1) { m.vars.failReason = `You finished ${place === 2 ? '2nd' : place === 3 ? '3rd' : '4th'}.`; return 'fail'; }
      yield* m.say([['Racer', 'First place. The pot is yours.']]);
    },
  },
  {
    id: 's2', title: 'Fare Game', type: 'side', letter: 'T', giverName: 'Cab Dispatcher', repeatable: true, requires: ['m1'],
    start: (c) => c.spots.taxi, reward: (m) => m.vars.earned || 0,
    run: function* (m) {
      const g = m.game;
      yield* m.say([['Dispatch', 'Short a driver tonight. Three fares, tips depend on speed.']]);
      const s = m.spots.taxi;
      const cab = m.vehicle('taxi', s.x + 6, s.z + 14, 0);
      m.failIf(() => cab.destroyed, 'The cab was wrecked.');
      m.vars.earned = 0;
      for (let f = 0; f < 3; f++) {
        yield* m.until(() => { m.objective('Get in the <b class="b">taxi</b>.'); return m.player.vehicle === cab; });
        const pickupPt = randomSidewalk(g, 120, 320);
        const fare = m.ped('civ', pickupPt.x, pickupPt.z, { state: 'idle' });
        if (fare) fare.faceTarget = cab.pos;
        yield* m.reach(pickupPt.x, pickupPt.z, 9, { vehicle: cab, stop: true, text: `Fare ${f + 1}/3: pick up the <b class="b">passenger</b>.`, ifNot: 'Get back in the <b class="b">taxi</b>.' });
        if (fare) g.peds.remove(fare);
        g.audio.ui('confirm');
        const dest = randomSidewalk(g, 300, 650);
        const dist = Math.hypot(dest.x - pickupPt.x, dest.z - pickupPt.z);
        m.timer(dist / 10 + 25, 'The passenger gave up and got out.');
        yield* m.reach(dest.x, dest.z, 9, { vehicle: cab, stop: true, text: `Take the passenger to the <b class="y">destination</b>.`, ifNot: 'Get back in the <b class="b">taxi</b>.' });
        const pay = 180 + Math.round(Math.max(0, m.timeLeft) * 9);
        m.clearTimer();
        m.vars.earned += pay;
        g.hud.notify(`Fare paid: $${pay}`, 'money', 3);
      }
    },
  },
  {
    id: 's3', title: 'Bounty: Viper', type: 'side', letter: 'B', giverName: 'Rook', giverColors: giver.Rook, requires: ['m2'],
    start: (c) => c.spots.arms, reward: 3500,
    run: function* (m) {
      yield* m.say([
        ['Rook', 'Bail bonds. "Viper" Okafor skipped court and is holding court in Rosewood Park with his bodyguards.'],
        ['Rook', 'Bring him down. Dead or alive pays the same.'],
      ]);
      const c = m.game.city;
      const park = c.pois.filter((p) => p.type === 'park').sort((a, b) => b.z - a.z)[0];
      const target = m.ped('civ', park.x + 6, park.z + 4, { state: 'idle', colors: { shirt: new THREE.Color(0xf1c40f), pants: new THREE.Color(0x111111), skin: new THREE.Color(0x6b4226), hair: new THREE.Color(0x111111), shoes: new THREE.Color(0xffffff) } });
      target.health = 160;
      m.blip(target, { color: '#ff4d4d', label: 'Viper' });
      for (let i = 0; i < 3; i++) m.ped('gang', park.x + rand(-8, 8), park.z + rand(-8, 8), { state: 'idle', hostile: true, weapon: 'pistol', alertR: 35 });
      let fled = false;
      yield* m.until(() => {
        const d = m.dist(target);
        if (!fled && d < 40) { fled = true; target.state = 'flee'; target.timer = 999; target.fleeFrom = m.player.position; target.walkSpeed = 2; }
        if (fled && target.state === 'flee') target.fleeFrom = m.player.position;
        m.objective(fled ? '<b class="r">Viper</b> is running! Take him down.' : 'Find <b class="r">Viper</b> in the park.');
        if (fled && d > 260) { m.vars.failReason = 'Viper escaped.'; return true; }
        return target.state === 'dead' || target.dead;
      });
      if (!(target.state === 'dead' || target.dead)) return 'fail';
      yield* m.say([['Rook', 'Viper is off the board. Pleasure doing business.']]);
    },
  },
];

// ------------------------------------------------------------------ events
export const RANDOM_EVENTS = [
  // purse snatcher
  (g) => {
    const p = g.player.position;
    const victim = g.peds.list.find((q) => q.role === 'civ' && q.state === 'walk' && Math.hypot(q.x - p.x, q.z - p.z) > 25 && Math.hypot(q.x - p.x, q.z - p.z) < 70);
    if (!victim) return null;
    const thief = g.peds.spawn('civ', victim.x + 1.5, victim.z + 1.5, { state: 'flee', keep: true, colors: { shirt: new THREE.Color(0x222222), pants: new THREE.Color(0x333333), skin: new THREE.Color(0xc68642), hair: new THREE.Color(0x111111), shoes: new THREE.Color(0x111111) } });
    if (!thief) return null;
    thief.timer = 999; thief.fleeFrom = { x: victim.x, z: victim.z }; thief.health = 70;
    victim.state = 'cower'; victim.timer = 6;
    g.hud.subtitle('Woman', 'My bag! Someone stop him!', 3);
    g.hud.notify('Random event: <b>purse snatcher</b>. Tackle him or take him down.', 'mission', 5);
    let t = 0;
    return {
      blip: () => ({ x: thief.x, z: thief.z, color: '#ff4d4d', route: false, size: 6 }),
      update(dt) {
        t += dt;
        thief.fleeFrom = { x: g.player.position.x, z: g.player.position.z };
        const d = Math.hypot(thief.x - g.player.position.x, thief.z - g.player.position.z);
        if (d < 1.6 && !g.player.vehicle && thief.state !== 'knocked' && thief.state !== 'dead') {
          g.peds.knock(thief, (thief.x - g.player.position.x) * 2, 2, (thief.z - g.player.position.z) * 2);
          thief.timer = 0;
        }
        if (thief.state === 'knocked' || thief.state === 'dead' || thief.dead) {
          g.combat.spawnPickup('cash', thief.x, thief.y, thief.z, randInt(250, 500));
          g.hud.notify('You stopped the thief. Grab the wallet.', 'money', 4);
          thief.keep = false;
          return true;
        }
        if (t > 70 || d > 230) { g.hud.notify('The thief got away.', 'warn', 3); return false; }
        return undefined;
      },
      cleanup() { thief.keep = false; if (thief.state !== 'dead') { thief.state = 'flee'; thief.timer = 8; } },
    };
  },
  // stranded motorist
  (g) => {
    const pv = g.player.vehicle;
    if (!pv || pv.isAir || pv.isBike) return null;
    const p = g.player.position;
    const e = g.roads.nearestEdge(p.x + Math.sin(pv.heading) * 90, p.z + Math.cos(pv.heading) * 90);
    if (!e.edge) return null;
    const pos = g.roads.lanePos(e.edge, e.edge.lanes - 1, e.edge.startTrim + Math.min(e.s, e.edge.laneLen - 4), { x: 0, z: 0 });
    const car = g.vehicles.spawn('sedan', pos.x + e.edge.rx * 2, pos.z + e.edge.rz * 2, Math.atan2(e.edge.dx, e.edge.dz));
    car.health = 300; car.keep = true;
    const ped = g.peds.spawn('civ', pos.x + e.edge.rx * 5.5, pos.z + e.edge.rz * 5.5, { state: 'idle', keep: true });
    if (!ped) return null;
    ped.faceTarget = g.player.position;
    g.hud.notify('Random event: <b>stranded motorist</b> needs a ride.', 'mission', 5);
    let stage = 0, dest = null, t = 0;
    return {
      blip: () => (stage === 0 ? { x: ped.x, z: ped.z, color: '#5fb8ff', route: true, size: 6 } : { x: dest.x, z: dest.z, color: '#ffd23f', route: true, size: 8 }),
      update(dt) {
        t += dt;
        const v = g.player.vehicle;
        if (stage === 0) {
          if (t > 90 || ped.state === 'dead' || ped.state === 'flee') return false;
          if (v && Math.hypot(v.pos.x - ped.x, v.pos.z - ped.z) < 8 && v.speed < 2) {
            g.peds.remove(ped);
            stage = 1;
            dest = randomSidewalk(g, 300, 600);
            g.hud.subtitle('Motorist', 'Thank you! Can you take me across town?', 3);
          }
        } else {
          if (!v) { g.hud.notify('The motorist walked off.', 'warn', 3); return false; }
          if (Math.hypot(v.pos.x - dest.x, v.pos.z - dest.z) < 9 && v.speed < 2) {
            g.player.money += 400; g.hud.moneyDelta(400); g.audio.cash();
            g.hud.subtitle('Motorist', 'Lifesaver. Here, take this.', 3);
            return true;
          }
          if (t > 200) return false;
        }
        return undefined;
      },
      cleanup() { car.keep = false; ped.keep = false; if (stage === 0) g.peds.remove(ped); },
    };
  },
];

// ------------------------------------------------------------------ hidden packages
let pkgCache = null;
export function PACKAGE_SPOTS(city) {
  if (pkgCache) return pkgCache;
  const s = city.spots;
  const parks = city.pois.filter((p) => p.type === 'park');
  const list = [
    { x: PIER.x0 + 5, z: (PIER.z0 + PIER.z1) / 2, y: PIER.deckY + 1 },
    { x: VIEWPOINT.x + 4, z: VIEWPOINT.z - 3 },
    s.garageRoof && { x: s.garageRoof.x, z: s.garageRoof.z, y: s.garageRoof.y + 0.5 },
    s.hospitalRoof && { x: s.hospitalRoof.x, z: s.hospitalRoof.z, y: s.hospitalRoof.y + 0.5 },
    { x: 948, z: 990 },
    { x: shoreX(980) + 25, z: 980 },
    { x: shoreX(-640) + 20, z: -640 },
    parks[0] && { x: parks[0].x + 7, z: parks[0].z + 7 },
    parks[2] && { x: parks[2].x - 7, z: parks[2].z - 7 },
    s.freight && { x: s.freight.x, z: s.freight.z + 10 },
    { x: AIRPORT.runwayX1 - 10, z: AIRPORT.runwayZ + 30 },
    city.canyonCurve && (() => { const p = city.canyonCurve.getPointAt(0.55); return { x: p.x + 9, z: p.z }; })(),
    { x: CITY_MIN - 10, z: 1120 },
  ].filter(Boolean);
  pkgCache = list;
  return list;
}

export { clamp, pick };
