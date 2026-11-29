<script module lang="ts">
  // Strokes as vectors ([x, y, width factor] in page units), so undo, resizing, panning and zooming redraw them
  // exactly. Kept at module level: closing the pad never loses your work; adding it to a message clears it.
  type Pt = [number, number, number];
  type Color = keyof typeof COLORS;
  interface Stroke { color: Color; size: number; pts: Pt[] }
  // Screen colour (a theme token or a hex) and the colour in the exported image (dark ink on white paper).
  const COLORS = { ink: ["--ink", "#1d1d1f"], blue: ["#2f6fdb", "#2f6fdb"], red: ["#d64545", "#d64545"], green: ["#2e9e5b", "#2e9e5b"] } as const;
  const SIZES = [2.5, 4, 7];
  let strokes = $state.raw<Stroke[]>([]);
  let past = $state.raw<Stroke[][]>([]);
  let future = $state.raw<Stroke[][]>([]);
</script>

<script lang="ts">
  // The handwriting pad, an endless page like Rnote: write with a pen (pressure-sensitive), a finger or the mouse;
  // move the page with a right or middle drag, Space + drag, the scroll wheel, the touchpad or a finger (once a pen is
  // used); zoom with the scroll wheel or a pinch. Every pen sample is used (raw and coalesced pointer events) and drawn
  // once per frame as a Catmull-Rom curve through every sample. Each frame does fixed work: finished curves go onto the
  // page canvas once; only the newest curve and the line to the pen tip are redrawn. The pointer is the system cursor.
  import { onMount } from "svelte";

  let { onattach, onclose }: { onattach: (png: Blob) => void; onclose: () => void } = $props();

  let wide = $state(false);
  let tool = $state<"pen" | "eraser">("pen");
  let color = $state<Color>("ink");
  let size = $state(SIZES[1]!);
  // The view: screen = page × z + (vx, vy).
  let vx = $state(0), vy = $state(0), z = $state(1);
  let wrap: HTMLDivElement;
  let base: HTMLCanvasElement;
  let top: HTMLCanvasElement;
  let b!: CanvasRenderingContext2D;
  let t!: CanvasRenderingContext2D;
  let dpr = 1;
  let rect = { left: 0, top: 0 };
  let pid = -1;                       // the pointer drawing or erasing now
  let cur: Stroke | null = null;
  let erasing = false;
  let before: Stroke[] = [];          // strokes when this erase began, for undo
  let penSeen = false;                // once a pen is used, fingers move the page instead of drawing
  let tip: [number, number] = [0, 0]; // where the pen really is: the ink always ends here
  let ink = "";                       // the colour of the stroke being drawn
  let drawn = 1;                      // curves of the stroke being drawn that are already on the page canvas
  let drawing = $state(false);
  let pan = $state<{ id: number; x: number; y: number } | null>(null);
  let space = $state(false);
  const touches = new Map<number, [number, number]>();
  let finger: [number, number] = [0, 0]; // the drawing pointer on screen: a finger that turns into a pinch
  let raf = 0, dirty = false, last = -1;
  const R = 9;                        // eraser reach, in screen px

  const css = (c: Color) => { const v = COLORS[c][0]; return v.startsWith("--") ? getComputedStyle(document.documentElement).getPropertyValue(v).trim() || "#222" : v; };
  function look(ctx: CanvasRenderingContext2D, paint: string) { ctx.strokeStyle = ctx.fillStyle = paint; ctx.lineCap = "round"; ctx.lineJoin = "round"; }
  /** The curve from point i - 1 to point i (Catmull-Rom: it passes through every pen sample, corners included). */
  function seg(ctx: CanvasRenderingContext2D, s: Stroke, i: number) {
    const p = s.pts, a = p[i - 2] ?? p[i - 1]!, q = p[i - 1]!, c = p[i]!, d = p[i + 1] ?? c;
    ctx.beginPath(); ctx.moveTo(q[0], q[1]);
    ctx.bezierCurveTo(q[0] + (c[0] - a[0]) / 6, q[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - q[0]) / 6, c[1] - (d[1] - q[1]) / 6, c[0], c[1]);
    ctx.lineWidth = ((q[2] + c[2]) / 2) * s.size; ctx.stroke();
  }
  function dot(ctx: CanvasRenderingContext2D, s: Stroke) { const p = s.pts[0]!; ctx.beginPath(); ctx.arc(p[0], p[1], (p[2] * s.size) / 2, 0, 7); ctx.fill(); }
  function stroke(ctx: CanvasRenderingContext2D, s: Stroke) { for (let i = 1; i < s.pts.length; i++) seg(ctx, s, i); if (s.pts.length === 1) dot(ctx, s); }
  function drawAll(ctx: CanvasRenderingContext2D, list: Stroke[], paint: (c: Color) => string) {
    for (const s of list) { look(ctx, paint(s.color)); stroke(ctx, s); }
  }
  function blank(ctx: CanvasRenderingContext2D, c: HTMLCanvasElement) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * vx, dpr * vy);
  }
  /** Once per frame, constant work however long the stroke: the page if it moved, curves that became final onto the
   *  page, and on the top layer only the newest curve and the line on to the pen tip. */
  function frame() {
    raf = 0;
    if (dirty) {
      dirty = false; blank(b, base); drawAll(b, strokes, css);
      if (cur) { look(b, ink); for (let i = 1; i < drawn; i++) seg(b, cur, i); }
    }
    blank(t, top);
    if (!cur) return;
    const s = cur, n = s.pts.length, lp = s.pts[n - 1]!;
    look(b, ink);
    for (; drawn <= n - 2; drawn++) seg(b, s, drawn); // a curve is final once the sample after it is known
    look(t, ink);
    if (n > 1) seg(t, s, n - 1); else dot(t, s);
    t.beginPath(); t.moveTo(lp[0], lp[1]); t.lineTo(...tip); t.lineWidth = lp[2] * s.size; t.stroke();
  }
  const paint = () => { raf ||= requestAnimationFrame(frame); };
  // The pointer is the system cursor (drawn by the OS with no delay): a ring the size of the nib, or of the eraser's
  // reach. While a line is drawn it hides, and the ink's own tip is the cursor, so the two can never sit apart.
  const cursor = $derived.by(() => {
    if (pan) return "grabbing";
    if (space) return "grab";
    if (drawing) return "none";
    const r = Math.min(60, Math.max(3, tool === "eraser" ? R : (0.85 * size * z) / 2 + 1.5)), c = Math.ceil(r + 2), w = 2 * c;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w}"><circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#fff" stroke-width="3" opacity=".8"/><circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#444" stroke-width="1.2"/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${c} ${c}, crosshair`;
  });
  const repage = () => { dirty = true; paint(); };
  function fit() {
    const r = wrap.getBoundingClientRect();
    dpr = devicePixelRatio || 1;
    for (const c of [base, top]) { c.width = Math.max(1, Math.round(r.width * dpr)); c.height = Math.max(1, Math.round(r.height * dpr)); }
    dirty = true; frame(); // now, not next frame: a resized canvas is blank until redrawn
  }

  const box = () => { rect = top.getBoundingClientRect(); };
  /** Screen point → page point. */
  const at = (e: { clientX: number; clientY: number }): [number, number] => [(e.clientX - rect.left - vx) / z, (e.clientY - rect.top - vy) / z];
  /** Zoom by f around a screen point (relative to the pad). */
  function zoomAt(sx: number, sy: number, f: number) {
    const nz = Math.min(4, Math.max(0.25, z * f)), k = nz / z;
    vx = sx - (sx - vx) * k; vy = sy - (sy - vy) * k; z = nz;
    repage();
  }
  /** The mouse wheel (and a touchpad pinch) zooms around the pointer; a two-finger touchpad scroll or Shift + wheel
   *  moves the page. shortcut: a wheel notch is told from a touchpad scroll by size (≥ 50 px, straight up or down);
   *  a very fast touchpad flick can read as a notch. */
  function wheel(e: WheelEvent) {
    e.preventDefault(); e.stopPropagation(); // the page responds, not the app (no back/forward swipe, no app zoom)
    box();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1, dx = e.deltaX * unit, dy = e.deltaY * unit;
    const notch = e.deltaMode !== 0 || (dx === 0 && Math.abs(dy) >= 50);
    if ((e.ctrlKey || e.metaKey || notch) && !e.shiftKey) return zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-dy * (notch ? 0.0018 : 0.01)));
    if (e.shiftKey && !dx) vx -= dy; else { vx -= dx; vy -= dy; }
    repage();
  }

  function add(e: PointerEvent) {
    const raw = at(e), p = cur!.pts, lp = p.at(-1);
    tip = raw;
    // Speed-aware smoothing: slow, careful moves are steadied (no digitizer jitter); fast moves are followed exactly,
    // so the line never cuts corners or drifts off the path the pen took.
    const d = lp ? Math.hypot(raw[0] - lp[0], raw[1] - lp[1]) * z : 0, k = Math.min(1, 0.45 + d / 12);
    const x = lp ? lp[0] + (raw[0] - lp[0]) * k : raw[0], y = lp ? lp[1] + (raw[1] - lp[1]) * k : raw[1];
    if (lp && Math.hypot(x - lp[0], y - lp[1]) * z < 0.35) return;
    // Pen: pressure sets the width (eased so light strokes still show). Mouse and finger: an even line.
    const want = e.pointerType === "pen" ? 0.3 + 0.9 * Math.pow(e.pressure || 0.5, 0.7) : 0.85;
    p.push([x, y, lp ? lp[2] * 0.75 + want * 0.25 : want]); // eased, so the width never jumps
  }
  function sample(e: PointerEvent) {
    if (e.pointerId !== pid || erasing || !cur) return;
    const all = e.getCoalescedEvents?.() ?? [];
    // Both pointerrawupdate and pointermove carry the same samples: take each one once, by its time.
    for (const ev of all.length ? all : [e]) if (ev.timeStamp > last) { last = ev.timeStamp; add(ev); }
    paint();
  }
  /** Distance from (x, y) to segment a-c. */
  function dist(x: number, y: number, a: Pt, c: Pt) {
    const dx = c[0] - a[0], dy = c[1] - a[1], l = dx * dx + dy * dy;
    const k = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0;
    return Math.hypot(x - a[0] - k * dx, y - a[1] - k * dy);
  }
  function erase(e: PointerEvent) {
    const [x, y] = at(e), r = R / z;
    const keep = strokes.filter(s => !s.pts.some((p, i) => dist(x, y, s.pts[i - 1] ?? p, p) < r + (p[2] * s.size) / 2));
    if (keep.length !== strokes.length) { strokes = keep; repage(); }
  }

  /** Fingers once a pen is in use: one moves the page, two pan and pinch-zoom. */
  function touch(e: PointerEvent) {
    const prev = [...touches.values()];
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    const now = [...touches.values()];
    if (prev.length !== now.length) return; // a finger just landed
    if (now.length === 1) { vx += now[0]![0] - prev[0]![0]; vy += now[0]![1] - prev[0]![1]; return repage(); }
    const c = (q: [number, number][]): [number, number] => [(q[0]![0] + q[1]![0]) / 2 - rect.left, (q[0]![1] + q[1]![1]) / 2 - rect.top];
    const span = (q: [number, number][]) => Math.hypot(q[0]![0] - q[1]![0], q[0]![1] - q[1]![1]) || 1;
    const [c0x, c0y] = c(prev), [c1x, c1y] = c(now);
    vx += c1x - c0x; vy += c1y - c0y;
    zoomAt(c1x, c1y, span(now) / span(prev));
  }

  function down(e: PointerEvent) {
    box();
    if (e.pointerType === "pen") penSeen = true;
    const mouseMove = e.pointerType === "mouse" && (e.button === 1 || e.button === 2);
    if (e.pointerType === "touch" && (penSeen || touches.size || pid !== -1)) {
      if (cur && pid !== -1) { touches.set(pid, finger); cur = null; pid = -1; drawing = false; repage(); } // a second finger: it was a pinch, not a line
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      e.preventDefault(); return;
    }
    if (pid !== -1 || pan) return;
    e.preventDefault();
    try { top.setPointerCapture(e.pointerId); } catch { /* the pointer already left: carry on */ }
    if (mouseMove || space) { pan = { id: e.pointerId, x: e.clientX, y: e.clientY }; return; }
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pid = e.pointerId;
    // The pen's eraser end or barrel button erases too.
    erasing = tool === "eraser" || (e.buttons & 32) !== 0 || (e.pointerType === "pen" && (e.buttons & 2) !== 0);
    if (erasing) { before = strokes; erase(e); return; }
    cur = { color, size, pts: [] }; last = e.timeStamp; finger = [e.clientX, e.clientY];
    ink = css(color); drawn = 1; drawing = true; // the colour is looked up once per stroke, not every frame
    add(e); paint();
  }
  function move(e: PointerEvent) {
    if (touches.has(e.pointerId)) return touch(e);
    if (pan?.id === e.pointerId) { vx += e.clientX - pan.x; vy += e.clientY - pan.y; pan.x = e.clientX; pan.y = e.clientY; return repage(); }
    if (e.pointerId !== pid) return;
    finger = [e.clientX, e.clientY];
    if (erasing) { const all = e.getCoalescedEvents?.() ?? []; for (const ev of all.length ? all : [e]) erase(ev); return; }
    sample(e);
  }
  function up(e: PointerEvent) {
    if (touches.delete(e.pointerId)) return;
    if (pan?.id === e.pointerId) { pan = null; return; }
    if (e.pointerId !== pid) return;
    pid = -1; drawing = false;
    if (erasing) { erasing = false; if (before !== strokes) { past = [...past, before]; future = []; } return; }
    const s = cur;
    if (!s) return;
    const lp = s.pts.at(-1)!, [x, y] = at(e); // end exactly where the pen lifted
    if (Math.hypot(x - lp[0], y - lp[1]) * z > 0.35) s.pts.push([x, y, lp[2]]);
    cur = null; cancelAnimationFrame(raf); raf = 0;
    if (dirty) { frame(); drawn = 1; } // a pending page redraw first (it leaves this stroke out): then all of it, once
    look(b, ink);
    for (; drawn < s.pts.length; drawn++) seg(b, s, drawn);
    if (s.pts.length === 1) dot(b, s);
    blank(t, top);
    past = [...past, strokes]; strokes = [...strokes, s]; future = [];
  }

  onMount(() => {
    b = base.getContext("2d")!;
    t = top.getContext("2d")!;
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    // Pen samples as soon as the OS has them, not once per frame (pointermove still covers browsers without it).
    const raw = (e: Event) => sample(e as PointerEvent);
    top.addEventListener("pointerrawupdate", raw);
    top.addEventListener("wheel", wheel, { passive: false });
    return () => { ro.disconnect(); top.removeEventListener("pointerrawupdate", raw); top.removeEventListener("wheel", wheel); cancelAnimationFrame(raf); };
  });

  function undo() { if (!past.length) return; future = [strokes, ...future]; strokes = past.at(-1)!; past = past.slice(0, -1); repage(); }
  function redo() { if (!future.length) return; past = [...past, strokes]; strokes = future[0]!; future = future.slice(1); repage(); }
  function clear() { if (!strokes.length) return; past = [...past, strokes]; strokes = []; future = []; repage(); }
  function home() { vx = 0; vy = 0; z = 1; repage(); }

  /** Your work as a PNG: cropped to the ink, dark on white so any model reads it, at most 2000 px on a side. */
  function attach() {
    void png().then(b => { if (!b) return; onattach(b); strokes = []; past = []; future = []; onclose(); });
  }
  /** The drawing so far as a PNG, or null when the page is empty (the answer card takes it on Send). */
  export function png(): Promise<Blob | null> {
    if (!strokes.length) return Promise.resolve(null);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of strokes) for (const p of s.pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const pad = 24, w = x1 - x0 + 2 * pad, h = y1 - y0 + 2 * pad, k = Math.min(2, 2000 / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.setTransform(k, 0, 0, k, (pad - x0) * k, (pad - y0) * k);
    drawAll(ctx, strokes, col => COLORS[col][1]);
    return new Promise(res => c.toBlob(res, "image/png"));
  }

  function keys(e: KeyboardEvent) {
    const typing = (e.target as HTMLElement | null)?.closest?.("input, textarea, select, button, [contenteditable]");
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (e.key === "Escape") { e.preventDefault(); if (wide) wide = false; else onclose(); }
    else if (typing && !(e.target as HTMLElement).closest(".ink")) return;
    else if (e.key === " " && !mod) { e.preventDefault(); space = true; paint(); } // hold Space and drag to move the page
    else if (mod && k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); }
    else if (mod && e.key === "Enter") { e.preventDefault(); attach(); }
    else if (mod && e.key === "0") { e.preventDefault(); home(); }
    else if (!mod && k === "e") tool = "eraser";
    else if (!mod && k === "p") tool = "pen";
  }
