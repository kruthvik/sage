// Break games: the rules in lib/games.ts.
import { expect, test } from "vitest";
import { newSnake, stepSnake, turnSnake, slide, stuck, newPairs } from "./lib/games.ts";

test("snake moves, eats and grows, ignores a turn back, and ends at a wall", () => {
  const s = newSnake(7, () => 0);
  const [hx, hy] = s.body[0]!;
  s.food = [hx + 1, hy];
  stepSnake(s, () => 0);
  expect(s.score).toBe(1);
  expect(s.body).toHaveLength(4);
  turnSnake(s, [-1, 0]); // straight back: ignored
  for (let k = 0; k < 7 && !s.over; k++) stepSnake(s, () => 0.99);
  expect(s.over).toBe(true);
});

test("2048 tiles slide and merge once per move", () => {
  const g = [2, 2, 2, 2, 4, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 8];
  const r = slide(g, "left");
  expect(r.grid.slice(0, 8)).toEqual([4, 4, 0, 0, 8, 0, 0, 0]);
  expect(r.gained).toBe(16);
  expect(slide([0, 0, 0, 2, ...Array(12).fill(0)], "right").moved).toBe(false);
  expect(stuck([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2])).toBe(true);
});

test("pairs deck has 8 pairs", () => {
  const d = newPairs();
  expect(d).toHaveLength(16);
  expect(new Set(d).size).toBe(8);
});
