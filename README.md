# Port Solana

An original open-world action game that runs in the browser. Port Solana is a sun-bleached coastal city with a glass-tower downtown, an industrial east side, beach towns, a freeway, an airport and hills crowned by a giant white sign. You drive it, fly over it, shoot your way through it, and work your way up through a story about one last score.

Every building, car, character, texture and sound is generated in code. No downloaded assets. No paid APIs.

---

## Quick start

You need **Node.js 18 or newer** and a desktop browser with WebGL 2 (Chrome, Edge or Firefox).

```bash
cd gtagame
npm start
```

Open **http://localhost:3000** and click *New story*.

`npm start` serves the game and the multiplayer server on one port. Three.js loads from the jsDelivr CDN, so there is nothing to install. Want to play offline? Run `npm install` once and the server switches to the local copy automatically.

### No Node? Double-click instead

`dist/index.html` is a single-file build of the whole game. Open it straight from disk and it plays (online sessions need the server). Rebuild it after code changes with `npm run build`.

---

## Controls

| On foot | | Driving | |
|---|---|---|---|
| Move | W A S D | Throttle / brake & reverse | W / S |
| Look | Mouse | Steer | A / D |
| Sprint | Shift | Handbrake (drift) | Space |
| Jump | Space | Horn · lights · siren | H · L · G |
| Crouch / walk toggle | C / X | Radio station | . (period) |
| Aim / fire | Right / left mouse | Drive-by | Right + left mouse |
| Reload | R | Enter / exit | F |
| Weapon wheel | Hold Tab | Camera (near / far / hood) | V |
| Interact (shop, save, repair) | E | | |

**Helicopter:** Shift climb · Space descend · W/S pitch · A/D strafe · Q/E turn
**Plane:** Shift / Space throttle · W/S pitch · A/D roll · Q/E rudder
**General:** Esc pause menu · M map · T chat (online) · F3 FPS counter · F5 quick save

---

## What's in the game

**The city.** A 20 × 20 grid of procedural blocks across eight districts. Meridian has downtown glass towers up to 280 m tall. Ironworks has warehouses, tanks and container yards. Palmetto Heights and Rosewood have gabled houses with driveways, Sunvale is suburbs, Canyon Crest has mansions with pools, and Coral Bay is the beachfront. A three-lane freeway crosses the city both ways. You can drive up all three levels of a parking garage. The pier has a turning Ferris wheel. Port Solana International has a runway, terminal, tower and hangars. There's a hospital and a police station with helipads on the roof, plus three gas stations, a mall, a bank and an observatory. A winding canyon road climbs to the SOLANA sign. The ocean is animated, with foam along the shore.

**Atmosphere.** A physically based sky runs a full day/night cycle, one game hour per real minute, and the sun sets over the ocean. Shadows follow the player. After dark, building windows light up one by one, streetlights cast pools of light and headlights come on. Weather shifts between clear, cloudy, fog, rain and thunderstorms, and wet roads turn reflective. On top sit bloom, colour grading, a vignette and MSAA or FXAA anti-aliasing.

**Player.** Walk, jog, sprint until your stamina runs out, crouch, jump, swim and fall. A blended procedural animation rig drives every movement. Cars and explosions knock you down. You can carjack drivers. On a motorcycle your character visibly rides the bike.

**Vehicles.** Fourteen models: sports, super, sedan, SUV, van, truck, bus, motorcycle, police, taxi, prop plane, jet and two helicopters. Each handles differently: engine curve, braking, slip-based grip, handbrake drifts, suspension pitch and roll, jumps and hard landings. Crashes dent the bodywork, then come smoke, fire and finally explosions. Tyres leave skid marks and smoke, brake lights work, and the speedometer shows gear and RPM. Planes stall. Helicopters can land on rooftops.

**A living city.** Traffic follows its lanes, stops at signals, takes curved turns, changes lanes, queues behind slow cars and honks at you. Pedestrians walk the sidewalks, wait for the crossing lights and lounge on the beach. They dodge your car, scream, flee or cower at gunfire, and get back up after a hit. Density changes by district. Pooling and level-of-detail keep a hundred-plus agents cheap.

**Police.** One to five wanted stars. A crime needs a witness: officers see it directly, and civilians phone it in a couple of seconds later. Patrol cars come first. Tactical SUVs follow, then officers on foot who try to arrest you at one star. At three stars a helicopter arrives with a searchlight at night, and roadblocks go up. From four stars a marksman fires from the helicopter. To escape, break line of sight, get outside the blue search circle and wait it out. A respray at Torque & Chrome also wipes your description.

**Combat.** Seven fictional weapons: fists, P9 pistol, Viper SMG, Breacher 12 shotgun, Carbine R4, Longshot .50 sniper with scope, and frag grenades. Bullets are real projectiles with tracers and spread. Headshots, ammo and reloads all count, and a radial wheel switches weapons. Armed police and gang members strafe and shoot back. Downed enemies drop cash and ammo. The Arms Depot sells guns, ammo and body armour.

