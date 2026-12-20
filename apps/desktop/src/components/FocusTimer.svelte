<script lang="ts">
  // Focus timer in the sidebar (Settings → Theme → "Focus timer"). The timer itself is lib/focus.svelte.ts.
  import { focus, PLANS, clock, type Plan } from "../lib/focus.svelte.ts";
  import BreakGames from "./BreakGames.svelte";
  let games = $state(false);
  const NAME = { focus: "Focus", break: "Short break", long: "Long break" } as const;
  const share = $derived(1 - focus.left / focus.total);
</script>

<section class="timer" class:on={focus.running} class:rest={focus.phase !== "focus"} aria-label="Focus timer">
  <div class="ring" style="--p:{share}" aria-hidden="true"></div>
  <div class="meta">
    <span class="title">{NAME[focus.phase]} <span class="count" title="Focus blocks done today">· {focus.done} done</span></span>
    <span class="time" role="timer" aria-live="off">{clock(focus.left)}</span>
  </div>
  <div class="ctrl">
    <button class="play" title="{focus.running ? 'Pause' : 'Start'} (Ctrl+Shift+F)" aria-label={focus.running ? "Pause the focus timer" : "Start the focus timer"} onclick={() => focus.toggle()}>
      {#if focus.running}<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="5.5" y="4.5" width="3" height="11" rx="1" /><rect x="11.5" y="4.5" width="3" height="11" rx="1" /></svg>
      {:else}<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 4.9v10.2a.8.8 0 0 0 1.2.7l8-5.1a.8.8 0 0 0 0-1.4l-8-5.1a.8.8 0 0 0-1.2.7z" /></svg>{/if}
    </button>
    <button class="skip" title="Restart this block" aria-label="Restart this block" onclick={() => focus.reset()}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10a5.5 5.5 0 1 0 1.7-4M4.5 3.5V6.5h3" /></svg></button>
    <button class="skip" title={focus.phase === "focus" ? "End this block and take the break" : "End the break"} aria-label="Skip to the next block" onclick={() => focus.skip()}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M14.5 5v10M5 5.6v8.8a.6.6 0 0 0 .9.5l6.5-4.4a.6.6 0 0 0 0-1L5.9 5a.6.6 0 0 0-.9.6z" /></svg></button>
  </div>
  {#if focus.phase !== "focus"}<p class="tip">{focus.tip} <button class="game" onclick={() => (games = true)}>Play a small game</button></p>{/if}
  {#if games}<BreakGames onclose={() => (games = false)} />{/if}
  <div class="plans" role="radiogroup" aria-label="Block length">
    {#each Object.entries(PLANS) as [id, p] (id)}
      <button role="radio" aria-checked={focus.plan === id} class:sel={focus.plan === id} title="{p.about} Long break after every 4 blocks." onclick={() => focus.setPlan(id as Plan)}>{p.label}</button>
    {/each}
  </div>
</section>

<style>
  .timer { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; grid-template-areas: "ring meta ctrl" "tip tip tip" "plans plans plans"; align-items: center; gap: 8px 10px;
    margin: 6px 0 2px; padding: 10px; border: 1px solid var(--line); border-radius: 14px; background: color-mix(in srgb, var(--ink) 3%, var(--surface)); }
  .ring { grid-area: ring; width: 44px; height: 44px; border-radius: 50%;
    background: radial-gradient(closest-side, color-mix(in srgb, var(--ink) 3%, var(--surface)) 74%, transparent 76%), conic-gradient(var(--accent) calc(var(--p) * 360deg), color-mix(in srgb, var(--ink) 10%, transparent) 0); }
  .rest .ring { background: radial-gradient(closest-side, color-mix(in srgb, var(--ink) 3%, var(--surface)) 74%, transparent 76%), conic-gradient(var(--ok, #4c9a58) calc(var(--p) * 360deg), color-mix(in srgb, var(--ink) 10%, transparent) 0); }
  .meta { grid-area: meta; display: grid; gap: 1px; min-width: 0; }
  .title { font-size: .78rem; font-weight: 600; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .count { font-weight: 400; }
  .time { font: 600 1.25rem/1.1 var(--mono); font-variant-numeric: tabular-nums; color: var(--ink); }
  .ctrl { grid-area: ctrl; display: flex; align-items: center; gap: 2px; }
  .ctrl button { padding: 0; border: none; justify-content: center; }
  .play { width: 32px; height: 32px; border-radius: 50%; background: var(--ink); color: var(--paper); }
  .play svg { width: 16px; height: 16px; fill: currentColor; }
  .play:hover:not(:disabled) { background: var(--ink); transform: scale(1.06); }
  .skip { width: 26px; height: 26px; border-radius: 50%; background: none; color: var(--muted); }
  .skip svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  .skip:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 7%, transparent); color: var(--ink); }
  .tip { grid-area: tip; margin: 0; font-size: .76rem; color: var(--muted); line-height: 1.4; }
  .game { display: inline; padding: 0; border: none; background: none; font: inherit; color: var(--accent); text-decoration: underline; text-underline-offset: 2px; }
  .plans { grid-area: plans; display: flex; gap: 4px; }
  .plans button { flex: 1; justify-content: center; padding: 5px 0; font-size: .72rem; border-radius: 99px; border: 1px solid transparent; background: none; color: var(--muted); }
  .plans button:hover:not(:disabled) { color: var(--ink); background: color-mix(in srgb, var(--ink) 6%, transparent); }
  .plans .sel { border-color: var(--line); color: var(--ink); background: var(--surface); }
</style>
