// A force-directed layout for the concept map: linked ideas pull together, all ideas push apart, so the map reads as a
// graph of connected nodes rather than rows of boxes. Deterministic (starts on a circle), so a map looks the same each time.
export type Pt = { x: number; y: number };

export function layoutGraph(ids: string[], edges: { from: string; to: string }[], size = 100): Map<string, Pt> {
  const n = ids.length, at = new Map(ids.map((id, i) => [id, i]));
  const p = ids.map((_, i) => ({ x: Math.cos(2 * Math.PI * i / n) * size / 3, y: Math.sin(2 * Math.PI * i / n) * size / 3 }));
  const links = edges.flatMap(e => { const a = at.get(e.from), b = at.get(e.to); return a === undefined || b === undefined || a === b ? [] : [[a, b] as const]; });
  const k = size / Math.sqrt(Math.max(n, 1)) * .9; // ideal edge length
  for (let it = 0, t = size / 8; it < 300; it++, t *= .985) {
    const d = p.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = p[i]!.x - p[j]!.x, dy = p[i]!.y - p[j]!.y, r = Math.max(Math.hypot(dx, dy), .01), f = k * k / r / r;
      d[i]!.x += dx * f; d[i]!.y += dy * f; d[j]!.x -= dx * f; d[j]!.y -= dy * f;
    }
    for (const [a, b] of links) {
      const dx = p[a]!.x - p[b]!.x, dy = p[a]!.y - p[b]!.y, f = Math.hypot(dx, dy) / k;
      d[a]!.x -= dx * f; d[a]!.y -= dy * f; d[b]!.x += dx * f; d[b]!.y += dy * f;
    }
    for (let i = 0; i < n; i++) {
      d[i]!.x -= p[i]!.x * .05; d[i]!.y -= p[i]!.y * .05; // gravity keeps unlinked ideas on the page
      const m = Math.hypot(d[i]!.x, d[i]!.y) || 1, s = Math.min(m, t) / m;
      p[i]!.x += d[i]!.x * s; p[i]!.y += d[i]!.y * s;
    }
  }
  return new Map(ids.map((id, i) => [id, p[i]!]));
}
