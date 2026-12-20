<script lang="ts">
  // Focus sounds (Settings → Focus sounds): a small player in the sidebar. The sounds are made in the app with
  // Web Audio, so there are no files and no network.
  import { onDestroy } from "svelte";

  // beat: binaural beats, the difference in Hz between the ears (use headphones).
  const KINDS = {
    brown: { label: "Brown noise", sub: "Steady rumble" },
    pink: { label: "Pink noise", sub: "Soft and even" },
    white: { label: "White noise", sub: "Bright hiss, masks talk" },
    rain: { label: "Rain", sub: "Steady rain with drops" },
    ocean: { label: "Ocean waves", sub: "Slow swells" },
    wind: { label: "Wind", sub: "Gusts that come and go" },
    fire: { label: "Fireplace", sub: "Low crackle" },
    storm: { label: "Thunderstorm", sub: "Rain with far thunder" },
    stream: { label: "Stream", sub: "Water over stones" },
    night: { label: "Night crickets", sub: "Crickets on a quiet night" },
    fan: { label: "Fan", sub: "Soft steady whoosh" },
    cabin: { label: "Airplane cabin", sub: "Deep engine hum" },
    gamma: { label: "40 Hz beats", sub: "Use headphones", beat: 40 },
    alpha: { label: "10 Hz beats", sub: "Calm focus · headphones", beat: 10 },
    theta: { label: "6 Hz beats", sub: "Deep calm · headphones", beat: 6 },
  } as const satisfies Record<string, { label: string; sub: string; beat?: number }>;
  type Kind = keyof typeof KINDS;
  const ORDER = Object.keys(KINDS) as Kind[];
  const load = (k: string, d: string) => { try { return localStorage.getItem(`sage.focus.${k}`) ?? d; } catch { return d; } };
  const keep = (k: string, v: string) => { try { localStorage.setItem(`sage.focus.${k}`, v); } catch { /* not kept: fine */ } };

  let kind = $state<Kind>((ORDER.includes(load("kind", "brown") as Kind) ? load("kind", "brown") : "brown") as Kind);
  let volume = $state(Number(load("volume", "0.3")) || 0.3), playing = $state(false), listOpen = $state(false);
  let ac: AudioContext | null = null, gain: GainNode | null = null;

  // A 4-second looped buffer. Rain and fire add sparse drops or crackles on top of their noise.
  function noise(c: AudioContext, type: "brown" | "pink" | "white", specks: "drops" | "crackle" | "" = "") {
    const len = c.sampleRate * 4, buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (type === "white") d[i] = w * 0.35;
        else if (type === "brown") { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
        else { // Paul Kellet's pink filter
          b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
          b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
          d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
        }
      }
      if (specks) { // short decaying clicks at random places
        const rate = specks === "drops" ? 9 : 3, size = specks === "drops" ? 0.25 : 0.6, tail = specks === "drops" ? 300 : 900;
        for (let n = 0; n < rate * 4; n++) {
          const at = Math.floor(Math.random() * (len - tail)), amp = size * (0.3 + Math.random());
          for (let k = 0; k < tail; k++) d[at + k]! += amp * (Math.random() * 2 - 1) * Math.exp(-k / (tail / 5));
        }
      }
    }
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.start(); return src;
  }

  function start() {
    void ac?.close();
    ac = new AudioContext(); gain = ac.createGain(); gain.gain.value = volume; gain.connect(ac.destination);
    const c = ac, k = KINDS[kind];
    const lfo = (hz: number, depth: number, target: AudioParam) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = hz; g.gain.value = depth; o.connect(g).connect(target); o.start(); };
    const filter = (type: BiquadFilterType, hz: number) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = hz; return b; };
    if ("beat" in k) { // 200 Hz in one ear, 200 + beat in the other
      const merge = c.createChannelMerger(2);
      [200, 200 + k.beat].forEach((hz, ear) => { const o = c.createOscillator(); o.frequency.value = hz; o.connect(merge, 0, ear); o.start(); });
      const soft = c.createGain(); soft.gain.value = 0.5; merge.connect(soft).connect(gain);
    } else if (kind === "ocean") { // brown noise that swells and ebbs every ~10 s
      const swell = c.createGain(); swell.gain.value = 0.6; lfo(0.1, 0.4, swell.gain);
      noise(c, "brown").connect(filter("lowpass", 900)).connect(swell).connect(gain);
    } else if (kind === "wind") { // a band of pink noise whose pitch and strength drift
      const band = filter("bandpass", 600); band.Q.value = 0.8; lfo(0.05, 350, band.frequency);
      const gust = c.createGain(); gust.gain.value = 1.4; lfo(0.07, 0.6, gust.gain);
      noise(c, "pink").connect(band).connect(gust).connect(gain);
    } else if (kind === "rain") noise(c, "pink", "drops").connect(filter("highpass", 350)).connect(gain);
    else if (kind === "fire") noise(c, "brown", "crackle").connect(filter("lowpass", 2500)).connect(gain);
    else if (kind === "storm") { // rain, plus a low rumble that rolls in and out at uneven times (two slow LFOs)
      noise(c, "pink", "drops").connect(filter("highpass", 400)).connect(gain);
      const roll = c.createGain(); roll.gain.value = 0.5; lfo(0.031, 0.45, roll.gain); lfo(0.077, 0.25, roll.gain);
      noise(c, "brown").connect(filter("lowpass", 180)).connect(roll).connect(gain);
    } else if (kind === "stream") { // a band of pink noise whose pitch wobbles fast and unevenly: babbling water
      const band = filter("bandpass", 1400); band.Q.value = 0.9; lfo(1.7, 450, band.frequency); lfo(3.1, 250, band.frequency); lfo(0.4, 200, band.frequency);
      const level = c.createGain(); level.gain.value = 1.6; noise(c, "pink").connect(band).connect(level).connect(gain);
      noise(c, "brown").connect(filter("lowpass", 500)).connect(gain);
    } else if (kind === "night") { // two crickets (a 4.5 kHz tone pulsed fast, in chirps), one per side, on a soft night bed
      [[4400, 1.3, -0.6], [4700, 1.75, 0.6]].forEach(([hz, chirp, side]) => {
        const tone = c.createOscillator(); tone.frequency.value = hz!;
        const pulse = c.createGain(); pulse.gain.value = 0.5; const p = c.createOscillator(); p.type = "square"; p.frequency.value = 28; const pd = c.createGain(); pd.gain.value = 0.5; p.connect(pd).connect(pulse.gain); p.start();
        const gate = c.createGain(); gate.gain.value = 0.5; const g = c.createOscillator(); g.type = "square"; g.frequency.value = chirp!; const gd = c.createGain(); gd.gain.value = 0.5; g.connect(gd).connect(gate.gain); g.start();
        const soft = c.createGain(); soft.gain.value = 0.04; const pan = c.createStereoPanner(); pan.pan.value = side!;
        tone.connect(pulse).connect(gate).connect(soft).connect(pan).connect(gain!); tone.start();
      });
      const bed = c.createGain(); bed.gain.value = 0.5; noise(c, "brown").connect(filter("lowpass", 300)).connect(bed).connect(gain);
    } else if (kind === "fan") { // pink noise with the top cut off, and a slight slow wobble
      const air = c.createGain(); air.gain.value = 1.1; lfo(0.2, 0.06, air.gain);
      noise(c, "pink").connect(filter("lowpass", 900)).connect(air).connect(gain);
    } else if (kind === "cabin") { // strong low rumble plus a faint high air hiss
      const hiss = c.createGain(); hiss.gain.value = 0.12;
      noise(c, "brown").connect(filter("lowpass", 450)).connect(gain);
      noise(c, "pink").connect(filter("bandpass", 2500)).connect(hiss).connect(gain);
    }
    else noise(c, kind as "brown" | "pink" | "white").connect(gain);

    playing = true;
  }
  // Pause keeps the sound ready, so Play resumes at once.
  function toggle() {
    if (playing) { void ac?.suspend(); playing = false; }
    else if (ac) { void ac.resume(); playing = true; }
    else start();
  }
  function pick(k: Kind) { kind = k; keep("kind", k); void ac?.close(); ac = null; gain = null; if (playing) start(); }
  // Cover art: waves for the deep sounds, falling streaks for the bright ones, rings for the beats.
  const art = (k: Kind) => ("beat" in KINDS[k] || k === "night" ? "beats" : ["brown", "ocean", "fire", "stream", "cabin"].includes(k) ? "waves" : "streaks");
  const step = (d: number) => pick(ORDER[(ORDER.indexOf(kind) + d + ORDER.length) % ORDER.length]!);
  $effect(() => { if (gain && ac) gain.gain.setTargetAtTime(volume, ac.currentTime, 0.05); keep("volume", String(volume)); });
  onDestroy(() => { void ac?.close(); });
