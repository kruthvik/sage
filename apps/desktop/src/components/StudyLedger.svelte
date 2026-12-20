<script lang="ts">
  // Journal entries and T-accounts to fill in, as online accounting homework lays them out (account cell, debit and
  // credit columns). Rows may come in any order; the check counts a row right when account and amount match a key line.
  // worked: lines appear one at a time with their reason, then the learner tries it blank. Graded (in a question
  // card), nothing is checked here: the work leaves as text (apps/sage/widget-practice.ts) for the grader.
  import { blankRow, checkEntry, ledgerAnswer, money, tRows, type Ledger, type Row } from "../../../sage/widget-practice.ts";
  import Md from "./Md.svelte";

  type S = { mode?: string; shown?: number; rows?: Row[][]; t?: Record<string, { d: string[]; c: string[] }>[]; checked?: boolean; reveal?: boolean };
  let { w, s = $bindable({} as S), graded = false, text = $bindable(""), started = $bindable(false) }: { w: Ledger; s?: S; graded?: boolean; text?: string; started?: boolean } = $props();
  const mode = $derived(s.mode ?? w.mode);
  const tee = $derived(w.layout === "t-account");
  const given = (e: number, i: number) => mode === "fill" && !tee && !!w.entries[e]!.lines[i]!.given;
  const total = $derived(w.entries.reduce((n, e) => n + e.lines.length, 0));

  function init() {
    s.rows = w.entries.map((e, ei) => e.lines.map((l, i) => given(ei, i) ? { account: l.account, debit: money(l.debit), credit: money(l.credit) } : blankRow()));
    // A T per account; each side has a slot for every key amount on it, and at least one.
    s.t = w.entries.map(e => Object.fromEntries([...new Set(e.lines.map(l => l.account))].map(a => {
      const mine = e.lines.filter(l => l.account === a);
      return [a, { d: Array(Math.max(1, mine.filter(l => l.debit).length)).fill(""), c: Array(Math.max(1, mine.filter(l => l.credit).length)).fill("") }];
    })));
    s.checked = false; s.reveal = false;
  }
  if (!s.rows) { init(); s.shown = 1; }

  const rowsOf = (e: number) => (tee ? tRows(s.t![e]!) : s.rows![e]!);
  const results = $derived(s.checked ? w.entries.map((e, i) => checkEntry(rowsOf(i), e)) : []);
  $effect(() => {
    text = mode === "worked" ? "" : ledgerAnswer(w, w.entries.map((_, e) => rowsOf(e)));
    started = mode !== "worked" && w.entries.some((_, e) => (tee ? tRows(s.t![e]!) : s.rows![e]!.filter((_, i) => !given(e, i))).some(r => r.account.trim() || r.debit.trim() || r.credit.trim()));
  });
  const offset = (e: number) => w.entries.slice(0, e).reduce((n, x) => n + x.lines.length, 0);
  function tryBlank() { s.mode = "blank"; init(); }
  const accountsOf = (e: number) => Object.keys(s.t![e]!);
</script>

