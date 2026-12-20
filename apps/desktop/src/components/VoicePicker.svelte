<script lang="ts">
  // The voice in use, switchable in one click where audio plays (the whiteboard bar, Settings → Whiteboard).
  // A new voice starts with the next line. The voice source (computer, Kokoro, API) is chosen in Settings → Read aloud.
  import { store } from "../lib/store.svelte.ts";
  import { tts, KOKORO_VOICES, TTS_PRESETS } from "../lib/tts.svelte.ts";

  const p = $derived(store.prefs.tts);
  const key = $derived(p.engine === "kokoro" ? "kokoroVoice" : p.engine === "system" ? "voice" : "apiVoice");
  const opts = $derived<[string, string][]>(p.engine === "kokoro" ? KOKORO_VOICES
    : p.engine === "system" ? tts.voices.map(v => [v.voiceURI, v.name.replace(/^Microsoft\s+/, "")])
    : [...new Set([p.apiVoice, ...(TTS_PRESETS.find(x => x.url === p.url)?.voices ?? [])])].filter(Boolean).map(v => [v, v]));
  function pick(v: string) { store.prefs.tts[key] = v; store.savePrefs(); tts.retune(); }
</script>

<select class="voice" aria-label="Voice" title="Voice" value={p[key] || opts[0]?.[0] || ""} disabled={!opts.length} onchange={e => pick(e.currentTarget.value)}>
  {#each opts as [id, name] (id)}<option value={id}>{name}</option>{:else}<option value="">No voices</option>{/each}
</select>

<style>
  .voice { max-width: 12rem; font-size: .8rem; padding: .2rem .4rem; }
</style>
