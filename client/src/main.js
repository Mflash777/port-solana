// Port Solana — entry point and game loop.

import * as THREE from 'three';
import { Settings } from './engine/Settings.js';
import { Input } from './engine/Input.js';
import { Graphics } from './engine/Graphics.js';
import { WorldPhysics } from './engine/Physics.js';
import { Particles } from './engine/Particles.js';
import { Emitter, damp, clamp, rand, pick } from './engine/MathUtils.js';
import { setMaxAnisotropy } from './world/Textures.js';
import { MaterialLibrary } from './world/Materials.js';
import { RoadGraph } from './world/RoadGraph.js';
import { buildTerrain, buildOcean } from './world/Terrain.js';
import { City } from './world/City.js';
import { buildLandmarks } from './world/Landmarks.js';
import { buildIsland, MilitaryBase } from './world/Island.js';
import { buildRiver, RiverTraffic } from './world/River.js';
import { Interiors } from './world/Interiors.js';
import { Interactions } from './systems/Interactions.js';
import { Environment } from './world/Environment.js';
import { Player } from './player/Player.js';
import { CameraController } from './player/CameraController.js';
import { VehicleManager } from './vehicles/VehicleManager.js';
import { VEHICLE_TYPES } from './vehicles/VehicleTypes.js';
import { paint } from './vehicles/VehicleModels.js';
import { Pedestrians } from './ai/Pedestrians.js';
import { Traffic } from './ai/Traffic.js';
import { Police } from './ai/Police.js';
import { Combat } from './combat/Combat.js';
import { MissionSystem } from './missions/MissionSystem.js';
import { HUD } from './ui/HUD.js';
import { Menus } from './ui/Menus.js';
import { AudioEngine } from './audio/AudioEngine.js';
import { NetClient } from './multiplayer/NetClient.js';

class Game {
  constructor() {
    this.root = document.getElementById('app');
    this.settings = new Settings();
    this.events = new Emitter();
    this.gfx = new Graphics(this.root, this.settings);
    this.scene = this.gfx.scene;
    setMaxAnisotropy(this.gfx.maxAniso);
    this.input = new Input(this.gfx.renderer.domElement);
    this.audio = new AudioEngine(this);
    this.menus = new Menus(this, this.root);
    this.state = 'loading';
    this.time = 0;
    this.frame = 0;
    this.paused = true;
    this.timeScale = 1;
    this.timeScaleTarget = 1;
    this.clock = new THREE.Clock();
    this.deathT = 0;
  }

  async init() {
    const step = async (p, msg) => { this.menus.setLoading(p, msg); await new Promise((r) => setTimeout(r, 20)); };
    await step(0.03, 'Painting facades and streets');
    this.lib = new MaterialLibrary();
    this.physics = new WorldPhysics();
    this.roads = new RoadGraph();
    await step(0.08, 'Raising the hills and filling the ocean');
    this.terrain = buildTerrain();
    this.scene.add(this.terrain);
    this.ocean = buildOcean();
    this.scene.add(this.ocean);
    this.env = new Environment(this);
    await step(0.14, 'Building Port Solana');
    this.city = new City(this);
    await this.city.build((p) => this.menus.setLoading(0.14 + p * 0.62, 'Building Port Solana'));
    this.scene.add(buildLandmarks(this.city));
    this.scene.add(buildIsland(this.city));
    this.scene.add(buildRiver(this.city));
    await step(0.8, 'Waking up the city');
    this.fx = new Particles(this.scene);
    this.player = new Player(this);
    this.cameraCtl = new CameraController(this);
    this.vehicles = new VehicleManager(this);
    this.peds = new Pedestrians(this);
    this.traffic = new Traffic(this);
    this.police = new Police(this);
    this.combat = new Combat(this);
    this.hud = new HUD(this, this.root);
    this.missions = new MissionSystem(this);
    this.net = new NetClient(this);
    this.base = new MilitaryBase(this);
    this.riverTraffic = new RiverTraffic(this);
    this.interiors = new Interiors(this);
    this.interiors.buildAll();
    this.interiors.scanDoors(this.city);
    this.interactions = new Interactions(this);
    const sh = this.city.spots.safehouse;
    this.player.teleport(sh.x, sh.z, null, Math.PI);
    this.player.rig.root.visible = false;
    this.env.time = 18.1;
    this.env.update(0);
    await step(0.9, 'Compiling shaders');
    // spawn one of every vehicle so all their shader programs are compiled up front
    const warm = Object.keys(VEHICLE_TYPES).map((k, i) => this.vehicles.spawn(k, -1400 + i * 15, -1400, 0));
    for (const v of warm) { v.explode = () => {}; v.siren = true; v.syncMesh(0); }
    try { this.gfx.renderer.compile(this.scene, this.gfx.camera); } catch (e) { console.warn(e); }
    for (const v of warm) { delete v.explode; v.siren = false; this.vehicles.remove(v); }
    await step(1, 'Ready');
    this.menus.hideLoading();
    this.menus.showTitle(MissionSystem.hasSave());
    this.state = 'title';
    this.input.onUnlock = () => this.onUnlock();
    addEventListener('keydown', (e) => this.onKey(e));
    this.gfx.renderer.domElement.addEventListener('click', () => {
      if (this.state === 'playing' && !this.paused && !this.input.locked && !this.menus.shopOpen) this.input.requestLock();
    });
    this.events.on('playerDied', () => this.onDeath('dead'));
    this.events.on('playerBusted', () => this.onDeath('busted'));
    this.gfx.renderer.setAnimationLoop(() => this.loop());
    window.game = this; // handy for debugging in the console
  }