</script>

<section class="player" class:playing aria-label="Focus sounds">
  <div class="cover {kind} {art(kind)}" aria-hidden="true">
    {#if art(kind) === "waves"}
      <svg viewBox="0 0 48 48"><path d="M-2 30c8-5 14-5 22 0s14 5 22 0 8-4 8-4v26H-2z" opacity=".55" /><path d="M-2 36c8-4 14-4 22 0s14 4 22 0 8-3 8-3v19H-2z" /></svg>
    {:else if art(kind) === "streaks"}
      <svg viewBox="0 0 48 48">{#each [[9, 10], [20, 6], [33, 12], [14, 24], [27, 21], [39, 27], [8, 36], [22, 37], [35, 40]] as [x, y]}<rect x={x} y={y} width="1.6" height="5" rx=".8" />{/each}</svg>
    {:else}
      <svg viewBox="0 0 48 48"><circle cx="19" cy="24" r="10" /><circle cx="29" cy="24" r="10" /></svg>
    {/if}
  </div>
  <div class="meta">
    <span class="title">{KINDS[kind].label}</span>
    <span class="sub">{#if playing}<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>{/if}{KINDS[kind].sub}</span>
  </div>
  <div class="ctrl">
    <button class="skip" title="Previous sound" aria-label="Previous sound" onclick={() => step(-1)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5v10M15 5.6v8.8a.6.6 0 0 1-.9.5L7.6 10.5a.6.6 0 0 1 0-1L14.1 5a.6.6 0 0 1 .9.6z" /></svg></button>
    <button class="play" title={playing ? "Pause" : "Play"} aria-label={playing ? "Pause focus sound" : "Play focus sound"} onclick={toggle}>
      {#if playing}<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="5.5" y="4.5" width="3" height="11" rx="1" /><rect x="11.5" y="4.5" width="3" height="11" rx="1" /></svg>
      {:else}<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 4.9v10.2a.8.8 0 0 0 1.2.7l8-5.1a.8.8 0 0 0 0-1.4l-8-5.1a.8.8 0 0 0-1.2.7z" /></svg>{/if}
    </button>
    <button class="skip" title="Next sound" aria-label="Next sound" onclick={() => step(1)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M14.5 5v10M5 5.6v8.8a.6.6 0 0 0 .9.5l6.5-4.4a.6.6 0 0 0 0-1L5.9 5a.6.6 0 0 0-.9.6z" /></svg></button>
  </div>
  <button type="button" class="all quiet tiny" aria-expanded={listOpen} onclick={() => (listOpen = !listOpen)}>{listOpen ? "Hide sounds" : `All sounds (${ORDER.length})`}</button>
  {#if listOpen}
    <div class="list" role="radiogroup" aria-label="Focus sound">
      {#each ORDER as k}
        <button type="button" role="radio" aria-checked={k === kind} class:on={k === kind} title={KINDS[k].sub} onclick={() => { pick(k); if (!playing) start(); }}>
          <span class="dot {k} {art(k)}" aria-hidden="true"></span>{KINDS[k].label}
        </button>
      {/each}
    </div>
  {/if}
  <label class="vol">
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 8v4h3l4 3.2V4.8l-4 3.2z" />{#if volume > 0}<path class="wave" d="M13.5 7.5a3.5 3.5 0 0 1 0 5" />{/if}{#if volume > .5}<path class="wave" d="M15.6 5.4a6.5 6.5 0 0 1 0 9.2" />{/if}</svg>
    <input type="range" min="0" max="1" step="0.01" bind:value={volume} style="--v:{volume * 100}%" aria-label="Focus sound volume" />
  </label>
</section>

<style>
  .player { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; grid-template-areas: "cover meta ctrl" "all all all" "list list list" "vol vol vol"; align-items: center; gap: 10px 10px;
    margin: 6px 0 2px; padding: 10px; border: 1px solid var(--line); border-radius: 14px; background: color-mix(in srgb, var(--ink) 3%, var(--surface)); }
  .cover { grid-area: cover; width: 44px; height: 44px; border-radius: 10px; overflow: hidden; box-shadow: 0 4px 12px -6px rgb(0 0 0 / .5), inset 0 0 0 1px rgb(255 255 255 / .08); }
  .cover svg { width: 100%; height: 100%; display: block; }
  .brown { background: radial-gradient(120% 90% at 20% 10%, #c8935a, #7a4a2a 55%, #3b2416); }
  .waves path { fill: #2a170d; }
  .ocean { background: radial-gradient(120% 90% at 20% 10%, #7fc4d8, #2f6f8f 55%, #123247); }
  .ocean path { fill: #0b2433; }
  .fire { background: radial-gradient(110% 90% at 50% 90%, #ffcf6b, #d9572b 50%, #3d140b); }
  .fire path { fill: #2b0d06; }
  .white { background: linear-gradient(160deg, #f4f4f2, #c9cbc6 55%, #8d908a); }
  .rain { background: linear-gradient(160deg, #a9c0d6, #5b7896 55%, #2c3e55); }
  .wind { background: linear-gradient(160deg, #dfe8dc, #9db59a 55%, #4f6b54); }
  .alpha { background: radial-gradient(110% 90% at 70% 15%, #6fd3c0, #2f7f8f 55%, #0f2f3d); }
  .theta { background: radial-gradient(110% 90% at 70% 15%, #c08cff, #6a3f9f 55%, #231238); }
  .storm { background: linear-gradient(160deg, #8a93a8, #444d66 55%, #1c2133); }
  .stream { background: radial-gradient(120% 90% at 20% 10%, #a8e0d0, #3f9a8a 55%, #164a44); }
  .stream path { fill: #0e3a35; }
  .night { background: radial-gradient(110% 90% at 70% 15%, #4a5a8f, #232d55 55%, #0b0f24); }
  .fan { background: linear-gradient(160deg, #e6e9ee, #aab2bf 55%, #6a7380); }
  .cabin { background: radial-gradient(120% 90% at 20% 10%, #b9c3d6, #5c6a85 55%, #252d40); }
  .cabin path { fill: #1a2130; }
  .pink { background: linear-gradient(160deg, #f6c6c9, #d98aa3 55%, #8f5a86); }
  .streaks rect { fill: rgb(255 255 255 / .7); }
  .gamma { background: radial-gradient(110% 90% at 70% 15%, #6f7dff, #3a2f8f 55%, #170f3d); }
  .beats circle { fill: none; stroke: rgb(255 255 255 / .8); stroke-width: 1.6; }
  .playing .streaks rect { animation: rain 1.6s linear infinite; }
  .playing .streaks rect:nth-child(3n) { animation-delay: -.5s; } .playing .streaks rect:nth-child(3n + 1) { animation-delay: -1.1s; }
  @keyframes rain { from { transform: translateY(-14px); } to { transform: translateY(14px); } }
  .playing .waves path { animation: swell 3.2s ease-in-out infinite alternate; }
  @keyframes swell { to { transform: translateX(-10px) translateY(2px); } }
  .playing .beats circle { animation: beat 1.4s ease-in-out infinite; transform-origin: 24px 24px; }
  .playing .beats circle + circle { animation-delay: -.7s; }
  @keyframes beat { 50% { transform: scale(1.12); opacity: .6; } }
  .meta { grid-area: meta; display: grid; gap: 2px; min-width: 0; }
  .title { font-size: .86rem; font-weight: 600; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sub { display: flex; align-items: center; gap: 6px; font-size: .74rem; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .eq { display: inline-flex; align-items: flex-end; gap: 2px; height: 9px; flex: none; }
  .eq i { width: 2px; height: 100%; border-radius: 1px; background: var(--accent); animation: eq .9s ease-in-out infinite alternate; }
  .eq i:nth-child(2) { animation-delay: -.3s; } .eq i:nth-child(3) { animation-delay: -.6s; }
  @keyframes eq { from { transform: scaleY(.3); } to { transform: scaleY(1); } }
  .eq i { transform-origin: bottom; }
  .ctrl { grid-area: ctrl; display: flex; align-items: center; gap: 2px; }
  .ctrl button { padding: 0; border: none; justify-content: center; }
  .ctrl svg { width: 16px; height: 16px; fill: currentColor; }
  .skip { width: 26px; height: 26px; border-radius: 50%; background: none; color: var(--muted); }
  .skip svg { width: 14px; height: 14px; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
  .skip:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 7%, transparent); color: var(--ink); }
  .play { width: 32px; height: 32px; border-radius: 50%; background: var(--ink); color: var(--paper); }
  .play:hover:not(:disabled) { background: var(--ink); transform: scale(1.06); }
  .all { grid-area: all; justify-self: start; color: var(--muted); }
  .all:hover { color: var(--ink); }
  .list { grid-area: list; display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
  .list button { justify-content: flex-start; gap: 7px; padding: 5px 7px; font-size: .76rem; font-weight: 500; border-radius: 8px; color: var(--ink); background: none; border: 1px solid transparent; }
  .list button:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
  .list button.on { border-color: var(--line); background: var(--surface); font-weight: 600; }
  .dot { width: 12px; height: 12px; flex: none; border-radius: 4px; }
  .vol { grid-area: vol; display: flex; align-items: center; gap: 8px; color: var(--muted); }
  .vol svg { width: 16px; height: 16px; flex: none; fill: currentColor; }
  .vol .wave { fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }
  .vol input { flex: 1; min-width: 0; height: 16px; margin: 0; padding: 0; border: none; background: none; appearance: none; -webkit-appearance: none; cursor: pointer; }
  .vol input::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(var(--ink), var(--ink)) 0 / var(--v) 100% no-repeat, color-mix(in srgb, var(--ink) 14%, transparent); }
  .vol input::-webkit-slider-thumb { -webkit-appearance: none; width: 12px; height: 12px; margin-top: -4px; border-radius: 50%; background: var(--ink); opacity: 0; transition: opacity .12s ease-out; }
  .vol:hover input::-webkit-slider-thumb, .vol input:focus-visible::-webkit-slider-thumb { opacity: 1; }
  .vol:hover input::-webkit-slider-runnable-track { background: linear-gradient(var(--accent), var(--accent)) 0 / var(--v) 100% no-repeat, color-mix(in srgb, var(--ink) 14%, transparent); }
  .vol input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
</style>
