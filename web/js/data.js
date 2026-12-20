// Game data: playable leaders, gang members, enemy types, bosses and
// difficulty settings.

export const DIFFICULTIES = {
  supereasy: { hp: 0.45, dmg: 0.35, acc: 0.45, count: 0.6, react: 1.8, score: 0.5, lives: 6, aimTime: 1.7, loot: 1.3 },
  easy:      { hp: 0.7,  dmg: 0.6,  acc: 0.65, count: 0.8, react: 1.35, score: 0.75, lives: 4, aimTime: 1.35, loot: 1.15 },
  normal:    { hp: 1,    dmg: 1,    acc: 0.85, count: 1,   react: 1,    score: 1,   lives: 3, aimTime: 1, loot: 1 },
  hard:      { hp: 1.35, dmg: 1.35, acc: 0.95, count: 1.25, react: 0.8, score: 1.5, lives: 3, aimTime: 0.8, loot: 0.95 },
  superhard: { hp: 1.7,  dmg: 1.75, acc: 1.05, count: 1.5, react: 0.65, score: 2,   lives: 2, aimTime: 0.65, loot: 0.9 },
  insane:    { hp: 2.2,  dmg: 2.4,  acc: 1.2,  count: 1.8, react: 0.5,  score: 3,   lives: 1, aimTime: 0.5, loot: 0.85 },
};
export const DIFFICULTY_ORDER = ['supereasy', 'easy', 'normal', 'hard', 'superhard', 'insane'];

// Playable crime lords --------------------------------------------------------
export const LEADERS = {
  jack: {
    name: 'Black Jack Bandito', weapon: 'revolver',
    look: { hat: 'stetson', hatColor: '#232021', hatBand: '#b8282a', coat: '#3d2f2a', coatLen: 1.05, shirt: '#c9b99a', vest: '#5a2420',
      bandana: '#b8282a', facial: 'handlebar', hair: '#2a1a10', stubble: true, chaps: '#6b4126', pants: '#3a3f4a', goldTooth: true, boots: '#2a1a10' },
    perk: 'aim',
  },
  kate: {
    name: 'Calamity Kate', weapon: 'revolver',
    look: { female: true, hat: 'stetson', hatColor: '#6b3a8c', hatBand: '#f2cf5a', hairStyle: 'ponytail', hair: '#b5521f', shirt: '#efe1c4',
      vest: '#7a3d2a', pants: '#3c4a63', lips: '#c2384a', bandana: '#6b3a8c', chaps: '#8a5a32', boots: '#5a2a17', girth: 0.92 },
    perk: 'speed',
  },
  pancho: {
    name: 'Señor Sombrero', weapon: 'revolver',
    look: { hat: 'sombrero', hatColor: '#d6a64a', hatBand: '#3a6b2c', poncho: '#b83b2e', facial: 'walrus', hair: '#1a1410', shirt: '#efe7d6',
      pants: '#5a4030', belly: 0.5, girth: 1.12, skin: '#c98d62', boots: '#3a2414' },
    perk: 'tough',
  },
  dandy: {
    name: 'Dandy Dan Dollarsworth', weapon: 'revolver',
    look: { hat: 'tophat', hatColor: '#1b1b22', hatBand: '#8a1d3a', vest: '#6b1d2a', shirt: '#f2efe6', coat: '#24283a', coatLen: 0.8, monocle: true,
      facial: 'mustache', hair: '#c9a66b', pants: '#4a4a58', boots: '#151515', scarf: '#f2efe6', height: 1.05 },
    perk: 'loot',
  },
};

// Gang members who join along the way ------------------------------------------------
export const GANG = [
  { id: 'slim', name: 'Slim Jim Spindleshanks', joins: 1, weapon: 'rifle',
    look: { hat: 'bowler', hatColor: '#4a3a2a', height: 1.15, girth: 0.82, shirt: '#8aa0b8', vest: '#3a3a3a', facial: 'none', stubble: true,
      bandana: '#2a6aa8', mask: true, hair: '#6a4a2a', pants: '#5a4a3a', nose: 1.2 } },
  { id: 'dolores', name: 'Dynamite Dolores', joins: 6, weapon: 'shotgun',
    look: { female: true, hat: 'stetson', hatColor: '#9a2a2a', hatBand: '#1a1a1a', hairStyle: 'braid', hair: '#1a1410', shirt: '#d9c9a8',
      skirt: '#3a5a3a', dynabelt: true, lips: '#a02c3c', bandana: '#d9b44a', skin: '#c98d62', boots: '#2a1a10' } },
  { id: 'mumbles', name: 'Mumbling Pete', joins: 16, weapon: 'revolver',
    look: { hat: 'coonskin', hatColor: '#7a5030', height: 0.85, girth: 1.3, belly: 0.9, shirt: '#a0482c', shirtPattern: 'plaid',
      suspenders: '#3a2414', facial: 'bigbeard', hair: '#9a5a2a', bandana: '#3a3a3a', pants: '#4a5a3a' } },
];