  // ------------------------------------------------------------- flow
  startGame(mode) {
    if (this.state === 'playing') return;
    this.mode = mode;
    if (mode === 'new') MissionSystem.wipe();
    this.audio.unlock();
    this.menus.hideTitle();
    this.hud.show(true);
    this.missions.init();
    const pl = this.player;
    pl.rig.root.visible = true;
    const s = mode === 'new' ? this.city.spots.dez : this.city.spots.safehouse;
    pl.teleport(s.x - 4, s.z + 6, null, Math.PI);
    this.cameraCtl.yaw = Math.PI;
    const carSpot = mode === 'new' ? { x: s.x - 10, z: s.z + 12, heading: 0 } : this.city.spots.safehouseCar;
    const starter = this.vehicles.spawn(mode === 'new' ? 'sedan' : 'sports', carSpot.x, carSpot.z, carSpot.heading || 0, { color: mode === 'new' ? 0x4b6584 : 0x1e5aa8 });
    starter.keep = true;
    if (mode === 'new') this.env.time = 17.2;
    this.state = 'playing';
    this.paused = false;
    for (let i = 0; i < 70; i++) { this.peds.spawnTimer = 0; this.peds.populate(0.1); }
    this.input.requestLock();
    this.hud.notify('Welcome to <b>Port Solana</b>. Yellow markers on the map are story missions, blue ones are side jobs.', 'mission', 8);
    this.hud.help('<kbd>WASD</kbd> move · <kbd>Shift</kbd> sprint · <kbd>F</kbd> enter vehicles · <kbd>RMB</kbd>/<kbd>LMB</kbd> aim and fire · <kbd>Tab</kbd> weapon wheel · <kbd>Esc</kbd> map & menu', 12);
    if (mode === 'new') {
      this.hud.subtitle('', 'Port Solana. Six years later.', 4);
      setTimeout(() => this.hud.subtitle('Marco', 'Same palm trees. Same sirens. Dez\'s garage should be right here.', 5), 4200);
    }
    this.events.emit('gameStarted', mode);
  }

  onUnlock() {
    if (this.state !== 'playing') return;
    if (this.menus.shopOpen || this.hud.chatOpen) return;
    this.pause();
  }
  pause(tab) {
    if (this.paused && this.menus.pauseOpen) return;
    this.paused = true;
    this.input.exitLock();
    this.menus.openPause(tab);
    this.audio.ui('tick');
  }
  resume() {
    this.menus.closePause();
    this.paused = false;
    this.input.requestLock();
  }

  onKey(e) {
    if (this.state !== 'playing') return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    if (e.code === 'F5' || e.code === 'F3') e.preventDefault();
    if (e.code === 'Escape') {
      if (this.menus.shopOpen) this.menus.closeShop();
      else if (this.menus.pauseOpen) this.resume();
      return;
    }
    if (this.paused) { if (e.code === 'KeyM' && this.menus.pauseOpen) this.resume(); return; }
    if (e.code === 'KeyM' || e.code === 'KeyP') this.pause('map');
    if (e.code === 'F3') this.settings.set('showFps', !this.settings.get('showFps'));
    if (e.code === 'F5') { this.missions.save(); this.hud.notify('Game saved.', 'money', 2); }
    if (e.code === 'KeyT' && this.net.connected) { e.preventDefault(); this.hud.openChat(); }
    if (e.code === 'KeyV') this.cameraCtl.cycleMode();
    if (e.code === 'KeyE') this.interact();
  }