**Story and side content.** Eight story missions come from three mission-givers: Dez, Lena Vasquez and Detective Hale. Three side jobs sit alongside them: a street race against AI drivers, taxi fares and a bounty hunt. Each mission has a start marker, objectives, checkpoints and a GPS route, with timers and fail conditions where they fit. You get a reward and a completion screen, or a failure screen with a retry. Random events fire between missions: a purse snatcher, a stranded motorist. Thirteen hidden packages are scattered around, some on rooftops. Progress auto-saves in the browser, and the safehouse lets you save and rest.

**Interface.** The rotating minimap shows your route, blips, police and the search area. Around it are health, armour and stamina bars, wanted stars, an animated money counter and ammo. District names appear as you enter them. In vehicles you get a speedometer with gear and RPM, or altitude for aircraft. Contextual prompts, subtitles and notifications fill in the rest. The pause menu adds a full map where a click sets a waypoint, a mission log, a character sheet with stats, the full settings screen and a controls page.

**Audio.** Everything is synthesised with the Web Audio API: an engine note for each vehicle class, tyre squeal, sirens, gunshots with distant echoes, explosions, impacts, footsteps and voices. Ambience covers the city hum, waves, birds, crickets, rain and thunder. Two generative radio stations play in cars: Neon FM (synthwave) and Coastline Lo-Fi.

**Multiplayer.** Join a named session from the title screen or the pause menu. Everyone in the session sees each other's characters and vehicles, smoothly interpolated with name tags. Time of day and weather are shared. Gunfire replicates, PvP hits land, and there's text chat on T. The server is a zero-dependency Node WebSocket relay with up to 16 players per session.

---

## Project layout

```
client/
  index.html  style.css
  src/
    main.js          bootstrap + main loop
    engine/          renderer & post-FX, input, settings, physics, spatial hashing, particles, math
    world/           layout, procedural city, textures, materials, props, terrain & ocean,
                     landmarks, sky / weather / day-night, road graph
    player/          humanoid rig & animation layers, player controller, camera
    vehicles/        catalogue, procedural models, car / bike / plane / heli physics, manager
    ai/              traffic, pedestrians, police, AI driver
    combat/          weapons, projectiles, explosions, pickups
    missions/        mission framework, story + side missions, events, packages
    ui/              HUD, minimap & full map, menus
    audio/           synthesised sound + generative radio
    multiplayer/     WebSocket client, remote players
server/
  server.js          static file server + WebSocket handshake and framing
  sessions.js        rooms, identity, 15 Hz snapshots, chat, hits
tools/
  bundle.js          builds dist/index.html
  check.js           syntax-checks every source file
dist/index.html      prebuilt single-file game
```

## Design notes

**Physics.** The brief suggested Cannon.js or Rapier, but I wrote a purpose-built arcade solver instead. Cars use a bicycle model with slip-damped lateral grip and spring-damped suspension. Static collision is circle-against-box, checked against a spatial hash of about 13,000 colliders, and car-to-car hits use impulses. That keeps a hundred-plus AI agents cheap and makes handling easy to tune per vehicle. Ramps, decks, the pier and rooftops are height surfaces, which is how cars climb the garage and helicopters land on roofs.

**Rendering cost.** The city is split into 25 chunks. Each chunk merges its buildings into one mesh per material, and the wall UVs are in world metres so window grids never stretch. Props draw as instanced meshes. Chunks, small details and props cull by distance. Pedestrians render with one InstancedMesh per body part, so up to 240 animated people cost 16 draw calls. Cars hide their small parts beyond 110 m.

**Missions** are generator functions that read top to bottom: `yield* m.reach(...)`, `yield* m.say(...)`, `m.failIf(...)`. Adding a new one takes a screenful of code. See `client/src/missions/Missions.js`.

## Testing

`npm run check` syntax-checks every file. During development the complete game loop also ran headless against a stand-in renderer. That covered world generation, driving, aircraft, swimming, and police pursuits through to death and respawn. It also included automated playthroughs of all eleven missions. The custom shaders and the post-processing chain were compiled and rendered on a real GPU.

## Credits

Original code, city, characters, story and synthesised audio. Rendering by [Three.js](https://threejs.org) (MIT).

## New: interaction, interiors, river
- **E** near a person talks to them (directions, tips, shops, hot dogs). Number keys pick options, Esc closes.
- **E** at a facade door enters a building (shops, cafes, bars, hospital, police, bank, hotel, houses). Stand on the exit mat and press E to leave.
- **Ladders** on mid-rise buildings: E at the base, W/S to climb, Space to let go.
- **Hide** in dumpsters and closets (E). Police lose you if you stay hidden; a cop walking right past will find you.
- **River** crosses the city with bridges, docks and drivable boats.

## Robberies
Gas stations (Fuel & Go), jewelers and casinos are enterable. Equip a gun, talk to the cashier and choose the hold-up option. Stay inside until the bag fills. Payouts and heat: gas $400-1.1k (2 stars), jewelry $2.8k-6.5k (3 stars), casino $9k-18k (4 stars). Each place can be robbed once every 10 minutes.

## Rooftop escape
The hospital and the Vasquez Holdings tower have a helicopter on the roof. Walk into the building, use the elevator at the back of the lobby (E), and climb into the chopper. An elevator hut on the roof takes you back down.
