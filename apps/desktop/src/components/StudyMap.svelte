<script lang="ts">
  // A concept map in the chat, drawn as a graph of connected nodes (the design system's dots): a force layout places
  // linked ideas near each other, hub ideas get bigger dots, hover lights a node's links, and nodes can be dragged.
  import { md } from "../lib/md.ts";
  import { layoutGraph, type Pt } from "../lib/graph-layout.ts";
  import { PanZoom } from "../lib/panzoom.svelte.ts";
  type CMap = { nodes: { id: string; label: string }[]; edges: { from: string; to: string; label?: string }[] };
  // onexpand is set only in the chat: the expanded view fills the pane, so it has no Expand button.
  let { w, onexpand }: { w: CMap; onexpand?: () => void } = $props();
  const pz = new PanZoom();
  const uid = $props.id();
  const LABEL = 132; // label width in px

  let pos = $state<Map<string, Pt>>(new Map());
  $effect(() => { pos = layoutGraph(w.nodes.map(n => n.id), w.edges, 150 * Math.sqrt(w.nodes.length)); });
  const degree = $derived(new Map(w.nodes.map(n => [n.id, w.edges.filter(e => e.from !== e.to && (e.from === n.id || e.to === n.id)).length])));
  const radius = (id: string) => Math.min(6 + 2 * (degree.get(id) ?? 0), 14);
  // The view fits the nodes plus room for the labels under them.
  const view = $derived.by(() => {
    const ps = [...pos.values()];
    if (!ps.length) return "0 0 1 1";
    const x0 = Math.min(...ps.map(p => p.x)) - LABEL / 2 - 8, x1 = Math.max(...ps.map(p => p.x)) + LABEL / 2 + 8;
    const y0 = Math.min(...ps.map(p => p.y)) - 24, y1 = Math.max(...ps.map(p => p.y)) + 64;
    return `${x0} ${y0} ${x1 - x0} ${y1 - y0}`;
  });
  const links = $derived(w.edges.flatMap(e => {
    const a = pos.get(e.from), b = pos.get(e.to);
    if (!a || !b || e.from === e.to) return [];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, r = radius(e.to) + 3; // the arrow stops at the target dot
    return [{ ...e, x1: a.x, y1: a.y, x2: b.x - (b.x - a.x) / len * r, y2: b.y - (b.y - a.y) / len * r, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }];
  }));

  let hover = $state<string | null>(null);
  const near = $derived(hover ? new Set([hover, ...w.edges.flatMap(e => e.from === hover ? [e.to] : e.to === hover ? [e.from] : [])]) : null);

  let svg: SVGSVGElement | undefined = $state(), world: SVGGElement | undefined = $state(), drag: string | null = null;
  function move(ev: PointerEvent) {
    const m = drag && world?.getScreenCTM(); // the zoomed layer, so a dragged node follows the pointer at any zoom
    if (!m) return;
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
    pos = new Map(pos).set(drag!, { x: p.x, y: p.y });
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (focus gives the keys + - 0 Esc; the buttons do the same) -->
<div class="map" class:full={!onexpand} class:active={pz.active} role="group" aria-label="Concept map. Plus and minus zoom, 0 fits, Escape stops zooming with the wheel." tabindex="0" use:pz.action>
  <div class="sr">Concept map: {w.edges.map(e => `${w.nodes.find(n => n.id === e.from)?.label} to ${w.nodes.find(n => n.id === e.to)?.label}`).join("; ")}</div>
  <svg bind:this={svg} viewBox={view} aria-hidden="true" onpointermove={move} onpointerup={() => drag = null} onpointerleave={() => drag = null}>
    <g bind:this={world} transform={pz.transform}>
    <defs><marker id="arrow-{uid}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" /></marker></defs>
    {#each links as l}
      <g class="link" class:lit={!!near && (l.from === hover || l.to === hover)} class:dim={near && l.from !== hover && l.to !== hover}>
        <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} marker-end="url(#arrow-{uid})" />
        {#if l.label}<text x={l.mx} y={l.my} dy="-4">{l.label}</text>{/if}
      </g>
    {/each}
    {#each w.nodes as n (n.id)}
      {@const p = pos.get(n.id)}
      {#if p}
        <!-- svelte-ignore a11y_no_static_element_interactions (hover and drag are pointer-only extras; the map's aria-label carries every link) -->
        <g class="node" class:hub={(degree.get(n.id) ?? 0) >= 3} class:dim={near && !near.has(n.id)}
          onpointerenter={() => hover = n.id} onpointerleave={() => hover = null}
          onpointerdown={ev => { drag = n.id; svg?.setPointerCapture(ev.pointerId); }}>
          <circle cx={p.x} cy={p.y} r={radius(n.id)} />
          <foreignObject x={p.x - LABEL / 2} y={p.y + radius(n.id) + 4} width={LABEL} height="56"><div class="label">{@html md(n.label, true)}</div></foreignObject>
        </g>
      {/if}
    {/each}
    </g>
  </svg>
  <div class="controls">
    <button type="button" class="quiet tiny" aria-label="Zoom in" title="Zoom in (+)" onclick={pz.zoomIn}>+</button>
    <button type="button" class="quiet tiny" aria-label="Zoom out" title="Zoom out (-)" onclick={pz.zoomOut}>−</button>
    <button type="button" class="quiet tiny" aria-label="Fit the whole map in view" title="Fit (0)" onclick={pz.fit}>Fit</button>
    {#if onexpand}<button type="button" class="quiet tiny" aria-label="Expand the map to a full pane" onclick={onexpand}>Expand</button>{/if}
  </div>
  {#if pz.hint}<div class="hint" role="status">Ctrl + scroll to zoom. Click the map to scroll inside it.</div>{/if}
</div>

<style>
  .map { position: relative; overflow: hidden; max-width: min(100%, 30rem); margin-block: .65rem; padding: .5rem; background: var(--paper); background-image: radial-gradient(color-mix(in srgb, var(--line) 70%, transparent) 1px, transparent 1px); background-size: 24px 24px; border: 1px solid var(--line); border-radius: calc(var(--r) * 1.3); }
  .map.full { max-width: none; }
  .map.active { border-color: var(--accent); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .controls { position: absolute; right: .4rem; bottom: .4rem; display: flex; gap: .25rem; }
  .hint { position: absolute; inset: 0; display: grid; place-items: center; padding: 1rem; text-align: center; font-size: .85rem; color: var(--ink); background: color-mix(in srgb, var(--paper) 80%, transparent); pointer-events: none; }
  svg { display: block; width: 100%; max-height: 26rem; overflow: hidden; cursor: grab; touch-action: none; user-select: none; }
  .link line { stroke: var(--muted); stroke-width: 1.2; opacity: .55; transition: opacity .15s, stroke .15s; }
  .link text { font-size: 11px; fill: var(--muted); text-anchor: middle; paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
  marker path { fill: var(--muted); }
  .link.lit line { stroke: var(--accent); opacity: 1; stroke-width: 1.6; }
  .node { cursor: grab; transition: opacity .15s; }
  .node:active { cursor: grabbing; }
  .node circle { fill: var(--surface); stroke: color-mix(in srgb, var(--accent) 70%, var(--line)); stroke-width: 2; transition: fill .15s; }
  .node.hub circle, .node:hover circle { fill: var(--accent); }
  .dim { opacity: .25; }
  .label { font-size: 12.5px; line-height: 1.3; text-align: center; color: var(--ink); overflow-wrap: anywhere; }
</style>
