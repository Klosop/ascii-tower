// Shared palette for pixel sprites. Each sprite is 16 strings of 16 characters; each
// character is a key below. '.' is transparent. Keep the whole tileset on this palette
// so it reads as one style (dark tower, neon accents, like the ASCII version).
export const PALETTE: Record<string, string> = {
  '.': 'transparent',
  // neutrals
  k: '#0b0b10', // outline / near black
  d: '#1c1c26', // dark stone
  s: '#33334a', // stone
  g: '#5a5a72', // light stone
  l: '#8f8fa8', // highlight stone
  w: '#e8e8f0', // white
  // warm
  r: '#8a1022', // dark red / blood
  R: '#e0283a', // red
  o: '#ff6a1a', // orange
  y: '#ffc23a', // yellow / gold
  Y: '#fff3a0', // pale yellow highlight
  b: '#6b3f1f', // brown (wood, leather)
  n: '#a8703a', // light brown
  t: '#f0c8a0', // skin
  // cool
  c: '#00e5ff', // player cyan
  C: '#0a6f88', // dark cyan
  e: '#1fd760', // enemy green
  E: '#0d7a3a', // dark green
  m: '#3affb0', // emerald / mint
  p: '#b040ff', // purple
  P: '#5a1a8a', // dark purple
  u: '#2a4a9a', // blue
};

export type Sprite = string[]; // 16 rows × 16 chars, keys from PALETTE
