<script module lang="ts">
  // Only one board talks: a board that starts playing silences any other open board (two replies' boards, or one
  // reopened), whose play loop would otherwise take turns with it, line by line.
  let talking = 0, boards = 0;
</script>

<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import Md from "./Md.svelte";
  import BoardGraph from "./BoardGraph.svelte";
  import VoicePicker from "./VoicePicker.svelte";
  import { math } from "../lib/md.ts";
  import { ICONS } from "../../../sage/board-icons.ts";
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
  const me = ++boards;
  let fallback = false, run = 0, pulse = $state(0), lastTarget = "";
  let surface = $state<HTMLElement>();
  let arrows = $state<{ id: string; d: string; label?: string; lx: number; ly: number; color: string }[]>([]);
  let cursor = $state({ x: 20, y: 20 });

  const scene = $derived(board.scenes[pos.scene]);
  const step = $derived(scene?.steps[pos.step]);
  const flat = $derived(ps.findIndex((p) => p.scene === pos.scene && p.step === pos.step));
  // A restrained palette from the app theme: ink, the accent, and the theme's red and amber; only green is its own, mixed toward ink.
  const COLORS = { ink: "var(--ink)", blue: "var(--accent)", red: "var(--block)", green: "color-mix(in srgb, #2e9e5b 72%, var(--ink))", yellow: "var(--prec)" };
  const cells = $derived(scene?.elements.filter((e) => e.type !== "arrow").length ?? 0);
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
    const my = ++run; talking = me; playing = true; finished = false; held = null;
    const mine = () => my === run && (talking === me || ((playing = false), false));
    const start = ps.findIndex((p) => p.scene === from.scene && p.step === from.step);
    for (let i = start; i < ps.length; i++) {
      const p = ps[i]!;
      if (i > start && store.prefs.boardPause) { held = p; playing = false; return; }
      // A breath between lines and a longer one between scenes: time to look at what was just drawn.
      if (i > start) { await sleep(p.scene !== ps[i - 1]!.scene ? 1100 : 450); if (!mine()) return; }
      go(p, true);
      const say = board.scenes[p.scene]!.steps[p.step]!.say;
      const ahead = ps.slice(i + 1, i + 3).map((q) => board.scenes[q.scene]!.steps[q.step]!.say);
      const ok = await tts.narrate(say, ahead);
      if (!mine()) return;
      fallback = !ok;
      if (!ok) { notice = true; captions = true; await sleep(Math.max(1500, say.length * 55)); if (!mine()) return; }
    }
    playing = false; finished = true; tts.stop();
  }

  function toggle() {
    if (finished) { const p = { scene: 0, step: 0 }; seek(p); return play(p); }
    if (!playing) return play(held ?? pos);
    if (fallback) { run++; playing = false; } else if (tts.paused) tts.resume(); else tts.pause();
  }
  // While held after a step, → says the next step instead of only showing it.
  const label = $derived(finished ? "Replay" : playing && !tts.paused ? "Pause" : held ? "Play next step" : "Play");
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
    if (e.key === "Escape" && full) full = false;
    else if (e.target instanceof HTMLInputElement || (e.target instanceof HTMLButtonElement && e.key === " ")) return;
    else if (e.key === " ") toggle();
    else if (e.key === "ArrowRight") forward();
    else if (e.key === "ArrowLeft") seek(prev(ps, pos));
    else return;
    e.preventDefault();
  }

  type Box = { x: number; y: number; w: number; h: number };
  // Every element's box in one pass (one query, one rect each), keyed by id.
  function boxes() {
    const b = surface!.getBoundingClientRect(), m = new Map<string, Box>();
    for (const n of surface!.querySelectorAll<HTMLElement>("[data-id]")) { const r = n.getBoundingClientRect(); m.set(n.dataset.id!, { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height }); }
    return m;
  }
  // Point on the box edge, seen from its centre toward (tx, ty), with a 4px gap.
  function edge(r: Box, tx: number, ty: number): [number, number] {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, dx = tx - cx, dy = ty - cy;
    const t = Math.min((r.w / 2 + 4) / Math.abs(dx || 1e-6), (r.h / 2 + 4) / Math.abs(dy || 1e-6));
    return [cx + dx * t, cy + dy * t];
  }

  let rects = new Map<string, Box>();
  // Hidden elements keep their place, so a scene's layout (and its arrows) changes only with the scene or the board's
  // size: measured then, not on every step.
  function layout() {
    if (!surface || !scene) return;
    rects = boxes();
    arrows = scene.elements.flatMap((e) => {
      const ra = e.from ? rects.get(e.from) : undefined, rb = e.to ? rects.get(e.to) : undefined;
      if (e.type !== "arrow" || !ra || !rb) return [];
      const [x0, y0] = edge(ra, rb.x + rb.w / 2, rb.y + rb.h / 2), [x1, y1] = edge(rb, ra.x + ra.w / 2, ra.y + ra.h / 2);
      const cx = (x0 + x1) / 2 - (y1 - y0) * 0.12, cy = (y0 + y1) / 2 + (x1 - x0) * 0.12;
      return [{ id: e.id, d: `M${x0} ${y0}Q${cx} ${cy} ${x1} ${y1}`, label: e.text, lx: (x0 + x1) / 4 + cx / 2, ly: (y0 + y1) / 4 + cy / 2, color: col(e.color) }];
    });
    aim();
  }
  // The pointer goes to what this step is about.
  function aim() {
    if (!scene) return;
    const shown = scene.elements.filter((e) => e.type !== "arrow" && vis.has(e.id));
    const id = step?.point ?? shown[shown.length - 1]?.id;
    const r = id ? rects.get(id) : undefined;
    if (r && id) { cursor = { x: r.x + r.w * 0.85, y: r.y + r.h * 0.8 }; if (id !== lastTarget) { lastTarget = id; pulse++; } }
  }

  onMount(() => {
    go(pos, false);
    tts.prefetch(ps.map((p) => board.scenes[p.scene]!.steps[p.step]!.say)); // the whole script, in order, while step 1 plays
    // Opened by the learner's click: start talking at once, with the keys on the board.
    surface?.closest<HTMLElement>("section")?.focus({ preventScroll: true });
    void play(pos);
    let frame = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(layout); });
    ro.observe(surface!);
    document.fonts?.ready.then(layout);
    return () => { ro.disconnect(); cancelAnimationFrame(frame); };
  });
  const sceneNo = $derived(pos.scene);
  $effect(() => { void sceneNo; void full; tick().then(layout); });
  $effect(() => { void vis; void step; untrack(aim); });
  // run++ ends this board's play loop too: without it, a board that was closed or swapped (inline ↔ stage) went on
  // narrating its next steps over the new board's voice.
  onDestroy(() => { run++; tts.stop(); });

  // The timeline: one tick per step, grouped by scene; a tick jumps there.
  const starts = $derived(board.scenes.reduce<number[]>((a, s, i) => [...a, i ? a[i - 1]! + board.scenes[i - 1]!.steps.length : 0], []));
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<section class="wb" class:full class:stage tabindex="0" aria-label="Whiteboard: {board.title}" onkeydown={onkey}>
  <div class="fit">
    <div class="board">
      <div class="surface" bind:this={surface} role="img" aria-label={scene?.heading}>
        <!-- A new scene eases in (the old one used to vanish in one frame): the board turns a page, it does not cut. -->
        {#key pos.scene}
        <h3 class="turn"><span>{scene?.heading}</span></h3>
        <div class="area turn {scene?.layout}" style:--n={cells}>
          {#each scene?.elements ?? [] as e (e.id)}
            {#if e.type !== "arrow"}
              <div class="el {e.type}" class:on={vis.has(e.id)} class:wipe={anim.has(e.id)} class:mark={step?.mark?.includes(e.id)} data-id={e.id} style:--c={col(e.color)}>
                {#if e.type === "math"}{@html math(e.tex ?? "", true)}
                {:else if e.type === "code"}<pre>{e.code}</pre>
                {:else if e.type === "graph"}<BoardGraph el={e} colors={COLORS} />
                {:else if e.type === "table"}<table>{#if e.head?.length}<thead><tr>{#each e.head as h}<th><Md text={h} inline /></th>{/each}</tr></thead>{/if}<tbody>{#each e.rows ?? [] as r}<tr>{#each r as c}<td><Md text={c} inline /></td>{/each}</tr>{/each}</tbody></table>
                {:else if e.type === "icon"}<span class="glyphs" class:many={(e.count ?? 1) > 1} role="img" aria-label="{e.count ?? 1} × {e.label ?? e.icon ?? e.text}">{#each { length: e.count ?? 1 } as _}{#if e.icon && ICONS[e.icon]}<svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{@html ICONS[e.icon]}</svg>{:else}<span>{e.text}</span>{/if}{/each}</span>{#if e.label}<span class="pcap"><Md text={e.label} inline /></span>{/if}
                {:else if e.type === "image"}<img src={e.src} alt={e.text || e.query || ""} loading="eager" />{#if e.text}<span class="pcap"><Md text={e.text} inline /></span>{/if}<span class="credit">{e.credit}</span>
                {:else if e.type === "list"}<ul>{#each e.items ?? [] as it}<li><Md text={it} inline /></li>{/each}</ul>
                {:else}<Md text={e.text ?? ""} inline />{/if}
              </div>
            {/if}
          {/each}
        </div>
        {/key}
        <svg class="over" aria-hidden="true">
          <defs><marker id="head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10" fill="none" stroke="context-stroke" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></marker></defs>
          {#each arrows as a (a.id)}
            <g class="arrow" class:on={vis.has(a.id)}>
              <path d={a.d} pathLength="1" class:draw={anim.has(a.id)} stroke={a.color} marker-end="url(#head)" />
              {#if a.label}<text x={a.lx} y={a.ly - 6} fill={a.color} text-anchor="middle">{a.label}</text>{/if}
            </g>
          {/each}
        </svg>
        <div class="cursor" style:transform="translate3d({cursor.x}px, {cursor.y}px, 0)" aria-hidden="true">
          {#key pulse}<i class="ring"></i>{/key}
          <svg width="22" height="22" viewBox="0 0 20 20"><path d="M3 2.5L3 16.5L7 13L10 19.5L12.5 18.5L9.5 12L15 12Z" fill="rgb(0 0 0 / .25)" /><path d="M2 1L2 15L6 11.5L9 18L11.5 17L8.5 10.5L14 10.5Z" fill="#1d1d1f" stroke="#fff" stroke-width="1.3" stroke-linejoin="round" /></svg>
        </div>
      </div>
      {#if captions && step?.say}
        {#key `${pos.scene}.${pos.step}`}<p class="cap">{step.say}</p>{/key}
      {/if}
    </div>
  </div>
  <p class="sr-only" aria-live="polite">{captions ? step?.say ?? "" : ""}</p>

  <div class="transport">
    <button class="play" onclick={toggle} aria-label={label} title="{label} (Space)">
      {#if playing && !tts.paused}<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2" fill="currentColor" /><rect x="14" y="5" width="4" height="14" rx="1.2" fill="currentColor" /></svg>
      {:else if finished}<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4h4" /></svg>
      {:else}<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor" /></svg>{/if}
    </button>
    <button class="ic" onclick={() => seek(prev(ps, pos))} aria-label="Back one step" title="Back (←)" disabled={flat <= 0}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg></button>
    <button class="ic" onclick={forward} aria-label="Next step" title="Next (→)" disabled={flat >= ps.length - 1}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></button>
    <div class="track" role="group" aria-label="Steps">
      {#each board.scenes as sc, si}
        <div class="scene" style:flex={sc.steps.length} title={sc.heading}>
          {#each sc.steps as _, k}
            {@const n = starts[si]! + k}
            <button class="tick" class:done={n < flat} class:now={n === flat} aria-label="Scene {si + 1}, step {k + 1}" aria-current={n === flat ? "step" : undefined} onclick={() => seek({ scene: si, step: k })}></button>
          {/each}
        </div>
      {/each}
    </div>
    <span class="where" aria-hidden="true">{pos.scene + 1}·{pos.step + 1}</span>
    <button class="ic" onclick={replayScene} aria-label="Replay scene" title="Replay this scene"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4h4" /></svg></button>
    <button class="ic" class:active={store.prefs.boardPause} onclick={pauseEach} aria-pressed={store.prefs.boardPause} aria-label="Pause each step" title="Stop after each step until you press Play or →"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h10M4 12h10M4 17h6" /><path d="M18 9v8M21 9v8" /></svg></button>
    <button class="ic txt" class:active={captions} onclick={() => (captions = !captions)} aria-pressed={captions} aria-label="Captions" title="Captions">CC</button>
    <button class="ic txt rate" onclick={() => tts.faster()} aria-label="Speaking speed {store.prefs.tts.rate} times" title="Speaking speed (click for faster)">{store.prefs.tts.rate}×</button>
    <VoicePicker />
    <button class="ic" onclick={() => (full = !full)} aria-label={full ? "Leave full window" : "Full window"} title={full ? "Leave full window (Esc)" : "Full window"}>
      {#if full}<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /></svg>
      {:else}<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>{/if}
    </button>
    <button class="ic" onclick={close} aria-label="Close whiteboard" title="Close"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
  </div>
  {#if notice}<p class="note">No voice: showing captions</p>{/if}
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
    <button type="submit" disabled={!question.trim()} aria-label="Ask"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg></button>
  </form>
</section>

<style>
  /* A real board: a framed dot-grid surface, marker-style headings, captions over the board like video subtitles,
     and one transport bar with a step timeline. Nothing on it uses SVG filters or animated shadows: every frame
     stays cheap, even in full window. */
  .wb { --hand: var(--font); --gap: 3cqw; max-width: 52rem; margin: .9rem 0; outline: none; display: flex; flex-direction: column; gap: .6rem; }
  .wb.full { position: fixed; inset: 0; z-index: 1000; max-width: none; margin: 0; padding: 1rem 1.25rem; background: var(--surface); align-items: center; }
  .wb.stage { height: 100%; max-width: none; margin: 0; align-items: center; }
  /* Full and stage: the board takes all the height the controls leave, at 16:10 (width = 1.6 × height). */
  .wb.full .fit, .wb.stage .fit { flex: 1; min-height: 0; width: 100%; container-type: size; display: grid; place-items: center; }
  .wb.full .board { width: min(100cqw, 160cqh); }
  /* Whiteboard view: the board fills the whole area (no fixed 16:10 frame that left half the screen empty). */
  .wb.stage .board { width: 100%; height: 100%; }
  .wb.stage .surface { aspect-ratio: auto; height: 100%; }
  .wb.full .transport, .wb.stage .transport, .wb.full .ask, .wb.stage .ask, .wb.stage .asks, .wb.full .asks { max-width: min(100%, 60rem); }
  .wb.stage .asks { max-height: 7rem; }
  .fit { width: 100%; }
  .board { position: relative; width: 100%; container-type: inline-size; }
  .surface {
    position: relative; width: 100%; aspect-ratio: 16 / 10; box-sizing: border-box; overflow: hidden; container-type: size;
    display: flex; flex-direction: column; gap: .75rem; padding: 4.5cqh 4cqw 9cqh;
    border-radius: 18px; border: 1px solid color-mix(in srgb, var(--ink) 14%, var(--line));
    background: radial-gradient(circle, color-mix(in srgb, var(--ink) 13%, transparent) 1px, transparent 1.4px) 0 0 / 2.4cqw 2.4cqw, var(--paper);
    box-shadow: inset 0 0 0 7px color-mix(in srgb, var(--ink) 4%, var(--paper)), inset 0 0 0 8px color-mix(in srgb, var(--ink) 9%, transparent), 0 24px 60px -36px rgb(0 0 0 / .7);
    font-family: var(--hand); color: var(--ink);
  }
  h3 { margin: 0; font-size: clamp(1.1rem, 4.4cqw, 2.8rem); font-weight: 700; line-height: 1.15; letter-spacing: .005em; }
  h3 span { background: linear-gradient(transparent 62%, color-mix(in srgb, var(--accent) 38%, transparent) 62%, color-mix(in srgb, var(--accent) 38%, transparent) 92%, transparent 92%); padding: 0 .15em; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
  /* One grid for every layout: equal cells, one gap, content centred in its cell. */
  .area { flex: 1; min-height: 0; display: flex; gap: var(--gap); align-items: center; justify-content: center; }
  .rows { flex-direction: column; align-items: stretch; }
  .columns > * { flex: 1; }
  /* flow: numbered, left to right, at most 4 to a row, wide gaps for the arrows between. */
  .flow { display: grid; grid-template-columns: repeat(min(var(--n), 4), minmax(0, 1fr)); align-content: center; justify-items: center; column-gap: calc(var(--gap) * 2); row-gap: var(--gap); counter-reset: step; }
  .flow > :not(.note, .math, .code, .table) { counter-increment: step; position: relative; }
  .flow > :not(.note, .math, .code, .table)::before { content: counter(step); position: absolute; left: -.5em; top: -.7em; z-index: 1; width: 1.4em; height: 1.4em; display: grid; place-items: center; border-radius: 50%; background: var(--c); color: var(--paper); font: 700 .6em/1 var(--font); }
  .grid { display: grid; grid-template-columns: repeat(var(--cols, 2), minmax(0, 1fr)); align-content: center; justify-items: center; }
  .grid:has(:nth-child(5)) { --cols: 3; }
  /* hub: the first element in the middle, the others around it (a concept web); arrows join them. */
  .hub { display: grid; grid-template: 1fr auto 1fr / 1fr auto 1fr; place-items: center; gap: 3cqh 6cqw; }
  .hub > :first-child { grid-area: 2 / 2; font-size: 1.15em; }
  .hub > :nth-child(2) { grid-area: 1 / 2; } .hub > :nth-child(3) { grid-area: 2 / 3; } .hub > :nth-child(4) { grid-area: 3 / 2; } .hub > :nth-child(5) { grid-area: 2 / 1; }
  .hub > :nth-child(6) { grid-area: 1 / 1; } .hub > :nth-child(7) { grid-area: 3 / 3; }
  .el { visibility: hidden; font-size: clamp(.95rem, 3cqw, 2rem); line-height: 1.3; padding: .15rem .4rem; border-radius: 6px; text-wrap: balance; max-width: 100%; }
  .el.on { visibility: visible; }
  .box { border: 2px solid var(--c); border-radius: 14px; padding: .55rem 1rem; text-align: center; font-weight: 600; background: color-mix(in srgb, var(--c) 9%, var(--paper)); }
  .text, .list, .math { color: var(--c); }
  /* Plain keyword text in its colour. */
  .text { font-weight: 600; }
  .note { max-width: 22em; padding: .6rem .9rem; background: color-mix(in srgb, var(--prec) 14%, var(--paper)); color: var(--ink); border: 1px solid color-mix(in srgb, var(--prec) 45%, var(--paper)); border-radius: 8px; }
  .icon { padding: 0; text-align: center; display: grid; justify-items: center; gap: .3em; } .icon .pcap { font-size: .62em; }
  /* Flat line icons in the element's colour, on one soft tile. */
  .glyphs { display: block; padding: .35em; border-radius: 22%; color: var(--c); background: color-mix(in srgb, var(--c) 10%, var(--paper)); line-height: 0; }
  .glyph { width: clamp(2.4rem, 8cqw, 5.5rem); height: clamp(2.4rem, 8cqw, 5.5rem); }
  /* A counted group (ten cows): smaller icons in rows of up to 5, so the count reads at a glance. */
  .glyphs.many { display: grid; grid-template-columns: repeat(5, auto); justify-content: center; gap: .25em; background: none; padding: 0; }
  .glyphs.many .glyph { width: clamp(1.5rem, 4.4cqw, 3rem); height: clamp(1.5rem, 4.4cqw, 3rem); }
  .image { display: grid; justify-items: center; gap: .2rem; padding: .35rem; background: #fff; border: 1px solid var(--line); border-radius: 10px; }
  .image img { display: block; max-width: min(100%, 26cqw); max-height: 34cqh; object-fit: contain; }
  .rows .image img, .columns .image img { max-width: min(100%, 40cqw); }
  .pcap { font-size: .7em; color: var(--ink); } .credit { font: .55rem/1.2 var(--font); color: var(--muted); max-width: 26cqw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .list ul { margin: 0; padding-left: 1.2em; }
  .list li { margin: .15em 0; }
  .list li::marker { content: "✓  "; color: var(--accent); }
  .code { background: var(--surface); border: 1px solid var(--line); font-family: var(--font); }
  .code pre { margin: 0; font: .8rem/1.45 var(--mono, ui-monospace, Consolas, monospace); white-space: pre-wrap; text-align: left; }
  .math { text-align: center; font-family: var(--font); }
  .graph { width: min(100%, 34rem); padding: 0; }
  .table table { border-collapse: collapse; font-size: .62em; color: var(--c); }
  .table th, .table td { border: 1.5px solid color-mix(in srgb, var(--c) 45%, var(--line)); padding: .25em .6em; text-align: left; }
  .table th { background: color-mix(in srgb, var(--c) 10%, var(--paper)); font-weight: 650; }
  .mark { background: linear-gradient(transparent 8%, color-mix(in srgb, var(--sun) 34%, transparent) 8%, color-mix(in srgb, var(--sun) 34%, transparent) 94%, transparent 94%); }
  .wipe { animation: wipe .55s cubic-bezier(.3, .7, .3, 1) both; }
  @keyframes wipe { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
  .over { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .arrow { visibility: hidden; }
  .arrow.on { visibility: visible; }
  .arrow path { fill: none; stroke-width: 2.6; stroke-linecap: round; }
  .arrow path.draw { stroke-dasharray: 1; animation: draw .65s ease-out both; }
  @keyframes draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
  /* A paper halo keeps arrow labels readable where they cross a line or a box. */
  .arrow text { font-size: clamp(12px, 2.2cqw, 22px); font-family: var(--hand); paint-order: stroke; stroke: var(--paper); stroke-width: 5px; stroke-linejoin: round; }
  .cursor { position: absolute; left: 0; top: 0; width: 0; height: 0; pointer-events: none; transition: transform .5s cubic-bezier(.4, 0, .2, 1); will-change: transform; }
  .cursor svg { position: absolute; left: -2px; top: -1px; }
  .ring { position: absolute; left: -11px; top: -11px; width: 22px; height: 22px; border-radius: 50%; border: 2px solid var(--accent); opacity: 0; animation: ring .6s .5s ease-out; }
  @keyframes ring { 0% { opacity: .9; transform: scale(.4); } 100% { opacity: 0; transform: scale(1.9); } }
  /* Captions sit over the board's lower edge, like subtitles. */
  .cap { position: absolute; left: 50%; bottom: 3.2%; transform: translateX(-50%); width: max-content; max-width: 78%; margin: 0; padding: .4em .85em; border-radius: 10px;
    background: rgb(12 12 14 / .78); color: #f5f5f7; font: 500 clamp(.72rem, 2.1cqw, 1.25rem)/1.4 var(--font); text-align: center; pointer-events: none; animation: cap .25s ease-out; }
  @keyframes cap { from { opacity: 0; transform: translate(-50%, 4px); } to { opacity: 1; transform: translate(-50%, 0); } }
  /* Only the heading moves: the area fades in place, because arrows and the cursor are laid out from its measured boxes. */
  h3.turn { animation: turn .5s cubic-bezier(.2, .7, .2, 1) both; }
  .area.turn { animation: fadein .45s ease-out .08s both; }
  @keyframes turn { from { opacity: 0; transform: translateX(18px); } }
  @keyframes fadein { from { opacity: 0; } }
  :global([data-reduced-motion]) .wb * { animation: none !important; transition: none !important; }

  .transport { display: flex; align-items: center; gap: .3rem; width: 100%; max-width: 52rem; padding: .35rem .5rem .35rem .4rem; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); box-shadow: 0 6px 18px -12px rgb(0 0 0 / .45); }
  .transport button { font: inherit; padding: 0; border: 0; background: transparent; color: var(--muted); cursor: pointer; display: grid; place-items: center; }
  .play { width: 2.5rem; height: 2.5rem; flex: none; border-radius: 50%; background: var(--primary) !important; color: var(--on-primary) !important; transition: transform .12s; }
  .play:hover { transform: scale(1.06); }
  .ic { width: 2rem; height: 2rem; flex: none; border-radius: 50%; transition: background .12s, color .12s; }
  .ic:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--ink); }
  .ic:disabled { opacity: .35; cursor: default; }
  .ic.active { color: var(--accent); background: var(--accent-soft); }
  .ic.txt { font-size: .7rem; font-weight: 700; letter-spacing: .04em; }
  .ic.rate { width: auto; min-width: 2rem; padding: 0 .4rem; border-radius: 1rem; font-variant-numeric: tabular-nums; letter-spacing: 0; }
  .track { flex: 1; min-width: 6rem; display: flex; gap: .45rem; padding: 0 .5rem; }
  .scene { display: flex; gap: 3px; min-width: 0; }
  .tick { flex: 1; height: 1.4rem; padding: 0; position: relative; }
  .tick::before { content: ""; position: absolute; left: 0; right: 0; top: 50%; height: 5px; margin-top: -2.5px; border-radius: 3px; background: color-mix(in srgb, var(--ink) 14%, transparent); transition: background .2s, height .15s, margin .15s; }
  .tick:hover::before { background: color-mix(in srgb, var(--ink) 30%, transparent); }
  .tick.done::before { background: color-mix(in srgb, var(--accent) 70%, transparent); }
  .tick.now::before { background: var(--accent); height: 9px; margin-top: -4.5px; }
  .where { font-size: .72rem; color: var(--muted); font-variant-numeric: tabular-nums; min-width: 2rem; text-align: center; }
  .note { margin: 0; font-size: .8rem; color: var(--muted); }
  .asks, .ask { width: 100%; max-width: 52rem; }
  .asks { display: grid; gap: .35rem; max-height: 14rem; overflow-y: auto; }
  .asks .q { margin: .3rem 0 0; justify-self: end; max-width: 80%; padding: .35rem .75rem; border-radius: 14px 14px 4px 14px; background: var(--accent-soft); font-size: .85rem; font-weight: 500; }
  .asks .a { margin: 0; font-size: .9rem; } .asks .a :global(p) { margin: .1rem 0; } .asks .err { color: var(--block); }
  .ask { display: flex; align-items: center; gap: .35rem; padding: .25rem .3rem .25rem .9rem; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); transition: border-color .12s, box-shadow .12s; }
  .ask:focus-within { border-color: color-mix(in srgb, var(--accent) 70%, var(--line)); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); }
  .ask input { flex: 1; min-width: 0; font: inherit; font-size: .88rem; padding: .35rem 0; border: 0; outline: none; background: transparent; color: var(--ink); box-shadow: none; }
  .ask button { width: 2rem; height: 2rem; padding: 0; flex: none; display: grid; place-items: center; border: 0; border-radius: 50%; background: var(--primary); color: var(--on-primary); cursor: pointer; }
  .ask button:disabled { opacity: .35; cursor: default; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
