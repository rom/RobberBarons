// The forty levels. Each level names a mission type, a place, a time of day
// and the enemy mix; world.js turns this into arenas, waves and objectives.

export const TOWNS = ['Dusty Gulch', 'Tumbleweed Flats', 'Coyote Creek', 'Cactus Junction', 'Gold Gulch', 'Fort Ridiculous',
  'Rattlesnake Ridge', 'Buzzard Bluff', 'Grizzly Pass', 'Pickle Springs', 'Last Chance', 'Boot Hill', 'Sundown'];

// mission -> theme (backdrop), objective, default enemy pool
export const MISSIONS = {
  saloon:     { theme: 'saloon', objective: 'register', pool: ['bartender', 'brawler', 'deputy', 'thug'], civ: ['pianist', 'lady', 'townsfolk'] },
  store:      { theme: 'store', objective: 'register', pool: ['shopkeeper', 'deputy', 'brawler'], civ: ['lady', 'townsfolk'] },
  undertaker: { theme: 'undertaker', objective: 'coffins', pool: ['undertaker', 'mourner', 'deputy'], civ: [] },
  bank:       { theme: 'bank', objective: 'vault', pool: ['bankguard', 'deputy', 'rifleman'], civ: ['banker'] },
  station:    { theme: 'station', objective: 'safe', pool: ['guard', 'conductor', 'deputy'], civ: ['townsfolk', 'lady'] },
  train:      { theme: 'train', objective: 'express', pool: ['guard', 'conductor', 'messenger'], civ: [] },
  stagecoach: { theme: 'desert', objective: 'stagecoach', pool: ['messenger', 'deputy', 'rifleman'], civ: [] },
  mine:       { theme: 'mountains', objective: 'gold', pool: ['miner', 'dynaminer'], civ: [] },
  posse:      { theme: 'town', objective: 'survive', pool: ['deputy', 'rifleman', 'posseShotgun'], civ: ['townsfolk', 'lady'] },
  cavalry:    { theme: 'fort', objective: 'survive', pool: ['soldier', 'grenadier', 'drummer', 'cannon'], civ: [] },
  wild:       { theme: 'mountains', objective: 'survive', pool: ['wolf', 'wolfDark', 'bear', 'bearBlack'], civ: [] },
  rustle:     { theme: 'desert', objective: 'herd', pool: ['rifleman', 'deputy', 'wolf'], civ: [] },
  gang:       { theme: 'desert', objective: 'rival', pool: ['thug', 'thugBrute'], civ: [] },
  boss:       { theme: 'town', objective: 'boss', pool: [], civ: [] },
};

// L = level, m = mission, town index, tod, extra
const RAW = [
  [1, 'saloon', 0, 'day'], [2, 'store', 0, 'day'], [3, 'stagecoach', 0, 'day'], [4, 'posse', 0, 'sunset'],
  [5, 'undertaker', 1, 'day'], [6, 'rustle', 1, 'dawn', { herd: 'horse' }], [7, 'bank', 1, 'day'], [8, 'wild', 2, 'night', { pool: ['wolf', 'wolfDark'] }],
  [9, 'gang', 2, 'sunset', { rival: 0 }], [10, 'boss', 0, 'day', { boss: 'buford', theme: 'town' }],
  [11, 'station', 3, 'day'], [12, 'train', 3, 'day'], [13, 'mine', 4, 'day'], [14, 'saloon', 3, 'night'],
  [15, 'cavalry', 5, 'dawn'], [16, 'rustle', 3, 'day', { herd: 'cow' }], [17, 'store', 6, 'sunset'], [18, 'undertaker', 6, 'night'],
  [19, 'gang', 6, 'day', { rival: 1 }], [20, 'boss', 5, 'sunset', { boss: 'fussbottom', theme: 'fort' }],
  [21, 'bank', 7, 'day'], [22, 'wild', 8, 'day', { pool: ['bear', 'bearBlack', 'wolf'] }], [23, 'stagecoach', 7, 'sunset'], [24, 'mine', 4, 'dawn'],
  [25, 'posse', 7, 'night'], [26, 'train', 9, 'night'], [27, 'cavalry', 8, 'day', { theme: 'mountains' }], [28, 'station', 9, 'sunset'],
  [29, 'gang', 9, 'night', { rival: 2 }], [30, 'boss', 8, 'day', { boss: 'grizzelda', theme: 'mountains' }],
  [31, 'saloon', 10, 'sunset'], [32, 'bank', 10, 'night'], [33, 'undertaker', 11, 'night'], [34, 'rustle', 10, 'sunset', { herd: 'mixed' }],
  [35, 'posse', 12, 'day', { pool: ['deputy', 'rifleman', 'posseShotgun', 'soldier'] }], [36, 'train', 12, 'sunset'], [37, 'mine', 12, 'night'],
  [38, 'stagecoach', 12, 'dawn'], [39, 'gang', 12, 'sunset', { rival: 3, allRivals: true }],
  [40, 'boss', 12, 'night', { boss: 'moneybags', theme: 'town' }],
];

export const LEVELS = RAW.map(([n, mission, town, tod, extra = {}]) => {
  const m = MISSIONS[mission];
  const tier = Math.floor((n - 1) / 10); // 0..3
  return {
    n, mission, town: TOWNS[town], tod: m.theme === 'saloon' || m.theme === 'bank' || m.theme === 'store' || m.theme === 'undertaker' ? 'interior' : tod,
    outdoorTod: tod,
    theme: extra.theme || m.theme,
    objective: m.objective,
    pool: extra.pool || m.pool,
    civ: m.civ,
    herd: extra.herd,
    rival: extra.rival,
    allRivals: !!extra.allRivals,
    boss: extra.boss || null,
    tier,
    arenas: mission === 'boss' ? 2 : 3 + Math.min(2, Math.floor(n / 12)),
    waveSize: 2 + Math.floor(n / 9),
    hpScale: 1 + n * 0.035,
    music: mission,
    duel: mission === 'gang' || mission === 'boss',
  };
});

export function levelInfo(n) { return LEVELS[Math.max(0, Math.min(39, n - 1))]; }