// Enemy archetypes ------------------------------------------------------------------
// ai: gunner | melee | thrower | animal | civilian | cannon
export const ENEMIES = {
  deputy: { hp: 45, speed: 70, ai: 'gunner', weapon: 'revolver', dmg: 9, range: 330, rate: 1.6, score: 100, cash: [5, 25],
    look: { hat: 'stetson', hatColor: '#8a6a44', badge: true, vest: '#5a4a3a', shirt: '#d9cfb8', facial: 'mustache', pants: '#4c5a6e' } },
  rifleman: { hp: 55, speed: 55, ai: 'gunner', weapon: 'rifle', dmg: 14, range: 460, rate: 2.2, score: 140, cash: [5, 30],
    look: { hat: 'stetson', hatColor: '#c9b28a', badge: true, coat: '#6a5a44', coatLen: 0.9, facial: 'beard', hair: '#6a4a2a' } },
  posseShotgun: { hp: 70, speed: 60, ai: 'gunner', weapon: 'shotgun', dmg: 7, pellets: 3, range: 220, rate: 2.0, score: 160, cash: [10, 35],
    look: { hat: 'derby', hatColor: '#3a2a1a', badge: true, vest: '#2a2a2a', shirt: '#b8c4cc', belly: 0.6, girth: 1.15, facial: 'muttonchops' } },
  soldier: { hp: 50, speed: 55, ai: 'gunner', weapon: 'musket', dmg: 16, range: 520, rate: 3.0, score: 150, cash: [0, 20], volley: true,
    look: { hat: 'tricorne', hatColor: '#1b1b22', coat: '#b3202a', military: true, coatLen: 0, pants: '#efe9d9', boots: '#151515', hair: '#e6e1d6', hairStyle: 'ponytail', glove: '#f5f1e6' } },
  grenadier: { hp: 75, speed: 50, ai: 'melee', weapon: 'musket', dmg: 18, range: 60, rate: 1.4, score: 170, cash: [0, 25], charge: true,
    look: { hat: 'tricorne', hatColor: '#1b1b22', coat: '#1e3c8c', military: true, coatLen: 0, pants: '#efe9d9', boots: '#151515', facial: 'walrus', belly: 0.4, girth: 1.15, glove: '#f5f1e6' } },
  drummer: { hp: 30, speed: 60, ai: 'civilian', weapon: 'none', dmg: 0, score: 80, cash: [0, 10], buff: true,
    look: { hat: 'tricorne', hatColor: '#1b1b22', coat: '#b3202a', military: true, coatLen: 0, pants: '#efe9d9', height: 0.8, headSize: 1.08, boots: '#151515' } },
  cannon: { hp: 120, speed: 0, ai: 'cannon', weapon: 'none', dmg: 30, range: 700, rate: 4.5, score: 300, cash: [0, 0], prop: 'cannon' },
  guard: { hp: 55, speed: 60, ai: 'gunner', weapon: 'shotgun', dmg: 8, pellets: 3, range: 240, rate: 2.1, score: 140, cash: [10, 40],
    look: { hat: 'kepi', hatColor: '#24345a', coat: '#24345a', coatLen: 0.7, shirt: '#efe7d6', buckle: '#c0c6cc', facial: 'mustache', pants: '#24345a' } },
  conductor: { hp: 40, speed: 75, ai: 'thrower', weapon: 'none', throws: 'bottle', dmg: 8, range: 260, rate: 1.8, score: 120, cash: [10, 30],
    look: { hat: 'cap', hatColor: '#1a1a2a', hatBand: '#d9b44a', vest: '#1a1a2a', shirt: '#efe7d6', facial: 'walrus', hair: '#bbbbbb', belly: 0.7, girth: 1.1, holster: false } },
  bankguard: { hp: 60, speed: 60, ai: 'gunner', weapon: 'revolver', dmg: 11, range: 330, rate: 1.4, score: 150, cash: [15, 45],
    look: { hat: 'cap', hatColor: '#4a4a52', hatBand: '#d9b44a', coat: '#5a5a62', coatLen: 0.6, buckle: '#d9b44a', facial: 'mustache', pants: '#4a4a52' } },
  banker: { hp: 25, speed: 80, ai: 'civilian', weapon: 'none', score: 50, cash: [60, 140],
    look: { hat: 'bowler', hatColor: '#1a1a1a', vest: '#4a4a4a', shirt: '#f2efe6', monocle: true, belly: 1, girth: 1.25, hairStyle: 'bald', facial: 'muttonchops', holster: false } },
  bartender: { hp: 45, speed: 60, ai: 'thrower', weapon: 'bottle', throws: 'bottle', dmg: 9, range: 300, rate: 1.4, score: 120, cash: [15, 40],
    look: { hat: 'none', hairStyle: 'short', hair: '#1a1410', shirt: '#f2efe6', vest: '#2a2a2a', apron: '#f4f1ea', facial: 'handlebar', holster: false } },
  brawler: { hp: 80, speed: 65, ai: 'melee', weapon: 'none', dmg: 12, range: 42, rate: 1.0, score: 130, cash: [5, 30],
    look: { hat: 'derby', hatColor: '#5a3a24', shirt: '#c96a3a', shirtPattern: 'stripes', suspenders: '#2a2a2a', belly: 1, girth: 1.35, facial: 'bigbeard', hair: '#3a2a1a', holster: false } },
  shopkeeper: { hp: 50, speed: 70, ai: 'melee', weapon: 'broom', dmg: 10, range: 55, rate: 1.1, score: 110, cash: [10, 40],
    look: { hat: 'none', hairStyle: 'bald', hair: '#888', shirt: '#e9e2cf', apron: '#e4dcc4', specs: true, facial: 'mustache', holster: false } },
  undertaker: { hp: 60, speed: 65, ai: 'melee', weapon: 'shovel', dmg: 12, range: 60, rate: 1.3, score: 140, cash: [10, 50],
    look: { hat: 'tophat', hatColor: '#141414', coat: '#151515', coatLen: 1.1, shirt: '#e9e4da', height: 1.22, girth: 0.78, skin: '#d9cfc0', hairStyle: 'bald', nose: 1.45, holster: false } },
  mourner: { hp: 35, speed: 70, ai: 'melee', weapon: 'measure', dmg: 7, range: 50, rate: 0.9, score: 90, cash: [5, 20],
    look: { female: true, hat: 'bonnet', hatColor: '#1a1a1a', hairStyle: 'bun', hair: '#6a6a6a', shirt: '#2a2a2a', skirt: '#1a1a1a', skin: '#e0d0c0', holster: false } },
  miner: { hp: 55, speed: 60, ai: 'melee', weapon: 'pickaxe', dmg: 13, range: 58, rate: 1.4, score: 120, cash: [5, 25], gold: true,
    look: { hat: 'miner', hatColor: '#7a6a3a', shirt: '#a0482c', shirtPattern: 'plaid', suspenders: '#3b2a1c', facial: 'bigbeard', hair: '#8a6a4a', pants: '#4a4a5a', holster: false } },
  dynaminer: { hp: 45, speed: 55, ai: 'thrower', weapon: 'none', throws: 'dynamite', dmg: 25, range: 320, rate: 3.0, score: 160, cash: [5, 30], gold: true,
    look: { hat: 'miner', hatColor: '#5a5a3a', shirt: '#4a6a8a', shirtPattern: 'plaid', suspenders: '#3b2a1c', facial: 'beard', hair: '#aaaaaa', dynabelt: true, holster: false } },
  messenger: { hp: 60, speed: 70, ai: 'gunner', weapon: 'shotgun', dmg: 8, pellets: 3, range: 260, rate: 2.0, score: 150, cash: [10, 40],
    look: { hat: 'stetson', hatColor: '#4a3a2a', coat: '#7a6a4a', coatLen: 0.8, scarf: '#c9a26b', facial: 'beard', hair: '#5a4a3a' } },
  thug: { hp: 50, speed: 72, ai: 'gunner', weapon: 'revolver', dmg: 10, range: 320, rate: 1.4, score: 130, cash: [10, 35],
    look: { hat: 'stetson', hatColor: '#5a4a3a', bandana: '#2a7a3a', mask: true, vest: '#3a3a3a', shirt: '#b8a888', stubble: true } },
  thugBrute: { hp: 90, speed: 62, ai: 'melee', weapon: 'bottle', dmg: 13, range: 50, rate: 1.1, score: 160, cash: [10, 40],
    look: { hat: 'derby', hatColor: '#2a2a2a', bandana: '#2a7a3a', mask: true, shirt: '#7a6a5a', belly: 0.8, girth: 1.3, hairStyle: 'bald' } },
  wolf: { hp: 35, speed: 150, ai: 'animal', animal: 'wolf', dmg: 9, range: 40, rate: 0.9, score: 90, cash: [0, 0] },
  wolfDark: { hp: 45, speed: 160, ai: 'animal', animal: 'wolfDark', dmg: 11, range: 40, rate: 0.8, score: 110, cash: [0, 0] },
  bear: { hp: 180, speed: 85, ai: 'animal', animal: 'bear', dmg: 22, range: 60, rate: 1.6, score: 300, cash: [0, 0], big: true },
  bearBlack: { hp: 140, speed: 95, ai: 'animal', animal: 'bearBlack', dmg: 18, range: 56, rate: 1.4, score: 260, cash: [0, 0], big: true },
  townsfolk: { hp: 20, speed: 90, ai: 'civilian', weapon: 'none', score: 20, cash: [10, 40],
    look: { hat: 'bowler', hatColor: '#6a5a4a', shirt: '#d9cfb8', vest: '#6a4a2a', facial: 'mustache', holster: false } },
  lady: { hp: 20, speed: 90, ai: 'civilian', weapon: 'none', score: 20, cash: [10, 50],
    look: { female: true, hat: 'bonnet', hatColor: '#e3a0b5', hairStyle: 'bun', hair: '#c9a66b', shirt: '#f4e4ec', skirt: '#c96a8a', lips: '#c2384a', holster: false } },
  pianist: { hp: 20, speed: 60, ai: 'civilian', weapon: 'none', score: 20, cash: [5, 20], sits: true,
    look: { hat: 'derby', hatColor: '#3a2a1a', vest: '#7a2a2a', shirt: '#efe7d6', facial: 'handlebar', holster: false } },
};