</script>

<svelte:window onkeydown={keys} onkeyup={e => { if (e.key === " ") { space = false; paint(); } }} onblur={() => (space = false)} />

<div class="ink" class:wide role="group" aria-label="Handwriting pad">
  <div class="bar row">
    <div class="seg" role="radiogroup" aria-label="Tool">
      <button class="quiet" role="radio" aria-checked={tool === "pen"} class:on={tool === "pen"} title="Pen (P)" onclick={() => (tool = "pen")}>✎</button>
      <button class="quiet" role="radio" aria-checked={tool === "eraser"} class:on={tool === "eraser"} title="Eraser: touch a stroke to remove it (E, or the pen's eraser end)" onclick={() => (tool = "eraser")}>⌫</button>
    </div>
    <div class="seg" role="radiogroup" aria-label="Colour">
      {#each Object.keys(COLORS) as c (c)}
        <button class="quiet sw" role="radio" aria-checked={color === c} aria-label={c} class:on={color === c && tool === "pen"} title={c} onclick={() => { color = c as Color; tool = "pen"; }}>
          <span style="background:{c === 'ink' ? 'var(--ink)' : COLORS[c as Color][0]}"></span>
        </button>
      {/each}
    </div>
    <div class="seg" role="radiogroup" aria-label="Pen size">
      {#each SIZES as s (s)}
        <button class="quiet sw" role="radio" aria-checked={size === s} aria-label="Size {s}" class:on={size === s && tool === "pen"} onclick={() => { size = s; tool = "pen"; }}>
          <span style="width:{s + 3}px; height:{s + 3}px; background:var(--ink)"></span>
        </button>
      {/each}
    </div>
    <button class="quiet" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!past.length} onclick={undo}>↶</button>
    <button class="quiet" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!future.length} onclick={redo}>↷</button>
    <button class="quiet small" title="Clear the page" disabled={!strokes.length} onclick={clear}>Clear</button>
    <span class="spacer"></span>
    <button class="quiet small zoom" title="Back to the start at 100% (Ctrl+0). Move: right-drag, Space+drag or two-finger scroll. Zoom: scroll wheel or pinch." onclick={home}>{Math.round(z * 100)}%</button>
    <button class="quiet" title={wide ? "Shrink (Esc)" : "Expand"} aria-label={wide ? "Shrink" : "Expand"} onclick={() => (wide = !wide)}>{wide ? "⤡" : "⤢"}</button>
    <button class="primary small" title="Add your work to the message (Ctrl+Enter)" disabled={!strokes.length} onclick={attach}>Add to message</button>
    <button class="quiet" title="Close (Esc). Your work stays here." aria-label="Close" onclick={onclose}>✕</button>
  </div>
  <div class="paper" bind:this={wrap} style="background-size:{22 * z}px {22 * z}px; background-position:{vx}px {vy}px">
    <canvas bind:this={base}></canvas>
    <canvas bind:this={top} style="cursor:{cursor}" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}
      oncontextmenu={e => { e.preventDefault(); e.stopPropagation(); }}></canvas>
    {#if !strokes.length}<p class="hint muted small" aria-hidden="true">Write or draw your working here · right-drag to move · scroll to zoom</p>{/if}
  </div>
</div>

<style>
  .ink { display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: var(--r); overflow: hidden; background: var(--paper); }
  .ink.wide { position: fixed; inset: .75rem; z-index: 30; border-color: var(--ink); box-shadow: var(--lift); animation: grow .14s ease-out; }
  @keyframes grow { from { opacity: 0; transform: scale(.98); } }
  .bar { gap: .15rem; padding: .25rem .35rem; border-bottom: 1px solid var(--line); background: var(--surface); flex-wrap: nowrap; overflow-x: auto; }
  .bar button { padding: .2rem .45rem; min-width: 1.9rem; height: 1.9rem; justify-content: center; }
  .bar .primary { padding: .2rem .7rem; }
  .zoom { font-variant-numeric: tabular-nums; color: var(--muted); min-width: 3.2rem !important; }
  .seg { display: flex; gap: .05rem; padding-right: .3rem; margin-right: .2rem; border-right: 1px solid var(--line); }
  .seg button.on { background: var(--accent-soft); color: var(--accent); }
  .sw span { display: block; width: .85rem; height: .85rem; border-radius: 50%; }
  /* Resizable by its bottom edge when small; expand for the whole window. The dot grid moves and zooms with the page. */
  .paper { position: relative; height: 15rem; min-height: 8rem; resize: vertical; overflow: hidden;
    background-image: radial-gradient(circle, color-mix(in srgb, var(--muted) 30%, transparent) 1px, transparent 1.2px); }
  .wide .paper { flex: 1; height: auto; resize: none; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  canvas:last-of-type { touch-action: none; user-select: none; -webkit-user-select: none; }
  .hint { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; padding: 0 1rem; text-align: center; pointer-events: none; opacity: .6; }
</style>