  interact() {
    const pl = this.player, hud = this.hud;
    if (!hud.interact && this.interactions.pressE()) return;
    switch (hud.interact) {
      case 'shop': this.menus.openShop(); break;
      case 'save':
        this.missions.save();
        pl.health = pl.maxHealth;
        this.env.time = (this.env.time + 6) % 24;
        hud.banner('GAME SAVED', `You rested for six hours. It is ${this.env.hourString()}.`, 'pass', 3);
        this.audio.ui('confirm');
        break;
      case 'heal':
        if (pl.money >= 200) { pl.money -= 200; hud.moneyDelta(-200); pl.health = pl.maxHealth; this.audio.pickup(); }
        break;
      case 'respray': {
        const v = pl.vehicle;
        const cost = this.police.level > 0 ? 1000 : 300;
        if (!v || pl.money < cost) { hud.notify('Not enough cash.', 'warn', 2); break; }
        if (this.police.level > 0 && this.police.seen) { hud.notify('Not while the cops can see you!', 'warn', 2); break; }
        pl.money -= cost; hud.moneyDelta(-cost);
        v.health = 1000; v.burn = 0;
        const col = pick(v.type.colors.concat([0x2c3e50, 0x8e44ad, 0x16a085, 0xd35400, 0xbdc3c7]));
        if (v.model.bodyMesh) v.model.bodyMesh.material = paint(col);
        v.color = col;
        if (this.police.level > 0) { this.police.setLevel(0); hud.notify('New paint. The cops lost your description.', 'money', 3); }
        else hud.notify('Vehicle repaired and resprayed.', 'money', 3);
        this.audio.cash();
        break;
      }
    }
  }

  onDeath(kind) {
    this.deathT = 5;
    this.deathKind = kind;
    this.timeScaleTarget = 0.35;
    if (kind === 'dead') this.hud.banner('FLATLINED', 'Medical bills: up to $1,000', 'dead', 5);
    else this.hud.banner('ARRESTED', 'Fines: up to $1,500. Weapons confiscated.', 'busted', 5);
    this.audio.missionFail();
  }
  respawn() {
    const pl = this.player;
    this.timeScaleTarget = 1;
    this.police.clearAll();
    if (this.deathKind === 'dead') {
      const fee = Math.min(pl.money, 1000);
      pl.money -= fee;
      const s = this.city.spots.hospital;
      pl.respawn(s.x, s.z, 0);
    } else {
      const fee = Math.min(pl.money, 1500);
      pl.money -= fee;
      for (const [id, w] of Object.entries(pl.weapons)) if (id !== 'fists' && id !== 'pistol') { w.ammo = 0; w.clip = 0; w.owned = false; }
      pl.current = 'pistol';
      const s = this.city.spots.police;
      pl.respawn(s.x, s.z, 0);
    }
    pl.armor = 0;
    this.cameraCtl.yaw = 0;
  }

  // ------------------------------------------------------------- loop
  loop() {
    try { this.frameStep(); }
    catch (e) {
      this.loopErrors = (this.loopErrors || 0) + 1;
      if (this.loopErrors < 5) console.error('Frame error:', e);
      if (this.loopErrors === 1 && this.hud) this.hud.notify('A game error was recovered from. Details are in the browser console.', 'warn', 5);
      this.input.endFrame();
    }
  }

  frameStep() {
    const rdt = Math.min(0.05, this.clock.getDelta());
    this.timeScale = damp(this.timeScale, this.timeScaleTarget, 8, rdt);
    const dt = rdt * this.timeScale;
    const cam = this.gfx.camera;
    if (this.state === 'title') {
      const t = performance.now() * 0.00004;
      cam.position.set(192 + Math.cos(t) * 520, 170, 96 + Math.sin(t) * 520);
      cam.lookAt(192, 50, 96);
      this.env.update(rdt * 0.02);
      this.fx.update(rdt);
      for (const a of this.city.animated) a.update(rdt, performance.now() / 1000);
    } else if (this.state === 'playing' && !this.paused) {
      this.time += dt;
      this.frame++;
      this.hud.updateWheel(rdt);
      this.interactions.update(dt);
      this.interiors.update();
      this.player.update(dt);
      this.traffic.update(dt);
      this.police.update(dt);
      this.vehicles.update(dt);
      this.peds.update(dt);
      this.combat.update(dt);
      this.base.update(dt);
      this.riverTraffic.update(dt);
      this.missions.update(dt);
      this.net.update(dt);
      this.env.update(dt);
      this.fx.update(dt);
      const pp = this.player.position;
      this.city.updateSignals(this.time, pp.x, pp.z);
      for (const a of this.city.animated) a.update(dt, this.time);
      this.cameraCtl.update(rdt);
      this.audio.update(rdt);
      this.hud.update(dt, rdt);
      if (this.deathT > 0) {
        this.deathT -= rdt;
        if (this.deathT <= 0) this.respawn();
      }
      // keep the player inside the world
      const lim = 1460;
      if (!this.player.vehicle) { pp.x = clamp(pp.x, -lim, lim); pp.z = clamp(pp.z, -lim, lim); }
    } else if (this.paused) {
      this.audio.update(rdt);
    }
    this.fx.setScale(innerHeight);
    this.city.updateVisibility(cam.position, this.settings.get('viewDistance'));
    this.gfx.updateFx(this, this.paused ? 0 : rdt);
    this.gfx.render();
    this.input.endFrame();
  }
}

const game = new Game();
game.init().catch((e) => {
  console.error(e);
  const m = document.querySelector('#loading .msg');
  if (m) m.textContent = 'Failed to start: ' + e.message + ' (WebGL 2 is required)';
});

export { rand };
