<script lang="ts">
  // Small games for a focus-timer break (FocusTimer.svelte → "Play a small game"). They open only on a break and
  // close by themselves when the break ends, so they never take study time. The rules are in lib/games.ts.
  import { onDestroy, onMount } from "svelte";
  import { focus, clock } from "../lib/focus.svelte.ts";
  import { store } from "../lib/store.svelte.ts";
  import { newSnake, turnSnake, stepSnake, slide, addTile, newTiles, stuck, newPairs, type Dir, type Pt } from "../lib/games.ts";

  let { onclose }: { onclose: () => void } = $props();
  let dlg: HTMLDialogElement | undefined = $state();
  const GAMES = { snake: "Snake", tiles: "2048", pairs: "Pairs" } as const;
  let game = $state<keyof typeof GAMES>("snake");

  // Snake
  let snake = $state(newSnake());
  let playing = $state(false);
  let timer: ReturnType<typeof setInterval> | undefined;
  const stopSnake = () => { playing = false; clearInterval(timer); timer = undefined; };
  function runSnake() {
    if (snake.over) snake = newSnake();
    playing = true; clearInterval(timer);
    timer = setInterval(() => { stepSnake(snake); if (snake.over) stopSnake(); }, 140);
  }
  const at = (i: number): Pt => [i % snake.size, Math.floor(i / snake.size)];
  const cell = (i: number) => {
    const [x, y] = at(i);
    return snake.body[0]![0] === x && snake.body[0]![1] === y ? "head" : snake.body.some(p => p[0] === x && p[1] === y) ? "body" : snake.food?.[0] === x && snake.food[1] === y ? "food" : "";
  };

  // 2048
  let tiles = $state(newTiles()), tileScore = $state(0);
  const tilesOver = $derived(stuck(tiles));
  function move(d: Dir) { const r = slide(tiles, d); if (!r.moved) return; tiles = addTile(r.grid); tileScore += r.gained; }

  // Pairs
  let deck = $state(newPairs()), open = $state<number[]>([]), found = $state<number[]>([]), tries = $state(0);
  function flip(i: number) {
    if (open.length === 2 || open.includes(i) || found.includes(i)) return;
    open = [...open, i];
    if (open.length < 2) return;
    tries++;
    const [a, b] = open as [number, number];
    if (deck[a] === deck[b]) { found = [...found, a, b]; open = []; }
    else setTimeout(() => (open = []), 700);
  }
  const resetPairs = () => { deck = newPairs(); open = []; found = []; tries = 0; };

  const DIRS: Record<string, Pt> = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  const dirName = ([x, y]: Pt): Dir => x < 0 ? "left" : x > 0 ? "right" : y < 0 ? "up" : "down";
  function keys(e: KeyboardEvent) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); dlg?.close(); return; }
    const d = DIRS[e.key.toLowerCase()];
    if (!d || game === "pairs") return;
    e.preventDefault(); e.stopPropagation();
    if (game === "snake") { turnSnake(snake, d); if (!playing) runSnake(); }
    else move(dirName(d));
  }
  const choose = (g: keyof typeof GAMES) => { stopSnake(); game = g; };

  onMount(() => { store.widgetOpen = true; dlg?.showModal(); }); // app shortcuts and the source page wait under the dialog
  onDestroy(() => { stopSnake(); store.widgetOpen = false; });
  // The break is over: back to work.
  $effect(() => { if (focus.phase === "focus") dlg?.close(); });
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (arrow keys play, Escape closes) -->
<dialog class="games" bind:this={dlg} aria-label="Break games" onclose={() => { stopSnake(); onclose(); }} onkeydown={keys}>
  <header>
    <div class="tabs" role="tablist" aria-label="Game">
      {#each Object.entries(GAMES) as [id, name] (id)}
        <button role="tab" aria-selected={game === id} class:sel={game === id} onclick={() => choose(id as keyof typeof GAMES)}>{name}</button>
      {/each}
    </div>
    <span class="left" role="timer" title="Break time left">{clock(focus.left)} left</span>
    <button class="quiet tiny" onclick={() => dlg?.close()}>Close</button>
  </header>

  {#if game === "snake"}
    <div class="snake" style="--n:{snake.size}" aria-label="Snake board">
      {#each { length: snake.size * snake.size } as _, i}<i class={cell(i)}></i>{/each}
    </div>
    <div class="row"><span>Score {snake.score}{snake.over ? " · game over" : ""}</span><span class="spacer"></span>
      {#if !playing}<button class="small" onclick={runSnake}>{snake.over ? "Play again" : "Start"}</button>{:else}<button class="small" onclick={stopSnake}>Pause</button>{/if}</div>
    <p class="how">Arrow keys or WASD steer. Eat the dots; do not hit the walls or yourself.</p>
  {:else if game === "tiles"}
    <div class="tiles" aria-label="2048 board">
      {#each tiles as v, i (i)}<i class:has={v} style="--v:{Math.log2(v || 1)}">{v || ""}</i>{/each}
    </div>
    <div class="row"><span>Score {tileScore}{tilesOver ? " · no moves left" : ""}</span><span class="spacer"></span>
      <button class="small" onclick={() => { tiles = newTiles(); tileScore = 0; }}>New game</button></div>
    <p class="how">Arrow keys or WASD slide every tile. Two equal tiles that touch join into one.</p>
  {:else}
    <div class="pairs" aria-label="Pairs board">
      {#each deck as face, i (i)}
        {@const up = open.includes(i) || found.includes(i)}
        <button class:up class:found={found.includes(i)} aria-label={up ? face : "Hidden card"} onclick={() => flip(i)}>{up ? face : ""}</button>
      {/each}
    </div>
    <div class="row"><span>{found.length === deck.length ? `All pairs in ${tries} tries` : `Tries ${tries}`}</span><span class="spacer"></span>
      <button class="small" onclick={resetPairs}>New game</button></div>
    <p class="how">Turn two cards at a time and find the pairs.</p>
  {/if}
  <p class="rest">A game is a light break. Standing up or looking far away rests your mind more.</p>
</dialog>

<style>
  .games { width: min(24rem, calc(100vw - 2rem)); padding: 1rem 1.1rem; border: 1px solid var(--line); border-radius: var(--r); background: var(--surface); color: var(--ink); }
  .games::backdrop { background: rgb(0 0 0 / .45); }
  header { display: flex; align-items: center; gap: .5rem; margin-bottom: .8rem; }
  .tabs { display: flex; gap: 4px; }
  .tabs button { padding: 4px 10px; font-size: .78rem; border-radius: 99px; border: 1px solid transparent; background: none; color: var(--muted); }
  .tabs .sel { border-color: var(--line); color: var(--ink); background: color-mix(in srgb, var(--ink) 5%, var(--surface)); }
  .left { margin-left: auto; font: 600 .78rem var(--mono); color: var(--muted); font-variant-numeric: tabular-nums; }
  .row { display: flex; align-items: center; gap: .5rem; margin-top: .6rem; font-size: .82rem; }
  .spacer { flex: 1; }
  .how, .rest { margin: .5rem 0 0; font-size: .75rem; color: var(--muted); line-height: 1.4; }
  .rest { border-top: 1px solid var(--line); padding-top: .5rem; }
  .snake { display: grid; grid-template-columns: repeat(var(--n), 1fr); aspect-ratio: 1; gap: 1px; padding: 4px; border-radius: 10px; background: color-mix(in srgb, var(--ink) 6%, var(--surface)); }
  .snake i { border-radius: 3px; }
  .snake .body { background: color-mix(in srgb, var(--accent) 70%, var(--surface)); }
  .snake .head { background: var(--accent); }
  .snake .food { background: var(--ok, #4c9a58); border-radius: 50%; }
  .tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; aspect-ratio: 1; padding: 6px; border-radius: 10px; background: color-mix(in srgb, var(--ink) 8%, var(--surface)); }
  .tiles i { display: grid; place-items: center; font: 700 1.2rem var(--mono); font-style: normal; border-radius: 8px; background: color-mix(in srgb, var(--ink) 4%, var(--surface)); }
  .tiles .has { background: color-mix(in srgb, var(--accent) calc(min(var(--v), 7) * 8%), var(--surface)); color: var(--ink); }
  .pairs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .pairs button { aspect-ratio: 1; justify-content: center; padding: 0; font-size: 1.5rem; border-radius: 10px; border: 1px solid var(--line); background: color-mix(in srgb, var(--ink) 7%, var(--surface)); }
  .pairs .up { background: var(--surface); }
  .pairs .found { opacity: .55; }
</style>
