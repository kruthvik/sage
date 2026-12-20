// Break games (BreakGames.svelte): the rules as plain functions, so they are tested without a screen.
// Small and calm on purpose: no saved scores or streaks to chase, so a break stays a break.

export type Pt = [number, number];
export type Rnd = () => number;
const pick = <T>(xs: T[], rnd: Rnd) => xs[Math.floor(rnd() * xs.length)];

// ---- Snake ----
export type Snake = { size: number; body: Pt[]; dir: Pt; next: Pt; food: Pt | undefined; score: number; over: boolean };
const free = (size: number, body: Pt[]) => {
  const out: Pt[] = [];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!body.some(([bx, by]) => bx === x && by === y)) out.push([x, y]);
  return out;
};
export function newSnake(size = 15, rnd: Rnd = Math.random): Snake {
  const m = Math.floor(size / 2), body: Pt[] = [[m, m], [m - 1, m], [m - 2, m]];
  return { size, body, dir: [1, 0], next: [1, 0], food: pick(free(size, body), rnd), score: 0, over: false };
}
/** Turn on the next step; a turn straight back into the body is ignored. */
export function turnSnake(s: Snake, d: Pt) { if (d[0] !== -s.dir[0] || d[1] !== -s.dir[1]) s.next = d; }
/** One step: move, eat, grow, or hit a wall or the body (game over). */
export function stepSnake(s: Snake, rnd: Rnd = Math.random) {
  if (s.over) return;
  s.dir = s.next;
  const [hx, hy] = s.body[0]!, head: Pt = [hx + s.dir[0], hy + s.dir[1]];
  const eats = !!s.food && head[0] === s.food[0] && head[1] === s.food[1];
  const rest = eats ? s.body : s.body.slice(0, -1); // the tail moves away this step, so the head may enter its cell
  if (head[0] < 0 || head[1] < 0 || head[0] >= s.size || head[1] >= s.size || rest.some(([x, y]) => x === head[0] && y === head[1])) { s.over = true; return; }
  s.body = [head, ...rest];
  if (eats) { s.score++; s.food = pick(free(s.size, s.body), rnd); if (!s.food) s.over = true; }
}

// ---- 2048 (4 × 4 tiles, row by row; 0 = empty) ----
export type Dir = "left" | "right" | "up" | "down";
const lines = (dir: Dir) => [0, 1, 2, 3].map(r => [0, 1, 2, 3].map(c =>
  dir === "left" ? r * 4 + c : dir === "right" ? r * 4 + 3 - c : dir === "up" ? c * 4 + r : (3 - c) * 4 + r));
/** Slide every tile toward dir; equal neighbours merge once per move. */
export function slide(grid: number[], dir: Dir) {
  const out = [...grid];
  let gained = 0;
  for (const idx of lines(dir)) {
    const vals = idx.map(i => grid[i]!).filter(Boolean), merged: number[] = [];
    for (let k = 0; k < vals.length; k++) {
      if (vals[k] === vals[k + 1]) { merged.push(vals[k]! * 2); gained += vals[k]! * 2; k++; }
      else merged.push(vals[k]!);
    }
    idx.forEach((i, k) => (out[i] = merged[k] ?? 0));
  }
  return { grid: out, gained, moved: out.some((v, i) => v !== grid[i]) };
}
export function addTile(grid: number[], rnd: Rnd = Math.random) {
  const empty = grid.flatMap((v, i) => v ? [] : [i]);
  const at = pick(empty, rnd);
  if (at !== undefined) grid[at] = rnd() < 0.9 ? 2 : 4;
  return grid;
}
export const newTiles = (rnd: Rnd = Math.random) => addTile(addTile(Array(16).fill(0), rnd), rnd);
export const stuck = (grid: number[]) => (["left", "right", "up", "down"] as Dir[]).every(d => !slide(grid, d).moved);

// ---- Pairs (memory) ----
const FACES = ["🌿", "🍋", "🐢", "🌙", "🎈", "🍄", "🐙", "⭐"];
/** 16 face-down cards: 8 pairs in a random order. */
export function newPairs(rnd: Rnd = Math.random) {
  const deck = [...FACES, ...FACES];
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j]!, deck[i]!]; }
  return deck;
}
