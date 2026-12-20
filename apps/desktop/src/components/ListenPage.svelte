<script lang="ts">
  // A listening recap (.listen.md, lib/listen.ts): Sage reads it aloud with your Read aloud voice and speed, marks the
  // line being said, and stops at each pause question until you show the answer and go on (pause-and-answer).
  import type { Tab } from "../lib/browser.svelte.ts";
  import { parseListen, type ListenItem, type ListenScript } from "../lib/listen.ts";
  import { openPath } from "../lib/os.ts";
  import { isTauri } from "../lib/pi.ts";
  import { store } from "../lib/store.svelte.ts";
  import { RATES, tts } from "../lib/tts.svelte.ts";

  let { tab, shown }: { tab: Tab; shown: boolean } = $props();
  let script = $state<ListenScript | null>(null), failed = $state(false), voiceFailed = $state(false);
  let at = $state<[number, number] | null>(null);       // the section and item being said
  let waiting = $state<[number, number] | null>(null);  // a pause question waiting for you
  let revealed = $state(false), playing = $state(false);
  let run = 0;

  $effect(() => {
    const file = tab.file, src = tab.src;
    const read = isTauri() && file
      ? import("@tauri-apps/api/core").then(core => core.invoke<ArrayBuffer>("read_study_file", { path: file }))
      : fetch(src).then(r => (r.ok ? r.arrayBuffer() : Promise.reject()));
    read.then(b => (script = parseListen(new TextDecoder().decode(b), tab.title)), () => (failed = true));
  });
  $effect(() => () => stop());

  const item = (s: number, k: number) => script?.parts[s]?.items[k];
  const spoken = (i: ListenItem) => ("say" in i ? i.say : i.pause);
  const after = (s: number, k: number) => (script?.parts ?? []).slice(s).flatMap((p, j) => p.items.slice(j ? 0 : k + 1)).slice(0, 3).map(spoken);

  async function play(from: [number, number]) {
    if (!script) return;
    const me = ++run;
    playing = true; waiting = null; revealed = false; voiceFailed = false;
    let [s, k] = from;
    while (me === run && s < script.parts.length) {
      const it = item(s, k);
      if (!it) { s++; k = 0; continue; }
      at = [s, k];
      const ok = await tts.narrate(spoken(it), after(s, k));
      if (me !== run) return;
      if (!ok) { voiceFailed = true; break; }
      if ("pause" in it) { waiting = [s, k]; playing = false; return; }
      k++;
    }
    if (me === run) { playing = false; if (!voiceFailed) at = null; }
  }
  function stop() { run++; tts.hush(); playing = false; }
  function reveal() {
    const w = waiting && item(...waiting);
    if (!w || !("pause" in w)) return;
    revealed = true; ++run;
    if (w.answer) void tts.narrate(w.answer);
  }
  const goOn = () => { if (waiting) void play([waiting[0], waiting[1] + 1]); };
  // Save audio / Save video: the whole recap as a .wav, or a slide video (.mp4, else .webm), beside the script
  // (src-tauri save_recap_audio). Each question gets 5 seconds of silence to answer out loud before its answer.
  let saving = $state(""), saved = $state(""), saveError = $state(""), cancel: AbortController | null = $state(null);
  async function save(video: boolean) {
    if (!script || !tab.file || saving) return;
    const head0 = script.title, ln = (heading: string, text: string, pause?: number, show = text) => ({ heading, text, pause, show });
    const lines = [ln(head0, head0, .6), ...script.parts.flatMap(p => { const h = p.title || head0; return [...(p.title ? [ln(h, p.title, .5)] : []),
      ...p.items.flatMap(i => "say" in i ? [ln(h, i.say)] : [ln(h, `Your turn. ${i.pause}`, 5, i.pause), ...(i.answer ? [ln(h + " · Answer", i.answer, 1)] : [])])]; })];
    const secs: number[] = [], what = video ? "video" : "audio";
    saveError = ""; saved = ""; saving = `Making the audio… 0 / ${lines.length}`;
    try {
      const blob = await tts.recordWav(lines, (n, s) => (secs.push(s), saving = `Making the audio… ${n} / ${lines.length}`));
      let body = blob, ext = "wav";
      if (video) {
        const { planSlides, recordVideo } = await import("../lib/video.ts");
        cancel = new AbortController();
        ({ blob: body, ext } = await recordVideo(blob, planSlides(lines, secs), (t, all) => (saving = `Recording the video… ${Math.round(t)} / ${Math.round(all)} s`), cancel.signal));
      }
      const { invoke } = await import("@tauri-apps/api/core");
      const head = JSON.stringify(tab.file).replace(/[\u007f-\uffff]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`); // headers are ASCII
      saved = await invoke<string>("save_recap_audio", new Uint8Array(await body.arrayBuffer()), { headers: { script: head, ext } });
    } catch (e) { const m = (e as Error)?.message ?? String(e); saveError = m === "cancelled" ? "" : `Could not save the ${what}: ${m}`; }
    saving = ""; cancel = null;
  }
  function setRate(r: number) { store.prefs.tts.rate = r; store.savePrefs(); tts.retune(); }
  const section = (d: 1 | -1) => { const s = Math.max(0, Math.min((script?.parts.length ?? 1) - 1, (at?.[0] ?? waiting?.[0] ?? 0) + d)); void play([s, 0]); };
</script>

<section class="listen" hidden={!shown} aria-label="Listening recap">
  <div class="controls">
    <button type="button" class="primary" disabled={!script} onclick={() => (playing ? (tts.paused ? tts.resume() : tts.pause()) : play(at ?? [0, 0]))}>
      {playing ? (tts.paused ? "Resume" : "Pause") : at ? "Play from here" : "Play"}</button>
    <button type="button" class="quiet" disabled={!script} aria-label="Previous section" title="Previous section" onclick={() => section(-1)}>⏮</button>
    <button type="button" class="quiet" disabled={!script} aria-label="Next section" title="Next section" onclick={() => section(1)}>⏭</button>
    {#if playing}<button type="button" class="quiet" onclick={stop}>Stop</button>{/if}
    <select aria-label="Speed" value={store.prefs.tts.rate} onchange={e => setRate(Number(e.currentTarget.value))}>
      {#each RATES as r}<option value={r}>{r}×</option>{/each}
    </select>
    <button type="button" class="quiet" title="Open file externally" onclick={() => tab.file && openPath(tab.file)}>Open externally</button>
    {#if isTauri() && tab.file}
      <button type="button" class="quiet" disabled={!script || !!saving} title="Save the whole recap as an audio file (.wav) to play anywhere" onclick={() => save(false)}>Save audio</button>
      <button type="button" class="quiet" disabled={!script || !!saving} title="Save the recap as a video with slides and the voice (.mp4). It records in real time." onclick={() => save(true)}>Save video</button>
      {#if saving}<span role="status">{saving}</span>{#if cancel}<button type="button" class="quiet" onclick={() => cancel?.abort()}>Cancel</button>{/if}
      {:else if saved}<button type="button" class="quiet" onclick={() => openPath(saved)}>Open the saved file</button>
      {:else if saveError}<span class="warn" role="status">{saveError}</span>{/if}
    {/if}
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to an independently scrolling transcript) -->
  <div class="paper" role="region" aria-label="Transcript" tabindex="0">
    {#if failed}<p role="status">Sage could not read this file. You can try opening the file externally.</p>
    {:else if !script}<p role="status">Loading…</p>
    {:else}
      <article class="sheet">
        <h1>{script.title}</h1>
        <p class="sub">Press Play and listen. At each question, stop and answer out loud, then show the answer. Click any line to start there.</p>
        {#if voiceFailed}<p class="warn" role="status">The voice could not play. Check Settings → Read aloud, then press Play.</p>{/if}
        {#each script.parts as p, s}
          {#if p.title}<h2>{p.title}</h2>{/if}
          <p class="text">
            {#each p.items as it, k}
              {#if "say" in it}<button type="button" class="line" class:now={at?.[0] === s && at?.[1] === k} onclick={() => play([s, k])}>{it.say}</button>{" "}{/if}
            {/each}
          </p>
          {#each p.items as it, k}
            {#if "pause" in it}
              <div class="pause" class:now={waiting?.[0] === s && waiting?.[1] === k}>
                <span class="label">Your turn</span>
                <p>{it.pause}</p>
                {#if waiting?.[0] === s && waiting?.[1] === k}
                  {#if revealed}<p class="answer">{it.answer || "No answer was written for this one."}</p>{/if}
                  <div class="row">
                    {#if !revealed}<button type="button" onclick={reveal}>Show answer</button>{/if}
                    <button type="button" class="primary" onclick={goOn}>Continue</button>
                  </div>
                {/if}
              </div>
            {/if}
          {/each}
        {/each}
      </article>
    {/if}
  </div>
</section>

<style>
  .listen { display: flex; flex: 1; flex-direction: column; min-height: 0; min-width: 0; color: var(--ink); }
  .listen[hidden] { display: none; }
  .controls { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; padding: .4rem .65rem; border-bottom: 1px solid var(--line); font-size: .82rem; }
  .controls button, .controls select { padding: .25rem .6rem; font-size: inherit; }
  .paper { flex: 1; min-height: 0; overflow-y: auto; padding: 1.2rem 1rem 2.5rem; background: color-mix(in srgb, var(--ink) 4%, var(--paper)); }
  .sheet { max-width: 44rem; margin: 0 auto; background: var(--paper); border: 1px solid var(--line); border-radius: 10px; padding: 2rem 2.4rem; line-height: 1.7; }
  h1 { font-size: 1.7em; line-height: 1.15; margin: 0 0 .3rem; color: var(--accent); }
  .sub { color: var(--muted); margin-top: 0; font-size: .9em; }
  h2 { margin: 1.6rem 0 .4rem; font-size: 1.15em; }
  .text { margin: 0 0 .6rem; }
  .line { all: unset; cursor: pointer; border-radius: 3px; transition: background-color .15s; }
  .line:hover { background: color-mix(in srgb, var(--accent) 10%, transparent); }
  .line:focus-visible { outline: 2px solid var(--accent); }
  .line.now { background: color-mix(in srgb, var(--accent) 22%, transparent); }
  .pause { margin: .6rem 0 1rem; padding: .7rem .9rem; border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--line)); background: var(--accent-soft, color-mix(in srgb, var(--accent) 8%, transparent)); border-radius: 8px; }
  .pause.now { box-shadow: 0 0 0 2px var(--accent); }
  .pause p { margin: .2rem 0; }
  .label { font: 600 .68rem/1 var(--mono); text-transform: uppercase; letter-spacing: .06em; color: var(--accent); }
  .answer { font-weight: 600; }
  .row { display: flex; gap: .4rem; margin-top: .5rem; }
  .warn { color: var(--danger, #b3412f); }
</style>
