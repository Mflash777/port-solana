// Fictional arcade weapon catalogue.

export const WEAPONS = [
  { id: 'fists', name: 'Fists', icon: 'FST', melee: true, dmg: 14, rate: 0.45, range: 1.8 },
  { id: 'pistol', name: 'P9 Pistol', icon: 'P9', dmg: 32, rate: 0.2, clip: 12, spread: 0.012, speed: 360, sound: 'pistol', price: 500, ammoPrice: 60, ammoPack: 36, hold: 'pistol' },
  { id: 'smg', name: 'Viper SMG', icon: 'VSM', dmg: 20, rate: 0.075, clip: 30, spread: 0.034, speed: 340, auto: true, sound: 'smg', price: 2500, ammoPrice: 120, ammoPack: 90, hold: 'pistol' },
  { id: 'shotgun', name: 'Breacher 12', icon: 'B12', dmg: 15, pellets: 8, rate: 0.85, clip: 6, spread: 0.075, speed: 300, sound: 'shotgun', price: 3500, ammoPrice: 100, ammoPack: 24, hold: 'rifle' },
  { id: 'rifle', name: 'Carbine R4', icon: 'R4', dmg: 34, rate: 0.11, clip: 30, spread: 0.016, speed: 420, auto: true, sound: 'rifle', price: 6000, ammoPrice: 150, ammoPack: 90, hold: 'rifle' },
  { id: 'sniper', name: 'Longshot .50', icon: 'L50', dmg: 190, rate: 1.2, clip: 5, spread: 0.0015, speed: 700, sound: 'sniper', zoom: true, price: 9000, ammoPrice: 220, ammoPack: 15, hold: 'rifle' },
  { id: 'grenade', name: 'Frag Grenade', icon: 'GRN', throwable: true, dmg: 0, rate: 0.9, clip: 1, price: 400, ammoPrice: 400, ammoPack: 5, hold: 'none' },
];
export const WEAPON_BY_ID = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));