// Rival gang leaders (mini bosses for gang levels)
export const RIVALS = [
  { id: 'tobias', name: 'Two-Toed Tobias', color: '#2a7a3a', weapon: 'revolver',
    look: { hat: 'stetson', hatColor: '#3a5a2a', bandana: '#2a7a3a', coat: '#4a5a3a', coatLen: 0.9, facial: 'beard', hair: '#4a3a2a', eyepatch: true } },
  { id: 'mabel', name: 'Mad Mabel McGraw', color: '#a02a7a', weapon: 'shotgun',
    look: { female: true, hat: 'stetson', hatColor: '#a02a7a', hairStyle: 'long', hair: '#d9a03a', shirt: '#f2e2c8', vest: '#4a1a3a', bandana: '#a02a7a', lips: '#a02c3c', chaps: '#5a2a3a' } },
  { id: 'pickle', name: 'The Pickle Kid', color: '#8ab83a', weapon: 'dual',
    look: { hat: 'stetson', hatColor: '#6a8a2a', height: 0.9, headSize: 1.1, shirt: '#b8d88a', vest: '#3a5a1a', bandana: '#8ab83a', hair: '#e2c26a', facial: 'none' } },
  { id: 'rita', name: 'Rattlesnake Rita', color: '#c9a03a', weapon: 'rifle',
    look: { female: true, hat: 'headband', hatColor: '#c9a03a', plume: '#3a2a1a', hairStyle: 'braid', hair: '#1a1410', shirt: '#c9a26b', poncho: '#7a3a1a', skin: '#b87a52', lips: '#7a2a2a' } },
];

