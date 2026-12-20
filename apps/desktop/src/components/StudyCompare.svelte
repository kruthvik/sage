<script lang="ts">
  // Look-alike options side by side: a picture or icon, then a few short attributes each (clear-cutting and selective
  // cutting; trawling, longlines, purse seines). With cover, each attribute stays hidden until the learner guesses it.
  import QuestionPicture from "./QuestionPicture.svelte";
  import Md from "./Md.svelte";

  type W = Extract<import("../../../sage/study-widgets.ts").StudyWidget, { kind: "compare" }>;
  type S = { guess?: Record<string, string>; open?: Record<string, boolean> };
  let { w, s = $bindable({} as S) }: { w: W; s?: S } = $props();
  if (!s.guess) { s.guess = {}; s.open = {}; }
</script>

<div class="cards" style="--n: {w.options.length}">
  {#each w.options as o, i}
    <article class="card">
      {#if o.picture}<QuestionPicture picture={o.picture} />{:else if o.icon}<span class="icon" aria-hidden="true">{o.icon}</span>{/if}
      <h3>{o.name}</h3>
      <dl>
        {#each o.attrs as a, j}
          {@const k = `${i},${j}`}
          <dt>{a.label ?? ""}</dt>
          <dd>
            {#if !w.cover || s.open![k]}<Md text={a.text} inline />
            {:else}
              <span class="guess">
                <input bind:value={s.guess![k]} aria-label="{o.name}, {a.label ?? `attribute ${j + 1}`}: your guess" autocomplete="off" />
                <button type="button" class="quiet tiny" disabled={!s.guess![k]?.trim()} onclick={() => (s.open![k] = true)}>Show</button>
              </span>
            {/if}
          </dd>
        {/each}
      </dl>
    </article>
  {/each}
</div>

<style>
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(13rem, 100%), 1fr)); gap: .75rem; }
  .card { padding: .8rem .9rem; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--surface); display: grid; gap: .4rem; align-content: start; }
  .icon { font-size: 2rem; line-height: 1; }
  h3 { margin: 0; font: 600 1.05rem var(--display, inherit); color: var(--ink); }
  dl { margin: 0; display: grid; gap: .3rem; }
  dt { font: 500 .72rem var(--mono); color: var(--accent); }
  dt:empty { display: none; }
  dd { margin: 0; line-height: 1.4; }
  .guess { display: flex; gap: .3rem; }
  .guess input { flex: 1; min-width: 0; padding: .15rem .4rem; }
</style>
