<script lang="ts">
  // The lesson as a concept graph (apps/sage/graph.ts lessonGraph): topics, their ideas, and what needs what. Colour =
  // how sure Sage is that you know it (your answers and the mastery rules); a dashed ring = only inferred from related
  // answers, never tested; the thick ring = what to study next. Click a topic to go there. Links are hints, never locks.
  import type { LessonGraph } from "../../../sage/graph.ts";
  import { layoutGraph } from "../lib/graph-layout.ts";
  import { store } from "../lib/store.svelte.ts";
  import { browser } from "../lib/browser.svelte.ts";

  let { graph, ongo }: { graph: LessonGraph; ongo: (topic: number) => void } = $props();
  const STATE: Record<string, string> = { retained: "Remembered later", mastered: "Mastered", learning: "Learning", inferred: "Probably known, not tested", new: "Not started" };
  const pos = $derived(layoutGraph(graph.nodes.map(n => n.id), graph.links, 100));
  const base = $derived.by(() => {
    const ps = [...pos.values()], xs = ps.map(p => p.x), ys = ps.map(p => p.y), pad = 14;
    return { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + 2 * pad, h: Math.max(...ys) - Math.min(...ys) + 2 * pad };
  });
  // Explore: wheel or +/− zooms (around the pointer), drag pans, Reset fits it again, Expand gives it more room.
  let k = $state(1), ox = $state(0), oy = $state(0), big = $state(false), svg: SVGSVGElement | undefined = $state();
  const view = $derived(`${base.x + ox} ${base.y + oy} ${base.w / k} ${base.h / k}`);
  function zoom(f: number, cx = .5, cy = .5) {
    const nk = Math.min(6, Math.max(1, k * f)), w = base.w, h = base.h;
    ox += (w / k - w / nk) * cx; oy += (h / k - h / nk) * cy; k = nk;
    if (k === 1) { ox = 0; oy = 0; }
  }
  const reset = () => { k = 1; ox = 0; oy = 0; };
  function wheel(e: WheelEvent) {
    if (!svg) return;
    e.preventDefault();
    const r = svg.getBoundingClientRect();
    zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  }
  let drag: { x: number; y: number; moved: boolean } | null = null;
  function down(e: PointerEvent) { if (k > 1) drag = { x: e.clientX, y: e.clientY, moved: false }; }
  function move(e: PointerEvent) {
    if (!drag || !svg) return;
    const r = svg.getBoundingClientRect(), dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true; svg.setPointerCapture?.(e.pointerId);
    ox -= dx * (base.w / k) / r.width; oy -= dy * (base.h / k) / r.height; drag.x = e.clientX; drag.y = e.clientY;
  }
  const up = () => { setTimeout(() => (drag = null), 0); };
  // Click an idea or a topic: what Sage knows about it and what to do with it.
  let picked = $state<string | null>(null);
  const sel = $derived(graph.nodes.find(n => n.id === picked));
  const pick = (id: string) => { if (!drag?.moved) picked = picked === id ? null : id; };
  const linked = (id: string, kind: string) => graph.links.filter(l => l.kind === kind && (l.from === id || l.to === id)).map(l => graph.nodes.find(n => n.id === (l.from === id ? l.to : l.from))?.label).filter(Boolean);
  const topicOf = (id: string) => graph.nodes.find(n => n.id === id)?.topic;
  function askSide(label: string) { store.sideDraft = `About "${label}" in my lesson: `; browser.showSideChat(); }
  const radius = (id: string) => (graph.nodes.find(n => n.id === id)?.kind === "topic" ? 3.4 : 1.9);
  // A link stops at the edge of each circle, so its arrowhead shows.
  function ends(from: string, to: string) {
    const a = pos.get(from), b = pos.get(to);
    if (!a || !b) return null;
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1, ra = radius(from) / d, rb = (radius(to) + .8) / d;
    return { x1: a.x + (b.x - a.x) * ra, y1: a.y + (b.y - a.y) * ra, x2: b.x - (b.x - a.x) * rb, y2: b.y - (b.y - a.y) * rb };
  }
