# Ascent (ASCII Tower)

**▶ Play:** https://klosop.github.io/ascii-tower/ (best on a phone: swipe to move, tap to wait)

A one-thumb vertical roguelike. You climb an 11-tile-wide tower while fire rises from below. Every move is a turn: bump into enemies to attack, open chests, and reach the safe zones to shop.

- **Enemies:** goblins, runners (move 2 tiles), archers (line lasers), brutes (charge and knock back), shamans (call lightning on your tile).
- **Tools:** pickaxe, potions, dash and kick skills. Emeralds carry over between runs as permanent upgrades.
- **Modes:** Classic (a turn timer) or Casual (fire advances by turns).

## Tileset (ASCII ⇄ pixel)

Everything is drawn as text in one `<pre>`. On top of that, a CDDA-style tileset layer gives every ASCII object a tile ID (`src/tiles/catalog.ts`, 45 tiles). The pixel skin draws a 16×16 sprite for each ID and falls back to the ASCII glyph for any tile without one. Switch with **T** or in **Options → Tiles**.

| File | |
| --- | --- |
| `src/tiles/catalog.ts` | Every object the game draws: tile ID, ASCII glyph and color |
| `src/tiles/palette.ts` | The shared 24-color palette |
| `src/tiles/sprites.ts` | The sprites, as 16 strings × 16 palette keys |
| `src/tiles/tileset.ts` | Renders sprites to images and maps game entities to tile IDs |
| `tiles.html` | Dev-only viewer: every sprite next to its glyph, with validation (`npm run dev`, then open `/tiles.html`) |

## Run

```bash
npm install
npm run dev
npm run build
```