<div class="ledger">
  {#each w.entries as e, ei}
    <section class="entry" aria-label={e.label ?? `Entry ${ei + 1}`}>
      {#if e.label}<p class="label"><Md text={e.label} inline /></p>{/if}
      {#if mode === "worked"}
        <table>
          <thead><tr><th scope="col">Account titles and explanation</th><th scope="col" class="n">Debit</th><th scope="col" class="n">Credit</th></tr></thead>
          <tbody>
            {#each e.lines as l, i}{#if offset(ei) + i < (s.shown ?? 1)}
              <tr class="shown"><td class:credit={!l.debit}>{l.account}{#if l.why}<span class="why"><Md text={l.why} inline /></span>{/if}</td><td class="n">{money(l.debit)}</td><td class="n">{money(l.credit)}</td></tr>
            {/if}{/each}
          </tbody>
        </table>
      {:else if tee}
        <div class="ts">
          {#each accountsOf(ei) as a}
            <div class="t"><div class="tname">{a}</div>
              <div class="tbody">
                <div class="side"><span class="tiny muted">Debit</span>{#each s.t![ei]![a]!.d as _, k}<input class="n" inputmode="decimal" bind:value={s.t![ei]![a]!.d[k]} aria-label="{a}, debit {k + 1}" />{/each}</div>
                <div class="side r"><span class="tiny muted">Credit</span>{#each s.t![ei]![a]!.c as _, k}<input class="n" inputmode="decimal" bind:value={s.t![ei]![a]!.c[k]} aria-label="{a}, credit {k + 1}" />{/each}</div>
              </div>
            </div>
          {/each}
        </div>
      {:else}
        <table>
          <thead><tr><th scope="col">Account titles and explanation</th><th scope="col" class="n">Debit</th><th scope="col" class="n">Credit</th></tr></thead>
          <tbody>
            {#each s.rows![ei]! as r, i}
              {@const fixed = given(ei, i)}
              <tr class:ok={results[ei]?.right[i]} class:bad={s.checked && !results[ei]?.right[i] && (r.account || r.debit || r.credit)}>
                <td class:credit={!!r.credit.trim() && !r.debit.trim()}>
                  {#if fixed}{r.account}
                  {:else if w.accounts}<select bind:value={r.account} aria-label="Account, line {i + 1}"><option value="">Account…</option>{#each w.accounts as a}<option>{a}</option>{/each}</select>
                  {:else}<input bind:value={r.account} aria-label="Account, line {i + 1}" />{/if}
                </td>
                <td class="n">{#if fixed}{r.debit}{:else}<input class="n" inputmode="decimal" bind:value={r.debit} aria-label="Debit, line {i + 1}" />{/if}</td>
                <td class="n">{#if fixed}{r.credit}{:else}<input class="n" inputmode="decimal" bind:value={r.credit} aria-label="Credit, line {i + 1}" />{/if}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
      {#if mode !== "worked"}
        {@const c = checkEntry(rowsOf(ei), e)}
        <p class="sum" class:good={c.balanced} aria-live="polite">
          {#if c.debits || c.credits}Debits {c.debits} · Credits {c.credits} — {c.balanced ? "balanced" : "not balanced yet"}{:else}Debits must equal credits.{/if}
          {#if results[ei]}<strong>{results[ei]!.missing === 0 && !results[ei]!.wrong ? " All lines right." : ` ${results[ei]!.right.filter(Boolean).length} of ${e.lines.length} lines right.`}</strong>{/if}
        </p>
      {/if}
      {#if s.reveal && mode !== "worked"}
        <table class="key" aria-label="Answer">
          <tbody>{#each e.lines as l}<tr><td class:credit={!l.debit}>{l.account}</td><td class="n">{money(l.debit)}</td><td class="n">{money(l.credit)}</td></tr>{/each}</tbody>
        </table>
      {/if}
    </section>
  {/each}

  <div class="row">
    {#if mode === "worked"}
      {#if (s.shown ?? 1) < total}<button type="button" class="small" onclick={() => (s.shown = (s.shown ?? 1) + 1)}>Show next line</button>
      {:else}<button type="button" class="small primary" onclick={tryBlank}>Now try it blank</button>{/if}
    {:else if !graded}
      <button type="button" class="small" onclick={() => (s.checked = true)}>Check</button>
      <button type="button" class="quiet small" onclick={() => (s.reveal = !s.reveal)}>{s.reveal ? "Hide answer" : "Show answer"}</button>
      <button type="button" class="quiet small" onclick={init}>Clear</button>
    {/if}
  </div>
</div>

<style>
  .ledger { display: grid; gap: .9rem; }
  .entry { display: grid; gap: .35rem; }
  .label { margin: 0; font-weight: 600; }
  table { border-collapse: collapse; width: 100%; background: var(--surface); }
  th, td { border: 1px solid var(--line); padding: .25rem .45rem; text-align: left; vertical-align: top; }
  thead th { background: var(--accent-soft); font-weight: 600; font-size: .85rem; }
  .n { text-align: right; width: 7.5rem; font-variant-numeric: tabular-nums; }
  td.credit { padding-left: 1.8rem; }
  td input, td select { width: 100%; border: none; background: transparent; padding: .2rem; }
  td:focus-within, .side input:focus { outline: 2px solid var(--accent); outline-offset: -2px; }
  tr.ok td { background: var(--ok-soft); }
  tr.bad td { background: var(--block-soft); }
  .shown { animation: pop .25s var(--ease) both; }
  @keyframes pop { from { opacity: 0; transform: translateY(-3px); } }
  :global([data-reduced-motion]) .shown { animation: none; }
  .why { display: block; font-size: .85rem; color: var(--muted); }
  .sum { margin: 0; font-size: .85rem; color: var(--muted); font-variant-numeric: tabular-nums; }
  .sum.good { color: var(--ok); }
  .key { opacity: .85; }
  .ts { display: flex; flex-wrap: wrap; gap: .8rem; }
  .t { min-width: 11rem; background: var(--surface); }
  .tname { text-align: center; font-weight: 600; padding: .25rem .5rem; border-bottom: 2px solid var(--ink); }
  .tbody { display: grid; grid-template-columns: 1fr 1fr; }
  .side { display: grid; gap: .2rem; padding: .3rem; align-content: start; }
  .side.r { border-left: 2px solid var(--ink); }
  .side input { width: 100%; border: 1px solid var(--line); padding: .2rem .35rem; }
  .row { display: flex; gap: .4rem; flex-wrap: wrap; }
</style>