</script>

<figure class="lgraph" class:big>
  <div class="tools">
    <button type="button" class="quiet tiny" title="Zoom in" aria-label="Zoom in" onclick={() => zoom(1.3)}>+</button>
    <button type="button" class="quiet tiny" title="Zoom out" aria-label="Zoom out" disabled={k === 1} onclick={() => zoom(1 / 1.3)}>−</button>
    <button type="button" class="quiet tiny" disabled={k === 1} onclick={reset}>Fit</button>
    <button type="button" class="quiet tiny" aria-pressed={big} onclick={() => (big = !big)}>{big ? "Smaller" : "Expand"}</button>
    <span class="tiny muted hint">{k > 1 ? "Drag to move around." : "Scroll to zoom. Click any circle."}</span>
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions (wheel and drag are extras: the buttons above do the same) -->
  <svg bind:this={svg} viewBox={view} role="group" aria-label="Lesson map: topics, their ideas, and what needs what" class:grab={k > 1}
    onwheel={wheel} onpointerdown={down} onpointermove={move} onpointerup={up} onpointerleave={up}>
    <defs><marker id="lg-arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 6 3 0 6z" /></marker></defs>
    {#each graph.links as l (`${l.from}>${l.to}`)}
      {@const e = ends(l.from, l.to)}
      {#if e}<line class={l.kind} {...e} marker-end={l.kind === "needs" ? "url(#lg-arrow)" : undefined} />{/if}
    {/each}
    {#each graph.nodes as n (n.id)}
      {@const p = pos.get(n.id)!}
      {@const tip = `${n.label}: ${STATE[n.state]} · Sage is ${Math.round(n.p * 100)}% sure${n.kind === "topic" && n.ready < .6 ? " · check what it needs first" : ""}`}
      {#if n.kind === "topic"}
        <g class="n topic {n.state}" class:next={graph.next === n.id} class:current={n.current} transform="translate({p.x} {p.y})"
          role="button" tabindex="0" aria-label={`Topic ${n.topic + 1}, ${tip}${n.current ? ", current topic" : ""}`}
          class:sel={picked === n.id} onclick={() => pick(n.id)} onkeydown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(n.id); } }}>
          <title>{tip}</title>
          <circle r={radius(n.id)} style:--p={n.p} />
          <text class="num" dy=".35em">{n.topic + 1}</text>
          <text class="label" y={radius(n.id) + 3.2}>{n.label.length > 26 ? `${n.label.slice(0, 25)}…` : n.label}</text>
        </g>
      {:else}
        <g class="n idea {n.state}" class:sel={picked === n.id} transform="translate({p.x} {p.y})" aria-label={tip} role="button" tabindex="0"
          onclick={() => pick(n.id)} onkeydown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(n.id); } }}>
          <title>{tip}</title>
          <circle r={radius(n.id)} style:--p={n.p} />
          <text class="label" y={radius(n.id) + 2.6}>{n.label.length > 22 ? `${n.label.slice(0, 21)}…` : n.label}</text>
        </g>
      {/if}
    {/each}
  </svg>
  {#if sel}
    {@const needs = linked(sel.id, "needs")}
    {@const rel = linked(sel.id, "related")}
    <div class="detail" role="region" aria-label="About {sel.label}">
      <div class="row"><strong>{sel.label}</strong><span class="spacer"></span><button type="button" class="quiet tiny" aria-label="Close" onclick={() => (picked = null)}>✕</button></div>
      <p class="tiny muted">{STATE[sel.state]} · Sage is {Math.round(sel.p * 100)}% sure you know it{sel.kind === "topic" && sel.ready < .6 ? " · check what it needs first" : ""}</p>
      {#if needs.length}<p class="tiny">Linked by "needs": {needs.join(", ")}</p>{/if}
      {#if rel.length}<p class="tiny muted">Related: {rel.join(", ")}</p>{/if}
      <div class="row acts">
        {#if sel.kind === "topic"}<button type="button" class="small primary" onclick={() => ongo(sel.topic)}>Go to this topic</button>
        {:else if topicOf(sel.id) !== undefined}<button type="button" class="small" onclick={() => ongo(topicOf(sel.id)!)}>Go to its topic</button>{/if}
        <button type="button" class="small" onclick={() => { store.draft = `Quiz me on "${sel.label}" with a recall question.`; }}>Quiz me on it</button>
        <button type="button" class="small quiet" onclick={() => askSide(sel.label)}>Ask in side chat</button>
      </div>
    </div>
  {/if}
  <figcaption class="legend tiny">
    <span><i class="mastered"></i>Mastered</span><span><i class="learning"></i>Learning</span><span><i class="inferred"></i>Probably known</span><span><i class="new"></i>Not started</span>
    <span><b class="arrow">→</b>needs</span><span><i class="next"></i>Next</span>
  </figcaption>
</figure>

<style>
  .lgraph { margin: .4rem 0 .6rem; }
  svg { width: 100%; height: auto; max-height: 26rem; display: block; overflow: hidden; touch-action: none; }
  .big svg { max-height: 70vh; }
  svg.grab { cursor: grab; } svg.grab:active { cursor: grabbing; }
  .tools { display: flex; align-items: center; gap: .2rem; margin-bottom: .3rem; }
  .tools button { min-width: 1.9rem; }
  .tools .hint { margin-left: .4rem; }
  .idea { cursor: pointer; outline: none; }
  .idea:hover circle, .idea:focus-visible circle, .sel circle { stroke: var(--accent); stroke-width: .9; }
  .detail { display: grid; gap: .3rem; margin-top: .4rem; padding: .6rem .75rem; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--raised); }
  .detail p { margin: 0; }
  .detail .acts { gap: .35rem; flex-wrap: wrap; margin-top: .2rem; }
  .detail .spacer { flex: 1; }
  line { stroke: var(--line); stroke-width: .35; }
  line.needs { stroke: color-mix(in srgb, var(--ink) 45%, var(--line)); stroke-width: .45; }
  line.related { stroke-dasharray: 1 1; }
  marker path { fill: color-mix(in srgb, var(--ink) 45%, var(--line)); }
  circle { fill: color-mix(in srgb, var(--fill, var(--line)) calc(var(--p) * 70% + 15%), var(--paper)); stroke: var(--fill, var(--line)); stroke-width: .5; }
  .mastered, .retained { --fill: var(--ok); }
  .learning { --fill: var(--sun); }
  .inferred { --fill: var(--ok); }
  .inferred circle { stroke-dasharray: 1 .7; fill: var(--paper); }
  .new { --fill: var(--line); }
  .new circle { fill: var(--paper); }
  .topic { cursor: pointer; outline: none; }
  .topic:hover circle, .topic:focus-visible circle { stroke: var(--accent); stroke-width: .9; }
  .next circle { stroke: var(--accent); stroke-width: 1.1; }
  .current .num { font-weight: 800; }
  text { fill: var(--ink); text-anchor: middle; font-family: var(--font); pointer-events: none; }
  .num { font-size: 3px; font-weight: 600; }
  .topic .label { font-size: 2.7px; font-weight: 600; }
  .idea .label { font-size: 2.1px; fill: var(--muted); }
  .legend { display: flex; flex-wrap: wrap; gap: .3rem .75rem; color: var(--muted); margin-top: .3rem; }
  .legend span { display: inline-flex; align-items: center; gap: .3rem; }
  .legend i { width: .7rem; height: .7rem; border-radius: 50%; border: 1.5px solid var(--fill, var(--line)); background: color-mix(in srgb, var(--fill, var(--line)) 60%, var(--paper)); }
  .legend i.inferred { border-style: dashed; background: var(--paper); }
  .legend i.new { background: var(--paper); }
  .legend i.next { border: 2px solid var(--accent); background: none; }
</style>
