// Multiplayer session management: rooms, player identity, state relay.
// The server is a lightweight relay with authority over identity, room
// membership, world time and weather. Movement is client-authoritative and
// rebroadcast as 15 Hz snapshots.

const MAX_PER_ROOM = 16;
const WEATHERS = ['clear', 'clear', 'cloudy', 'rain', 'fog', 'storm'];

let nextId = 1;

function sanitizeName(n) {
  return String(n || 'Player').replace(/[^\w \-.]/g, '').trim().slice(0, 16) || 'Player';
}

class Room {
  constructor(name) {
    this.name = name;
    this.players = new Map();
    this.timeOfDay = 17.5;
    this.weather = 'clear';
    this.weatherTimer = 240;
    this.created = Date.now();
  }
  broadcast(obj, exceptId) {
    const msg = JSON.stringify(obj);
    for (const p of this.players.values()) if (p.id !== exceptId) p.ws.send(msg);
  }
  tick(dt) {
    this.timeOfDay = (this.timeOfDay + dt / 60) % 24; // 1 game hour per real minute
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.weather = WEATHERS[Math.floor(Math.random() * WEATHERS.length)];
      this.weatherTimer = 180 + Math.random() * 240;
    }
    const players = [];
    for (const p of this.players.values()) if (p.state) players.push({ id: p.id, s: p.state });
    this.broadcast({ t: 'snap', tod: this.timeOfDay, weather: this.weather, players });
  }
}

export class SessionManager {
  constructor() {
    this.rooms = new Map();
    this.last = Date.now();
  }
  list() {
    return [...this.rooms.values()].map((r) => ({ name: r.name, count: r.players.size, max: MAX_PER_ROOM }));
  }
  room(name) {
    name = sanitizeName(name || 'public').toLowerCase();
    if (!this.rooms.has(name)) this.rooms.set(name, new Room(name));
    return this.rooms.get(name);
  }
  connect(ws) {
    const client = { id: nextId++, ws, name: 'Player', color: '#ffffff', room: null, state: null, lastSeen: Date.now() };
    ws.onmessage = (text) => {
      let m;
      try { m = JSON.parse(text); } catch { return; }
      client.lastSeen = Date.now();
      this.handle(client, m);
    };
    ws.onclose = () => this.leave(client);
  }
  handle(c, m) {
    switch (m.t) {
      case 'hello': {
        const room = this.room(m.room);
        if (room.players.size >= MAX_PER_ROOM) {
          c.ws.send(JSON.stringify({ t: 'error', msg: 'Session is full' }));
          return;
        }
        if (c.room) this.leave(c, true);
        c.name = sanitizeName(m.name);
        c.color = /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#ffffff';
        c.room = room;
        room.players.set(c.id, c);
        c.ws.send(JSON.stringify({
          t: 'welcome', id: c.id, room: room.name, tod: room.timeOfDay, weather: room.weather,
          players: [...room.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color })),
        }));
        room.broadcast({ t: 'join', p: { id: c.id, name: c.name, color: c.color } }, c.id);
        console.log(`[mp] ${c.name} (#${c.id}) joined "${room.name}" (${room.players.size})`);
        break;
      }
      case 'state':
        if (c.room && m.s && typeof m.s === 'object') c.state = m.s;
        break;
      case 'chat':
        if (c.room) c.room.broadcast({ t: 'chat', id: c.id, name: c.name, msg: String(m.msg || '').slice(0, 140) });
        break;
      case 'shot':
        if (c.room) c.room.broadcast({ t: 'shot', id: c.id, a: m.a, b: m.b }, c.id);
        break;
      case 'hit':
        if (c.room) {
          const target = c.room.players.get(m.target);
          if (target) target.ws.send(JSON.stringify({ t: 'hit', from: c.id, dmg: Math.min(100, Number(m.dmg) || 0) }));
        }
        break;
      case 'list':
        c.ws.send(JSON.stringify({ t: 'rooms', rooms: this.list() }));
        break;
      case 'ping':
        c.ws.send(JSON.stringify({ t: 'pong', at: m.at }));
        break;
    }
  }
  leave(c, silent) {
    const room = c.room;
    if (!room) return;
    room.players.delete(c.id);
    room.broadcast({ t: 'leave', id: c.id });
    if (!silent) console.log(`[mp] ${c.name} (#${c.id}) left "${room.name}"`);
    if (room.players.size === 0) this.rooms.delete(room.name);
    c.room = null;
  }
  tick() {
    const now = Date.now();
    const dt = (now - this.last) / 1000;
    this.last = now;
    for (const room of this.rooms.values()) {
      for (const p of room.players.values()) {
        if (now - p.lastSeen > 20000) { p.ws.close(); this.leave(p); }
      }
      room.tick(dt);
    }
  }
}