// Bosses ------------------------------------------------------------------------------
export const BOSSES = {
  buford: { name: 'Sheriff Buford "Big Belly" Bixby', hp: 900, speed: 70, weapon: 'shotgun', ai: 'boss_sheriff', dmg: 12, score: 5000,
    look: { hat: 'sheriff', hatColor: '#d6c4a0', hatBand: '#3a2414', badge: true, vest: '#4b3626', shirt: '#e2d6bc', belly: 1.4, girth: 1.55, facial: 'walrus', hair: '#8a7a6a', height: 1.1, headSize: 1.1 },
    scale: 1.35 },
  fussbottom: { name: 'Colonel Fitzwilliam Fussbottom III', hp: 1300, speed: 60, weapon: 'sabre', ai: 'boss_colonel', dmg: 18, score: 8000,
    look: { hat: 'bicorne', hatColor: '#141420', plume: '#f4f1ea', coat: '#b3202a', military: true, coatLen: 0, epaulettes: true, pants: '#efe9d9', boots: '#111111',
      facial: 'handlebar', hair: '#e6e1d6', hairStyle: 'ponytail', monocle: true, glove: '#f5f1e6', height: 1.1 },
    scale: 1.3 },
  grizzelda: { name: 'Grizzelda the Picnic Queen', hp: 1700, speed: 95, ai: 'boss_bear', dmg: 26, score: 11000, animal: 'grizzelda', scale: 1 },
  moneybags: { name: 'Baron Von Moneybags', hp: 2600, speed: 75, weapon: 'gold', ai: 'boss_baron', dmg: 16, score: 25000,
    look: { hat: 'tophat', hatColor: '#1b1b22', hatBand: '#d9b44a', coat: '#3a1a4a', coatLen: 1.1, vest: '#d9b44a', shirt: '#f4efe0', monocle: true,
      facial: 'handlebar', hair: '#f2f2f2', belly: 1.2, girth: 1.4, goldTooth: true, scarf: '#d9b44a', height: 1.1, buckle: '#f2c94c' },
    scale: 1.45 },
};
