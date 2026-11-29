export interface El { id: string; type: "text" | "box" | "list" | "math" | "code" | "arrow"; text?: string; items?: string[]; tex?: string; code?: string; from?: string; to?: string; color?: "ink" | "blue" | "red" | "green" | "yellow" }
export interface Step { say: string; show: string[]; point?: string; mark?: string[] }
export interface Scene { heading: string; layout: "rows" | "columns" | "flow" | "grid"; elements: El[]; steps: Step[] }
export interface Board { title: string; scenes: Scene[] }
export interface Pos { scene: number; step: number }

/** Ids shown at a step. Arrows appear once both ends do; the last step shows everything. */
export function visibleAt(scene: Scene, stepIndex: number): Set<string> {
  if (stepIndex >= scene.steps.length - 1) return new Set(scene.elements.map((e) => e.id));
  const out = new Set<string>();
  for (let i = 0; i <= stepIndex; i++) for (const id of scene.steps[i]?.show ?? []) out.add(id);
  for (const e of scene.elements) if (e.type === "arrow" && e.from && e.to && out.has(e.from) && out.has(e.to)) out.add(e.id);
  return out;
}

export const positions = (board: Board): Pos[] =>
  board.scenes.flatMap((s, scene) => s.steps.map((_, step) => ({ scene, step })));

const index = (ps: Pos[], p: Pos) => ps.findIndex((q) => q.scene === p.scene && q.step === p.step);
export const next = (ps: Pos[], p: Pos): Pos | undefined => ps[index(ps, p) + 1];
export const prev = (ps: Pos[], p: Pos): Pos | undefined => { const i = index(ps, p); return i > 0 ? ps[i - 1] : undefined; };

// Only replies that teach get a whiteboard: a long explanation, or one with structure (a list, steps, a heading,
// a formula or code). Short answers, feedback lines and chit-chat do not.
export const teaches = (t: string) => t.length > 700 || (t.length > 250 && /(^|\n)\s*(#{1,4} |[-*] |\d+[.)] )|\$\$|\\[|```|\$[^$\n]*[\^_{]/.test(t));
