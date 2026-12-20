<script lang="ts">
  // A worked example where each step stays hidden until the learner tries it: type your attempt, then the step's
  // result and reason appear and the next step opens. Graded (in a question card), all steps show with a box each and
  // nothing is revealed: the attempts leave as text for the grader.
  import { stepsAnswer, type Steps } from "../../../sage/widget-practice.ts";
  import Md from "./Md.svelte";

  type S = { tries?: string[]; open?: number };
  let { w, s = $bindable({} as S), graded = false, text = $bindable(""), started = $bindable(false) }: { w: Steps; s?: S; graded?: boolean; text?: string; started?: boolean } = $props();
  // open: steps revealed so far
  function init() { s.tries = w.steps.map(() => ""); s.open = 0; }
  if (!s.tries) init();
  $effect(() => { text = stepsAnswer(w, s.tries!); started = s.tries!.some(t => t.trim()); });
  const shown = $derived(graded ? w.steps.length : Math.min(s.open! + 1, w.steps.length));
  function stuck(i: number) { if (!s.tries![i]!.trim()) s.tries![i] = "(not sure)"; s.open = Math.max(s.open!, i + 1); }
</script>

<div class="steps">
  <div class="problem"><Md text={w.problem} /></div>
  <ol>
    {#each w.steps.slice(0, shown) as st, i}
      {@const open = !graded && s.open! > i}
      <li>
        <div class="prompt"><Md text={st.prompt} inline /></div>
        {#if open}
          <p class="mine"><span class="tiny muted">You</span> {s.tries![i]}</p>
          <div class="result"><Md text={st.answer} />{#if st.why}<p class="why"><Md text={st.why} inline /></p>{/if}</div>
        {:else}
          <div class="try">
            <input bind:value={s.tries![i]} aria-label="Step {i + 1}: your attempt" autocomplete="off" />
            {#if !graded}
              <button type="button" class="small" disabled={!s.tries![i]!.trim()} onclick={() => (s.open = Math.max(s.open!, i + 1))}>Show the step</button>
              <button type="button" class="quiet small" onclick={() => stuck(i)}>I'm not sure</button>
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ol>
</div>

<style>
  .steps { display: grid; gap: .6rem; }
  .problem { padding: .5rem .75rem; border-left: 3px solid var(--accent); background: var(--surface); }
  ol { margin: 0; padding-left: 1.4rem; display: grid; gap: .8rem; }
  .prompt { font-weight: 500; }
  .try { display: flex; gap: .4rem; flex-wrap: wrap; margin-top: .3rem; }
  .try input { flex: 1; min-width: 12rem; }
  .mine { margin: .25rem 0 0; color: var(--muted); }
  .result { margin-top: .25rem; padding: .35rem .7rem; border-left: 3px solid var(--ok); background: var(--ok-soft); animation: rise .25s var(--ease) both; }
  .result :global(p) { margin: .15rem 0; }
  .why { color: var(--muted); font-size: .9rem; }
  @keyframes rise { from { opacity: 0; transform: translateY(4px); } }
  :global([data-reduced-motion]) .result { animation: none; }
</style>
