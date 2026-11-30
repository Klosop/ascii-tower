// Every ASCII object the game draws, as a tile ID (CDDA-style). A tileset maps tile IDs to
// sprites; any ID without a sprite falls back to its ASCII glyph, so a tileset can be partial.
// Animated tiles use numbered frames: `fire.0` … `fire.5`.

export type TileGroup = 'terrain' | 'object' | 'actor' | 'remains' | 'hazard' | 'effect' | 'ui';

export interface TileDef {
  id: string;
  glyph: string;     // ASCII fallback (what the game draws today)
  color: string;     // ASCII color today
  group: TileGroup;
  what: string;
}

export const TILES: TileDef[] = [
  // Terrain
  { id: 'floor',            glyph: '.', color: '#333333', group: 'terrain', what: 'Empty tower floor (most of the screen)' },
  { id: 'wall',             glyph: '#', color: '#888888', group: 'terrain', what: 'Wall block; breakable with a pickaxe' },
  { id: 'safe_floor',       glyph: '.', color: '#224444', group: 'terrain', what: 'Safe-zone floor (merchant rooms)' },
  { id: 'safe_wall',        glyph: '#', color: '#00ffff', group: 'terrain', what: 'Safe-zone wall' },
  { id: 'boulder',          glyph: '⬤', color: '#888888', group: 'terrain', what: 'Pushable boulder' },

  // Objects
  { id: 'chest',               glyph: '⊟', color: '#d4af37', group: 'object', what: 'Chest (gold, potion, pickaxe)' },
  { id: 'chest.looted',        glyph: '⊟', color: '#888888', group: 'object', what: 'Opened chest' },
  { id: 'chest.purple',        glyph: '▣', color: '#aa00ff', group: 'object', what: 'Rare chest (emeralds)' },
  { id: 'chest.purple.looted', glyph: '▣', color: '#888888', group: 'object', what: 'Opened rare chest' },
  { id: 'merchant',            glyph: 'M', color: '#ffaa00', group: 'object', what: 'Merchant in safe zones (opens shop)' },

  // Actors
  { id: 'player',        glyph: '@', color: '#00e5ff', group: 'actor', what: 'The player' },
  { id: 'enemy.goblin',  glyph: 'g', color: '#00ff41', group: 'actor', what: 'Goblin: basic melee, HP 1' },
  { id: 'enemy.runner',  glyph: 'r', color: '#00ff41', group: 'actor', what: 'Runner: moves 2 tiles per turn' },
  { id: 'enemy.archer',  glyph: 'a', color: '#00ff41', group: 'actor', what: 'Archer: shoots lasers in a line' },
  { id: 'enemy.brute',   glyph: 'B', color: '#00ff41', group: 'actor', what: 'Brute: HP 3, charges & knocks back' },
  { id: 'enemy.shaman',  glyph: 'S', color: '#00ff41', group: 'actor', what: 'Shaman: calls lightning on your tile' },

  // Remains
  { id: 'corpse',      glyph: '&', color: '#558855', group: 'remains', what: 'Dead enemy (drawn as & over red %)' },
  { id: 'footprint.0', glyph: '"', color: '#880000', group: 'remains', what: 'Bloody footprint (4 variants)' },
  { id: 'footprint.1', glyph: "'", color: '#880000', group: 'remains', what: 'Bloody footprint' },
  { id: 'footprint.2', glyph: '`', color: '#880000', group: 'remains', what: 'Bloody footprint' },
  { id: 'footprint.3', glyph: ',', color: '#880000', group: 'remains', what: 'Bloody footprint' },

  // Hazards
  ...['≈', '~', '*', '%', '&', '^'].map((glyph, i) => ({
    id: `fire.${i}`, glyph, color: '#ff6600', group: 'hazard' as const, what: `Rising fire, animation frame ${i}`,
  })),
  { id: 'warning.lightning', glyph: 'X', color: '#ffff00', group: 'hazard', what: 'Shaman lightning target (strikes next turn)' },

  // Effects (short-lived overlays)
  { id: 'explosion',        glyph: '*', color: '#ff3300', group: 'effect', what: 'Kill burst (scales up and fades)' },
  { id: 'laser.v',          glyph: '|', color: '#00ff41', group: 'effect', what: 'Archer laser, vertical' },
  { id: 'laser.h',          glyph: '-', color: '#00ff41', group: 'effect', what: 'Archer laser, horizontal' },
  { id: 'bolt',             glyph: '|', color: '#00ffff', group: 'effect', what: 'Lightning bolt column' },
  { id: 'particle.blood',   glyph: '/', color: '#aa0000', group: 'effect', what: 'Blood spatter (/ \\ - | ` , \')' },
  { id: 'particle.gold',    glyph: '$', color: '#ffff00', group: 'effect', what: 'Coin sparkle from chests (* $ o .)' },
  { id: 'particle.emerald', glyph: '♦', color: '#00ffaa', group: 'effect', what: 'Emerald sparkle (♦ * + .)' },
  { id: 'particle.rubble',  glyph: '#', color: '#888888', group: 'effect', what: 'Wall rubble from pickaxe' },

  // UI icons (HUD, hotbar, menus)
  { id: 'ui.heart',   glyph: '♥', color: '#ff3333', group: 'ui', what: 'HP' },
  { id: 'ui.gold',    glyph: '●', color: '#ffff00', group: 'ui', what: 'Gold' },
  { id: 'ui.emerald', glyph: '♦', color: '#00ff00', group: 'ui', what: 'Emeralds (meta currency)' },
  { id: 'ui.score',   glyph: '▣', color: '#d4af37', group: 'ui', what: 'Score' },
  { id: 'ui.steps',   glyph: '▪', color: '#888888', group: 'ui', what: 'Height climbed' },
  { id: 'ui.pickaxe', glyph: '⛏', color: '#ffffff', group: 'ui', what: 'Pickaxe (hotbar)' },
  { id: 'ui.potion',  glyph: '♥', color: '#ffffff', group: 'ui', what: 'HP potion (hotbar)' },
  { id: 'ui.dash',    glyph: '»', color: '#ffffff', group: 'ui', what: 'Dash skill (hotbar)' },
  { id: 'ui.kick',    glyph: '⇲', color: '#ffffff', group: 'ui', what: 'Kick skill (hotbar)' },
];
