// Dev-only tileset viewer (open /tiles.html with `npm run dev`): every catalog tile at 4x,
// next to its ASCII glyph, plus a validation pass over the sprite data.
import { TILES } from './catalog';
import { PALETTE } from './palette';
import { SPRITES } from './sprites';

const problems: string[] = [];
const sheet = document.getElementById('sheet')!;
let group = '';
let grid: HTMLElement | null = null;

for (const tile of TILES) {
  if (tile.group !== group) {
    group = tile.group;
    sheet.insertAdjacentHTML('beforeend', `<div class="group">${group}</div><div class="grid"></div>`);
    grid = sheet.lastElementChild as HTMLElement;
  }
  const sprite = SPRITES[tile.id];
  const cell = document.createElement('div');
  cell.className = 'tile';
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  if (!sprite) problems.push(`${tile.id}: missing`);
  sprite?.forEach((row, y) => {
    if (row.length !== 16) problems.push(`${tile.id}: row ${y} has ${row.length} chars`);
    [...row].forEach((ch, x) => {
      const color = PALETTE[ch];
      if (color === undefined) problems.push(`${tile.id}: unknown key '${ch}'`);
      else if (color !== 'transparent') { ctx.fillStyle = color; ctx.fillRect(x, y, 1, 1); }
    });
  });
  if (sprite && sprite.length !== 16) problems.push(`${tile.id}: ${sprite.length} rows`);
  if (problems.some((p) => p.startsWith(tile.id + ':'))) cell.classList.add('bad');
  cell.innerHTML = `<div class="ascii" style="color:${tile.color}">${tile.glyph}</div>`;
  cell.appendChild(canvas);
  cell.insertAdjacentHTML('beforeend', `<div>${tile.id}</div>`);
  grid!.appendChild(cell);
}

const status = document.getElementById('status')!;
status.textContent = problems.length ? problems.join(' · ') : `${TILES.length} tiles, all valid`;
status.className = problems.length ? 'err' : '';
