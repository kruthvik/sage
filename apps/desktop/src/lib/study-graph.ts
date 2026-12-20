// Geometry for the graph and surface widgets: tick marks, sampled curves and a projected 3D mesh. Pure functions, so
// they are tested without a browser.
import { compile, type Fn } from "../../../sage/expr.ts";

/** About `count` round tick values (1, 2 or 5 × 10^n apart) across [lo, hi]. */
export function ticks(lo: number, hi: number, count = 6): number[] {
  const raw = (hi - lo) / count, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map(m => m * mag).find(s => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

/** A formula, or a function that always gives NaN when it cannot be read (an old saved widget). */
export function safe(src: string, names: string[]): Fn {
  try { return compile(src, names); } catch { return () => NaN; }
}

/** y-values of f across [x0, x1], split where the curve leaves the window or jumps (an asymptote), as polyline runs. */
export function runs(f: (x: number) => number, x0: number, x1: number, y0: number, y1: number, n = 320): [number, number][][] {
  const out: [number, number][][] = []; let cur: [number, number][] = [];
  const span = y1 - y0;
  for (let i = 0; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n, y = f(x);
    const prev = cur[cur.length - 1];
    if (!Number.isFinite(y) || y < y0 - 3 * span || y > y1 + 3 * span || (prev && Math.abs(y - prev[1]) > 2 * span)) {
      if (cur.length > 1) out.push(cur);
      cur = Number.isFinite(y) && Math.abs(y - y0) < 50 * span ? [[x, y]] : [];
      continue;
    }
    cur.push([x, y]);
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

/** A y window that fits the finite values (2nd to 98th percentile, so one spike cannot flatten the rest), padded 8 %. */
export function fit(values: number[]): [number, number] {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return [-1, 1];
  let lo = v[Math.floor(v.length * .02)]!, hi = v[Math.ceil(v.length * .98) - 1]!;
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * .08;
  return [lo - pad, hi + pad];
}

/** The view of a 3D point in the unit box: yaw turns about the vertical axis, tilt looks down from above.
 *  Returns screen x, screen y (up is positive) and depth (larger is farther from the viewer). */
export function project(X: number, Y: number, Z: number, yaw: number, tilt: number): [number, number, number] {
  const a = yaw * Math.PI / 180, t = tilt * Math.PI / 180;
  const u = X * Math.cos(a) - Y * Math.sin(a), d = X * Math.sin(a) + Y * Math.cos(a);
  return [u, Z * Math.cos(t) + d * Math.sin(t), d * Math.cos(t) - Z * Math.sin(t)];
}
