<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import Md from "./Md.svelte";
  import { math } from "../lib/md.ts";
  import { speechText, tts } from "../lib/tts.svelte.ts";
  import { next, positions, prev, visibleAt, type Board, type Pos } from "../lib/board.ts";
  import { store, type Side } from "../lib/store.svelte.ts";

  // stage: whiteboard view (Chat.svelte), where the board fills the space above the chat.
  let { board, asks, onclose, onquestion, stage = false }: { board: Board; asks: Side[]; onclose: () => void; onquestion: (q: string, at: string) => void; stage?: boolean } = $props();
  let question = $state("");
  const spoken = new Set<string>(untrack(() => asks.map((s) => s.id))); // answers already on screen when the board opens are not read again

  const ps = $derived(positions(board));
  let pos = $state<Pos>({ scene: 0, step: 0 });
  let vis = $state(new Set<string>());
  let anim = $state(new Set<string>());
  let playing = $state(false), finished = $state(false), captions = $state(true), full = $state(false), notice = $state(false);
  let fallback = false, run = 0, pulse = $state(0), lastTarget = "";
  let surface = $state<HTMLElement>();
  let arrows = $state<{ id: string; d: string; label?: string; lx: number; ly: number; color: string }[]>([]);
  let cursor = $state({ x: 20, y: 20 });

  const scene = $derived(board.scenes[pos.scene]);
  const step = $derived(scene?.steps[pos.step]);
  const flat = $derived(ps.findIndex((p) => p.scene === pos.scene && p.step === pos.step));
  const COLORS = { ink: "var(--ink)", blue: "#2f6fdb", red: "#d64545", green: "#2e9e5b", yellow: "#d9a400" };
  const col = (c?: string) => COLORS[(c ?? "ink") as keyof typeof COLORS];
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const reduced = () => document.documentElement.hasAttribute("data-reduced-motion");

  // Only elements that were not visible before animate in; a new scene animates everything.
  function go(p: Pos, animate: boolean) {
    const v = visibleAt(board.scenes[p.scene]!, p.step);
    const same = p.scene === pos.scene;
    anim = animate && !reduced() ? new Set([...v].filter((id) => !same || !vis.has(id))) : new Set();
    vis = v; pos = p;
  }

  // Seeking keeps the audio still being made for later steps (hush, not stop): moving around stays instant.
  function seek(p: Pos | undefined) {
    if (!p) return;
    run++; tts.hush(); playing = false; finished = false; held = null; go(p, false);
  }

  // "Pause after each step": the next step waits here until Play or →.
  let held = $state<Pos | null>(null);
  async function play(from: Pos) {
    const my = ++run; playing = true; finished = false; held = null;
    const start = ps.findIndex((p) => p.scene === from.scene && p.step === from.step);
    for (let i = start; i < ps.length; i++) {
      const p = ps[i]!;
      if (i > start && store.prefs.boardPause) { held = p; playing = false; return; }
      if (i > start && p.scene !== ps[i - 1]!.scene) { await sleep(600); if (my !== run) return; }
      go(p, true);
      const say = board.scenes[p.scene]!.steps[p.step]!.say;
      const ahead = ps.slice(i + 1, i + 3).map((q) => board.scenes[q.scene]!.steps[q.step]!.say);
      const ok = await tts.narrate(say, ahead);
      if (my !== run) return;
      fallback = !ok;
      if (!ok) { notice = true; captions = true; await sleep(Math.max(1500, say.length * 55)); if (my !== run) return; }
    }
    playing = false; finished = true; tts.stop();
  }

  function toggle() {
    if (finished) { const p = { scene: 0, step: 0 }; seek(p); return play(p); }
    if (!playing) return play(held ?? pos);
    if (fallback) { run++; playing = false; } else if (tts.paused) tts.resume(); else tts.pause();
  }
  // While held after a step, → says the next step instead of only showing it.
  const label = $derived(finished ? "Replay" : playing && !tts.paused ? "Pause" : held ? "Next step" : "Play");
  function forward() { if (held) void play(held); else seek(next(ps, pos)); }
  function pauseEach() { store.prefs.boardPause = !store.prefs.boardPause; store.savePrefs(); }
  function replayScene() { const p = { scene: pos.scene, step: 0 }; seek(p); play(p); }
  // The walkthrough stops on the current step while Sage answers; Play goes on from there.
  function ask(e: SubmitEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    seek(pos);
    onquestion(q, `${scene?.heading}: ${step?.say ?? ""}`);
    question = "";
  }
  // Each new answer is read aloud once, unless the walkthrough is playing again.
  $effect(() => {
    for (const s of asks) {
      if (s.a === undefined || spoken.has(s.id)) continue;
      spoken.add(s.id);
      if (!s.error && !playing) void tts.narrate(speechText(s.a));
    }
  });
  function close() { run++; tts.stop(); onclose(); }

  function onkey(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || (e.target instanceof HTMLButtonElement && e.key === " ")) return;
    if (e.key === " ") toggle();
    else if (e.key === "ArrowRight") forward();
    else if (e.key === "ArrowLeft") seek(prev(ps, pos));
    else if (e.key === "Escape" && full) full = false;
    else return;
    e.preventDefault();
  }

  const node = (id?: string) => (id ? [...(surface?.querySelectorAll<HTMLElement>("[data-id]") ?? [])].find((n) => n.dataset.id === id) : undefined);
  function rel(n: HTMLElement) {
    const b = surface!.getBoundingClientRect(), r = n.getBoundingClientRect();
    return { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height };
  }
  // Point on the box edge, seen from its centre toward (tx, ty), with a 4px gap.
  function edge(r: ReturnType<typeof rel>, tx: number, ty: number): [number, number] {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, dx = tx - cx, dy = ty - cy;
    const t = Math.min((r.w / 2 + 4) / Math.abs(dx || 1e-6), (r.h / 2 + 4) / Math.abs(dy || 1e-6));
    return [cx + dx * t, cy + dy * t];
  }

  function measure() {
    if (!surface || !scene) return;
    arrows = scene.elements.flatMap((e) => {
      const a = node(e.from), b = node(e.to);
      if (e.type !== "arrow" || !a || !b) return [];
      const ra = rel(a), rb = rel(b);
      const [x0, y0] = edge(ra, rb.x + rb.w / 2, rb.y + rb.h / 2), [x1, y1] = edge(rb, ra.x + ra.w / 2, ra.y + ra.h / 2);
      const cx = (x0 + x1) / 2 - (y1 - y0) * 0.12, cy = (y0 + y1) / 2 + (x1 - x0) * 0.12;
      return [{ id: e.id, d: `M${x0} ${y0}Q${cx} ${cy} ${x1} ${y1}`, label: e.text, lx: (x0 + x1) / 4 + cx / 2, ly: (y0 + y1) / 4 + cy / 2, color: col(e.color) }];
    });
    const shown = scene.elements.filter((e) => e.type !== "arrow" && vis.has(e.id));
    const id = step?.point ?? shown[shown.length - 1]?.id;
    const n = node(id);
    if (n && id) { const r = rel(n); cursor = { x: r.x + r.w * 0.85, y: r.y + r.h * 0.8 }; if (id !== lastTarget) { lastTarget = id; pulse++; } }
  }

  onMount(() => {
    go(pos, false);
    tts.prefetch(ps.map((p) => board.scenes[p.scene]!.steps[p.step]!.say)); // the whole script, in order, while step 1 plays
    // Opened by the learner's click: start talking at once, with the keys on the board.
    surface?.closest<HTMLElement>("section")?.focus({ preventScroll: true });
    void play(pos);
    const ro = new ResizeObserver(measure);
    ro.observe(surface!);
    document.fonts?.ready.then(measure);
    return () => ro.disconnect();
  });
  $effect(() => { pos; full; vis; tick().then(measure); });
  onDestroy(() => tts.stop());
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<section class="wb" class:full class:stage tabindex="0" aria-label="Whiteboard: {board.title}" onkeydown={onkey}>
  <div class="fit">
  <div class="surface" bind:this={surface} role="img" aria-label={scene?.heading}>
    <h3>{scene?.heading}</h3>
    <div class="stage {scene?.layout}">
      {#each scene?.elements ?? [] as e (e.id)}
        {#if e.type !== "arrow"}
          <div class="el {e.type}" class:on={vis.has(e.id)} class:wipe={anim.has(e.id)} class:mark={step?.mark?.includes(e.id)} data-id={e.id} style:--c={col(e.color)}>
            {#if e.type === "math"}{@html math(e.tex ?? "", true)}
            {:else if e.type === "code"}<pre>{e.code}</pre>
            {:else if e.type === "list"}<ul>{#each e.items ?? [] as it}<li><Md text={it} inline /></li>{/each}</ul>
            {:else}<Md text={e.text ?? ""} inline />{/if}
          </div>
        {/if}
      {/each}
    </div>
    <svg class="over" aria-hidden="true">
      <defs>
        <filter id="rough"><feTurbulence baseFrequency="0.02" numOctaves="2" result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale="2" /></filter>
        <marker id="head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10" fill="none" stroke="context-stroke" stroke-width="1.8" /></marker>
      </defs>
      <g filter="url(#rough)">
        {#each arrows as a (a.id)}
          <g class="arrow" class:on={vis.has(a.id)}>
            <path d={a.d} pathLength="1" class:draw={anim.has(a.id)} stroke={a.color} marker-end="url(#head)" />
            {#if a.label}<text x={a.lx} y={a.ly - 6} fill={a.color} text-anchor="middle">{a.label}</text>{/if}
          </g>
        {/each}
      </g>
    </svg>
    <div class="cursor" style:transform="translate({cursor.x}px, {cursor.y}px)" aria-hidden="true">
      {#key pulse}<i class="ring"></i>{/key}
      <svg width="20" height="20" viewBox="0 0 20 20"><path d="M2 1L2 15L6 11.5L9 18L11.5 17L8.5 10.5L14 10.5Z" fill="#222" stroke="#fff" stroke-width="1.3" stroke-linejoin="round" /></svg>
    </div>
  </div>
  </div>

  <div class="bar">
    <button onclick={toggle} aria-label={label}>{label}</button>
    <button onclick={() => seek(prev(ps, pos))} aria-label="Back one step" disabled={flat <= 0}>←</button>
    <button onclick={forward} aria-label="Next step" disabled={flat >= ps.length - 1}>→</button>
    <button class:active={store.prefs.boardPause} onclick={pauseEach} aria-pressed={store.prefs.boardPause} title="Stop after each step until you press Play or →">Pause each step</button>
    <button onclick={replayScene} aria-label="Replay scene">Scene ↺</button>
    <span class="where">Scene {pos.scene + 1}/{board.scenes.length} · step {pos.step + 1}/{scene?.steps.length}</span>
    <button class:active={captions} onclick={() => (captions = !captions)} aria-pressed={captions} aria-label="Captions">CC</button>
    <button onclick={() => (full = !full)} aria-label={full ? "Leave full window" : "Full window"}>{full ? "Exit" : "Full"}</button>
    <button onclick={close} aria-label="Close whiteboard">Close</button>
  </div>
  {#if notice}<p class="note">No voice: showing captions</p>{/if}
  <div class="cap" aria-live="polite">{#if captions}{step?.say}{/if}</div>
  {#if asks.length}
    <div class="asks" aria-live="polite">
      {#each asks as s (s.id)}
        <p class="q">{s.q}</p>
        {#if s.a === undefined}<p class="a muted">Sage is answering…</p>
        {:else}<div class="a" class:err={s.error}><Md text={s.a} /></div>{/if}
      {/each}
    </div>
  {/if}
  <form class="ask" onsubmit={ask}>
    <input bind:value={question} placeholder="Ask about this step…" aria-label="Ask Sage about the whiteboard" maxlength="2000" />
    <button type="submit" disabled={!question.trim()}>Ask</button>
  </form>
</section>

<style>
  .wb { max-width: 48rem; margin: .75rem 0; outline: none; display: flex; flex-direction: column; gap: .5rem; }
  .wb.full { position: fixed; inset: 0; z-index: 1000; max-width: none; margin: 0; padding: .75rem; background: var(--surface); align-items: center; }
  .wb.stage { height: 100%; max-width: none; margin: 0; align-items: center; }
  /* Full and stage: the board takes all the height the controls leave, at 16:10 (width = 1.6 × height). */
  .wb.full .fit, .wb.stage .fit { flex: 1; min-height: 0; width: 100%; container-type: size; display: grid; place-items: center; }
  .wb.full .surface, .wb.stage .surface { width: min(100cqw, 160cqh); }
  .wb.full .cap, .wb.stage .cap { font-size: 1.05rem; text-align: center; max-width: 60rem; }
  .wb.stage .asks { max-height: 7rem; }
  .fit { width: 100%; }
  .surface { position: relative; width: 100%; aspect-ratio: 16 / 10; background: var(--paper); border: 1px solid var(--line); border-radius: var(--r); overflow: hidden; padding: 1rem 1.25rem; box-sizing: border-box; display: flex; flex-direction: column; gap: .75rem; container-type: size; font-family: "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive; color: var(--ink); }
  h3 { margin: 0; font-size: clamp(1.1rem, 4.2cqw, 2.6rem); font-weight: 600; text-decoration: underline wavy var(--accent-soft); text-underline-offset: 5px; }
  .stage { flex: 1; min-height: 0; display: flex; gap: 4cqw; align-items: center; justify-content: center; }
  .rows { flex-direction: column; align-items: stretch; }
  .columns > * { flex: 1; }
  .flow { flex-wrap: wrap; align-content: center; column-gap: 8cqw; } /* room for the arrows between boxes */
  .grid { display: grid; grid-template-columns: 1fr 1fr; align-content: center; }
  .el { visibility: hidden; font-size: clamp(.95rem, 2.9cqw, 1.9rem); line-height: 1.35; padding: .15rem .4rem; border-radius: 4px; }
  .el.on { visibility: visible; }
  .box { border: 2px solid var(--c); border-radius: 255px 15px 225px 15px / 15px 225px 15px 255px; padding: .5rem .9rem; text-align: center; background: color-mix(in srgb, var(--c) 7%, var(--paper)); }
  .text, .list, .math { color: var(--c); }
  .list ul { margin: 0; padding-left: 1.2rem; }
  .code { background: var(--surface); border: 1px solid var(--line); }
  .code pre { margin: 0; font: .8rem/1.4 ui-monospace, Consolas, monospace; white-space: pre-wrap; text-align: left; }
  .math { text-align: center; }
  .mark { background: color-mix(in srgb, var(--sun) 28%, transparent); box-shadow: 0 0 0 .25em color-mix(in srgb, var(--sun) 28%, transparent); }
  .wipe { animation: wipe .6s ease-out both; }
  @keyframes wipe { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
  .over { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .arrow { visibility: hidden; }
  .arrow.on { visibility: visible; }
  .arrow path { fill: none; stroke-width: 2.4; stroke-linecap: round; }
  .arrow path.draw { stroke-dasharray: 1; animation: draw .7s ease-out both; }
  @keyframes draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
  .arrow text { font-size: clamp(12px, 2.2cqw, 22px); font-family: inherit; }
  .cursor { position: absolute; left: 0; top: 0; width: 0; height: 0; pointer-events: none; transition: transform .55s ease-in-out; filter: drop-shadow(0 2px 2px rgb(0 0 0 / .35)); }
  .cursor svg { position: absolute; left: -2px; top: -1px; }
  .ring { position: absolute; left: -10px; top: -10px; width: 20px; height: 20px; border-radius: 50%; border: 2px solid var(--accent); opacity: 0; animation: ring .6s .55s ease-out; }
  @keyframes ring { 0% { opacity: .9; transform: scale(.4); } 100% { opacity: 0; transform: scale(1.8); } }
  :global([data-reduced-motion]) .wb * { animation: none !important; transition: none !important; }
  .bar { display: flex; flex-wrap: wrap; gap: .35rem; align-items: center; width: 100%; max-width: 48rem; }
  .bar button { font: inherit; font-size: .8rem; padding: .25rem .6rem; border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: var(--r); cursor: pointer; }
  .bar button:hover:not(:disabled) { background: var(--accent-soft); }
  .bar button:disabled { opacity: .4; cursor: default; }
  .bar .active { background: var(--accent-soft); }
  .where { margin: 0 auto 0 .4rem; font-size: .75rem; color: var(--muted); }
  .note, .cap { margin: 0; font-size: .8rem; color: var(--muted); }
  .cap { min-height: 1.2em; color: var(--ink); }
  .asks, .ask { width: 100%; max-width: 48rem; }
  .asks { display: grid; gap: .3rem; max-height: 14rem; overflow-y: auto; }
  .asks .q { margin: .3rem 0 0; font-weight: 600; font-size: .85rem; }
  .asks .a { margin: 0; font-size: .9rem; } .asks .a :global(p) { margin: .1rem 0; } .asks .err { color: var(--block); }
  .ask { display: flex; gap: .35rem; }
  .ask input { flex: 1; min-width: 0; font: inherit; font-size: .85rem; padding: .35rem .6rem; border: 1px solid var(--line); border-radius: var(--r); background: var(--surface); color: var(--ink); }
  .ask button { font: inherit; font-size: .8rem; padding: .25rem .8rem; border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: var(--r); cursor: pointer; }
  .ask button:disabled { opacity: .4; cursor: default; }
</style>
