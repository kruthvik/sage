<script lang="ts">
  // Optional study sounds (Settings → "Focus sounds"), made in the app with Web Audio: no files, no network.
  // Evidence, honestly: steady noise (brown or pink) masks distracting sound and helped attention in some studies,
  // most clearly for easily distracted learners; 40 Hz binaural beats showed small, inconsistent effects on attention
  // and memory in a 2019 meta-analysis. They are a comfort option, not a proven study boost.
  import { onDestroy } from "svelte";

  const KINDS = {
    brown: { label: "Brown noise", note: "Deep, steady rumble. Masks speech and room noise." },
    pink: { label: "Pink noise", note: "Softer than white noise, like steady rain." },
    gamma: { label: "40 Hz binaural beats", note: "Needs headphones: 200 Hz in one ear, 240 Hz in the other. Evidence for focus is mixed." },
  } as const;
  type Kind = keyof typeof KINDS;
  const load = (k: string, d: string) => { try { return localStorage.getItem(`sage.focus.${k}`) ?? d; } catch { return d; } };
  const keep = (k: string, v: string) => { try { localStorage.setItem(`sage.focus.${k}`, v); } catch { /* not kept: fine */ } };

  let open = $state(false), kind = $state<Kind>((load("kind", "brown") in KINDS ? load("kind", "brown") : "brown") as Kind);
  let volume = $state(Number(load("volume", "0.3")) || 0.3), playing = $state(false);
  let ac: AudioContext | null = null, gain: GainNode | null = null;

  function noise(c: AudioContext, type: "brown" | "pink") {
    const len = c.sampleRate * 4, buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (type === "brown") { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
        else { // Paul Kellet's pink filter
          b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
          b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
          d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
        }
      }
    }
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true; return src;
  }

  function start() {
    stop();
    ac = new AudioContext(); gain = ac.createGain(); gain.gain.value = volume; gain.connect(ac.destination);
    if (kind === "gamma") {
      const merge = ac.createChannelMerger(2);
      [200, 240].forEach((hz, ear) => { const o = ac!.createOscillator(); o.frequency.value = hz; o.connect(merge, 0, ear); o.start(); });
      const soft = ac.createGain(); soft.gain.value = 0.5; merge.connect(soft).connect(gain);
    } else { const src = noise(ac, kind); src.connect(gain); src.start(); }
    playing = true;
  }
  function stop() { void ac?.close(); ac = null; gain = null; playing = false; }
  const pick = (k: Kind) => { kind = k; keep("kind", k); if (playing) start(); };
  $effect(() => { if (gain && ac) gain.gain.setTargetAtTime(volume, ac.currentTime, 0.05); keep("volume", String(volume)); });
  onDestroy(stop);
</script>

<div class="focus">
  {#if open}
    <div class="pop" role="group" aria-label="Focus sounds">
      {#each Object.entries(KINDS) as [k, v]}
        <label class="opt"><input type="radio" name="focus-kind" checked={kind === k} onchange={() => pick(k as Kind)} />
          <span><b>{v.label}</b><br /><span class="tiny muted">{v.note}</span></span></label>
      {/each}
      <label class="tiny vol">Volume <input type="range" min="0" max="1" step="0.01" bind:value={volume} aria-label="Focus sound volume" /></label>
      <button class="small" class:primary={!playing} onclick={() => (playing ? stop() : start())}>{playing ? "Stop" : "Play"}</button>
    </div>
  {/if}
  <button class="quiet" class:on={playing} aria-expanded={open} title={playing ? `Playing: ${KINDS[kind].label}` : "Focus sounds"} onclick={() => (open = !open)}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15v-3a8 8 0 0 1 16 0v3" /><rect x="3" y="14" width="4" height="6" rx="1.5" /><rect x="17" y="14" width="4" height="6" rx="1.5" /></svg>
    Focus sounds{#if playing}<span class="tiny muted"> · on</span>{/if}
  </button>
</div>

<style>
  .focus { position: relative; padding: 0 .5rem; }
  .focus > button { width: 100%; justify-content: flex-start; gap: .45rem; }
  svg { width: 1rem; height: 1rem; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
  .pop { position: absolute; bottom: calc(100% + .3rem); left: .5rem; right: .5rem; z-index: 20; display: grid; gap: .45rem;
    background: var(--surface); border: 1px solid var(--line); border-radius: var(--r); padding: .6rem; box-shadow: 0 6px 24px rgb(0 0 0 / .15); }
  .opt { display: flex; gap: .45rem; align-items: flex-start; font-size: .85rem; cursor: pointer; }
  .vol { display: grid; gap: .2rem; }
</style>
