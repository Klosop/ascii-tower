// Tileset skin (CDDA-style): sprites are drawn over the same game state the ASCII view uses.
// Any tile ID without a sprite falls back to its ASCII glyph, so a tileset can be partial.
import { PALETTE, type Sprite } from './palette';

export type Skin = 'ascii' | 'pixel';

// sprites.ts is authored separately; an empty tileset just means "all ASCII".
const spriteModules = import.meta.glob<{ SPRITES: Record<string, Sprite> }>('./sprites.ts', { eager: true });
const SPRITES: Record<string, Sprite> = Object.values(spriteModules)[0]?.SPRITES ?? {};

const SKIN_KEY = 'ascent_skin';
let skin: Skin = 'ascii';
try {
  skin = localStorage.getItem(SKIN_KEY) === 'pixel' ? 'pixel' : 'ascii';
} catch { /* storage blocked: default to ASCII */ }

export const getSkin = (): Skin => skin;
export const hasTiles = () => Object.keys(SPRITES).length > 0;
export const pixelOn = () => skin === 'pixel' && hasTiles();

export function toggleSkin(): Skin {
  skin = skin === 'ascii' ? 'pixel' : 'ascii';
  try { localStorage.setItem(SKIN_KEY, skin); } catch { /* ignore */ }
  document.body.dataset.skin = skin;
  return skin;
}

/** CSS class name for a tile ID: `enemy.goblin` → `t-enemy-goblin`. */
const cls = (id: string) => 't-' + id.replace(/[^a-z0-9]+/gi, '-');

export const hasTile = (id: string) => id in SPRITES;

function spriteUrl(sprite: Sprite): string {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  sprite.forEach((row, y) => {
    for (let x = 0; x < 16; x++) {
      const color = PALETTE[row[x]];
      if (!color || color === 'transparent') continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  return canvas.toDataURL();
}

const urls: Record<string, string> = {};

/** Tile size in whole pixels: fractional sizes leave hairline seams between tiles.
 *  Matches the ASCII row height (font-size min(4.5vw, 4vh) × line-height 1.1). */
function sizeTiles() {
  const font = Math.min(0.045 * window.innerWidth, 0.04 * window.innerHeight);
  document.documentElement.style.setProperty('--tile', `${Math.floor(font * 1.1)}px`);
}

/** Render every sprite once and register a CSS class per tile. */
export function installTileset() {
  document.body.dataset.skin = skin;
  sizeTiles();
  window.addEventListener('resize', sizeTiles);
  if (!hasTiles()) return;
  const rules: string[] = [];
  for (const [id, sprite] of Object.entries(SPRITES)) {
    urls[id] = spriteUrl(sprite);
    rules.push(`.${cls(id)}{background-image:url(${urls[id]})}`);
  }
  const style = document.createElement('style');
  style.id = 'tileset';
  style.textContent = rules.join('\n');
  document.head.appendChild(style);
}

/** One board cell: sprite layers from top to bottom (missing IDs are skipped). */
export function tileCell(layers: string[], inner = '', style = ''): string {
  const images = layers.filter(hasTile).map((id) => `url(${urls[id]})`);
  const bg = images.length ? `background-image:${images.join(',')};` : '';
  return `<span class="tile-cell" style="${bg}${style}">${inner}</span>`;
}

/** An overlay sprite inside a cell (particles, explosions, warnings). */
export function tileOverlay(id: string, style: string): string {
  return `<span class="tile-overlay ${cls(id)}" style="${style}"></span>`;
}

/** HUD/menu icon; falls back to the given ASCII html. */
export function icon(id: string, asciiHtml: string): string {
  return pixelOn() && hasTile(id) ? `<span class="tile-icon ${cls(id)}"></span>` : asciiHtml;
}

// ---- tile IDs for game entities -------------------------------------------

const FOOTPRINTS = ['"', "'", '`', ','];
const ENEMY_IDS: Record<string, string> = {
  base: 'enemy.goblin', runner: 'enemy.runner', archer: 'enemy.archer', brute: 'enemy.brute', shaman: 'enemy.shaman',
};

interface TileEntity { type: string; char: string; subType?: string; looted?: boolean; color?: string }

export function entityTile(e: TileEntity): string {
  switch (e.type) {
    case 'enemy': return ENEMY_IDS[e.subType ?? 'base'] ?? 'enemy.goblin';
    case 'chest': return `chest${e.subType === 'purple' ? '.purple' : ''}${e.looted ? '.looted' : ''}`;
    case 'footprint': return `footprint.${Math.max(0, FOOTPRINTS.indexOf(e.char))}`;
    default: return e.type; // player, wall, safe_wall, safe_floor, boulder, merchant, corpse
  }
}

export function overlayTile(e: TileEntity): string | null {
  if (e.type === 'explosion') return 'explosion';
  if (e.type === 'warning') return 'warning.lightning';
  if (e.type !== 'particle') return null;
  const color = (e.color ?? '').toLowerCase();
  if (color === '#00ffff') return 'bolt';
  if (color === '#00ff41') return e.char === '-' ? 'laser.h' : 'laser.v';
  if (color === '#aa0000') return 'particle.blood';
  if (color === '#888' || color === '#888888') return 'particle.rubble';
  if (color === '#9900ff' || e.char === '♦' || color === '#00ffaa') return 'particle.emerald';
  return 'particle.gold';
}
