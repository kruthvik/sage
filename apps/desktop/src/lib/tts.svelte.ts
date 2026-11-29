// Read aloud. Sage's replies are split into sentences, so reading can start while a reply still streams, wait for more
// text, carry on into the next reply of a long agent turn, and start from any word. Three engines:
// "system" = this computer's voices (Web Speech: local, free, no setup); "kokoro" = the Kokoro model running inside
// the app (lib/kokoro.worker.ts: free, natural, one download, loaded on first use and kept loaded); "api" = any OpenAI-compatible
// /audio/speech endpoint. Settings → Read aloud picks one. The reading cursor (mark) glides from word to word.
import { untrack } from "svelte";
import { store, textOf } from "./store.svelte.ts";
import type { Rec } from "./pi.ts";

export const TTS_PRESETS = [
  { label: "Kokoro server", url: "http://localhost:8880/v1", model: "kokoro", apiVoice: "af_heart", voices: ["af_heart", "af_bella", "af_nicole", "am_michael", "am_fenrir", "bf_emma", "bm_george"] },
  { label: "OpenAI", url: "https://api.openai.com/v1", model: "gpt-4o-mini-tts", apiVoice: "coral", voices: ["coral", "alloy", "ash", "ballad", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse"] },
];
// The best-rated Kokoro voices (kokoro-js VOICES has the full list).
export const KOKORO_VOICES: [string, string][] = [
  ["af_heart", "Heart (US, female)"], ["af_bella", "Bella (US, female)"], ["af_nicole", "Nicole (US, female, soft)"], ["af_aoede", "Aoede (US, female)"],
  ["af_kore", "Kore (US, female)"], ["af_sarah", "Sarah (US, female)"], ["am_fenrir", "Fenrir (US, male)"], ["am_michael", "Michael (US, male)"], ["am_puck", "Puck (US, male)"],
  ["bf_emma", "Emma (UK, female)"], ["bf_isabella", "Isabella (UK, female)"], ["bm_george", "George (UK, male)"], ["bm_fable", "Fable (UK, male)"],
];
export const RATES =[0.75, 1, 1.15, 1.3, 1.5, 1.75, 2];

/** Markdown → words worth saying: no markup, links as their text, code and display maths named, not spelled out. */
export function speechText(md: string): string {
  return md
    .replace(/<!--[\s\S]*?(-->|$)/g, "")
    .replace(/```[\s\S]*?(```|$)/g, "\n(code example)\n")
    .replace(/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]/g, "\n(formula)\n")
    .replace(/\\\(|\\\)/g, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/gi, "")
    .replace(/^[ \t]*(?:>[ \t]*)*(?:#{1,6}|[-*+]|\d+[.)])?[ \t]+/gm, "")
    .replace(/^[ \t]*\|?[ \t:|-]*-[ \t:|-]*$/gm, "")
    .replace(/\|/g, ", ")
    .replace(/[*_~`]+/g, "")
    .replace(/[ \t]+/g, " ");
}

const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "sentence" }) : null;
/** Sentences to speak. While a reply streams (final = false), only text up to the last finished sentence counts. */
export function sentences(text: string, final: boolean): string[] {
  if (!final) text = text.match(/^[\s\S]*(?:[.!?]["')\]]*\s|\n)/)?.[0] ?? "";
  const out: string[] = [];
  for (const line of text.split(/\n+/)) {
    const parts = seg ? [...seg.segment(line)].map(s => s.segment) : line.split(/(?<=[.!?])\s+/);
    for (const p of parts) { const s = p.trim(); if (/[\p{L}\p{N}]/u.test(s)) out.push(s); }
  }
  return out;
}

/** Sentences from `i` (sentence i from character `off`) as one text for one utterance, and where each sentence starts in it. */
export function joinFrom(parts: string[], i: number, off: number) {
  let text = "";
  const starts: [part: number, at: number, base: number][] = [];
  for (let k = i; k < parts.length; k++) { const base = k === i ? off : 0; starts.push([k, text.length, base]); text += `${parts[k]!.slice(base)} `; }
  /** Character c of the utterance → [sentence, character in that sentence]. */
  const where = (c: number): [number, number] => { const s = [...starts].reverse().find(x => x[1] <= c) ?? starts[0]!; return [s[0], c - s[1] + s[2]]; };
  return { text, where, end: i + starts.length };
}

const keyOf = (m: Rec) => String(m.timestamp ?? "");
const said = (m: Rec) => speechText(textOf(m.content));
const replies = (): Rec[] => [...store.messages, ...(store.live ? [store.live] : [])].filter(m => m.role === "assistant");
const hasSpeech = () => typeof speechSynthesis !== "undefined";

/** Parts of a reply that are not its spoken text: controls, tool runs, question cards, the whiteboard. */
export const SKIP = ".speak, .tool, .thinking, .verdict, pre, .katex-mathml, .dock, .answer, .wb, .drawing, .error";
const ALNUM = /[\p{L}\p{N}]/u;
/** Letters and digits only, lower case, each with its index in `t`: how a spoken sentence finds itself on screen. */
export function letters(t: string) {
  let s = "";
  const at: number[] = [];
  for (let k = 0; k < t.length; k++) { const c = t[k]!; if (ALNUM.test(c)) { s += c.toLowerCase().charAt(0); at.push(k); } }
  return { s, at };
}
/** The word around character c: [start, end). */
export function wordAt(t: string, c: number): [number, number] {
  let a = Math.min(Math.max(c, 0), t.length), b = a;
  while (a > 0 && !/\s/.test(t[a - 1]!)) a--;
  while (b < t.length && !/\s/.test(t[b]!)) b++;
  return [a, b];
}
/** The reply's visible text as letters tied to their text nodes, and where each sentence sits in it. */
function locate(el: HTMLElement, parts: string[]) {
  let s = "";
  const map: [Text, number][] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode: n => n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) { const l = letters(n.data); s += l.s; for (const k of l.at) map.push([n, k]); }
  let pos = 0;
  const spans = parts.map(p => {
    const q = letters(p).s;
    if (!q) return null;
    let at = s.indexOf(q, pos);
    if (at < 0 && q.length > 16) at = s.indexOf(q.slice(0, 16), pos); // maths shows differently from its source: match the start
    if (at < 0) return null; // e.g. "(code example)"
    pos = Math.min(at + q.length, s.length);
    return [at, pos] as [number, number];
  });
  const range = (a: number, b: number) => { const r = document.createRange(); r.setStart(...map[a]!); r.setEnd(map[b - 1]![0], map[b - 1]![1] + 1); return r; };
  return { map, spans, range };
}

class Tts {
  key = $state<string | null>(null);  // the reply being read (its timestamp)
  parts = $state<string[]>([]);       // its sentences so far
  i = $state(0);                      // the sentence being read
  off = 0;                            // where in sentence i reading (re)started: a word you picked, or a speed change
  playing = $state(false);
  paused = $state(false);
  waiting = $state(false);            // read everything Sage has written so far
  voices = $state<SpeechSynthesisVoice[]>([]);
  word = $state<[number, number] | null>(null); // the word being said: [start, end) in parts[i]
  private shown = "";                 // the sentence last scrolled into view
  private run = 0;                   // bumped to drop the speech in flight (seek, stop, speed change)
  private speaking = false;
  private watching = false;
  private utter: SpeechSynthesisUtterance | null = null; // held so Chromium does not drop its end event
  private audio: HTMLAudioElement | null = null;
  private endAudio: (() => void) | null = null;
  private cache = new Map<string, Promise<string>>();    // API/Kokoro audio as object URLs, by voice + sentence
  loading = $state("");                                  // Kokoro's first start: download progress
  private worker: Worker | null = null;
  private jobs = new Map<number, { ok: (url: string) => void; fail: (e: Error) => void }>();
  private jobN = 0;

  constructor() {
    if (!hasSpeech()) return;
    const load = () => {
      const lang = (navigator.language || "en").split("-")[0]!;
      // Best first: your language, then the neural voices ("Natural"/"Online"), which sound far less robotic.
      const score = (v: SpeechSynthesisVoice) => (v.lang.startsWith(lang) ? 8 : 0) + (/natural/i.test(v.name) ? 4 : 0) + (/online|neural/i.test(v.name) ? 2 : 0) + (v.localService ? 0 : 1);
      this.voices = speechSynthesis.getVoices().slice().sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
    };
    load();
    speechSynthesis.addEventListener("voiceschanged", load);
  }

  /** Read a reply from sentence `at`, character `off`. */
  start(key: string, at = 0, off = 0) {
    this.reset();
    this.watch();
    this.key = key; this.i = at; this.off = off; this.playing = true;
    this.advance();
    void this.loop();
  }
  /** Read reply `el` from the word at a point in its text: a click, or the start of a selection. */
  startAt(el: HTMLElement, key: string, node: Node, off: number) {
    if (this.key !== key) { this.reset(); this.key = key; this.advance(); }
    const { map, spans } = locate(el, this.parts), at = document.createRange();
    try { at.setStart(node, off); } catch { return; }
    const idx = map.findIndex(([n, k]) => at.comparePoint(n, k) >= 0);
    let k = 0;
    spans.forEach((sp, j) => { if (sp && (idx < 0 || sp[0] <= idx)) k = j; });
    const sp = spans[k], p = this.parts[k] ?? "";
    const c = sp && idx >= sp[0] && idx < sp[1] ? wordAt(p, letters(p).at[idx - sp[0]] ?? 0)[0] : 0;
    if (this.playing) this.seek(k, c); else this.start(key, k, c);
  }
  /** Move the reading cursor in reply `el` (its `.tts-caret`) onto the word being said. CSS makes it glide. */
  mark(el: HTMLElement) {
    const caret = el.querySelector<HTMLElement>(".tts-caret");
    if (!caret) return;
    const { spans, range } = locate(el, this.parts), sp = spans[this.i], p = this.parts[this.i] ?? "";
    const w = this.word ?? wordAt(p, this.off), at = letters(p).at;
    const a = sp ? sp[0] + at.filter(k => k < w[0]).length : 0, b = sp ? sp[0] + at.filter(k => k < w[1]).length : 0;
    const r = sp && b > a && b <= sp[1] ? range(a, b).getClientRects()[0] : undefined;
    if (!r) { caret.style.opacity = "0"; return; }
    const box = el.getBoundingClientRect();
    caret.style.cssText = `opacity:1;transform:translate(${r.left - box.left - 2}px,${r.top - box.top}px);width:${r.width + 4}px;height:${r.height}px`;
    // Bring each new sentence into view (not each word, so you can still scroll away while it reads).
    const id = `${this.key}:${this.i}`, sc = el.closest(".scroll");
    if (id === this.shown || !sc) return;
    this.shown = id;
    const v = sc.getBoundingClientRect();
    if (r.top < v.top + 70 || r.bottom > v.bottom - 30) sc.scrollBy({ top: r.top - v.top - v.height / 3, behavior: document.documentElement.hasAttribute("data-reduced-motion") ? "auto" : "smooth" });
  }
  /** Stop reading. The Kokoro model stays loaded, so the next read starts at once; its queued sentences are dropped. */
  stop() {
    this.reset();
    this.loading = "";
    if (this.jobs.size) this.worker?.postMessage({ skip: this.jobN });
    for (const j of this.jobs.values()) j.fail(new Error("stopped"));
    this.jobs.clear();
  }
  pause() { this.paused = true; if (hasSpeech()) speechSynthesis.pause(); this.audio?.pause(); }
  resume() {
    this.paused = false;
    if (this.speaking) { if (hasSpeech()) speechSynthesis.resume(); void this.audio?.play().catch(() => {}); }
    else void this.loop();
  }
  toggle() { if (this.paused) this.resume(); else this.pause(); }
  seek(i: number, off = 0) {
    this.i = Math.max(0, Math.min(i, Math.max(this.parts.length - 1, 0))); this.off = off; this.word = null;
    this.run++; this.cancel();
    if (!this.speaking && this.playing && !this.paused) void this.loop();
  }
  /** Apply a new speed or volume now, not at the next sentence. */
  retune() {
    const p = store.prefs.tts;
    if (this.audio) { this.audio.playbackRate = p.rate; this.audio.volume = p.volume; }
    else if (this.speaking && this.key) { this.off = this.word?.[0] ?? this.off; this.run++; this.cancel(); } // system voice: carry on from the word at the new speed
  }
  /** Say one line with the current settings (Settings → Try it). */
  async preview(text: string) { await this.narrate(text); }
  /** Say one line with the learner's voice settings (the whiteboard's narration); false if it failed. stop() or another
   *  narrate() ends it early (true). `ahead` warms the audio cache for the next lines. pause() and resume() work as usual. */
  /** Make the audio for these lines now, in order (the whiteboard's whole script when it opens), so playback has no gaps. */
  prefetch(lines: string[]) { if (store.prefs.tts.engine !== "system") for (const t of lines) this.fetchAudio(t).catch(() => {}); }
  /** Stop the line being said but keep the audio still being made (stop() drops it). */
  hush() { this.reset(); }
  async narrate(text: string, ahead: string[] = []) {
    this.reset();
    const n = this.run;
    this.speaking = true;
    try { return await (store.prefs.tts.engine === "system" ? this.speak(text, n, () => {}) : this.play(text, ahead, n, () => {})); } finally { this.speaking = false; }
  }

  private reset() {
    this.run++;
    this.playing = false; this.paused = false; this.waiting = false; this.key = null; this.parts = []; this.i = 0; this.off = 0; this.word = null;
    this.cancel();
  }
  // Follow the chat: new text in the reply being read, a new reply, the turn ending, a session switch.
  private watch() {
    if (this.watching) return;
    this.watching = true;
    $effect.root(() => {
      $effect(() => {
        void store.messages.length; void store.busy;
        if (store.live) void textOf(store.live.content);
        untrack(() => { if (!this.key) return; this.advance(); if (this.playing && !this.paused) void this.loop(); });
      });
    });
  }
  /** Refresh this reply's sentences; when it is finished and read, move to the next reply that has text. */
  private advance() {
    const all = replies(), at = all.findIndex(m => keyOf(m) === this.key);
    if (at < 0) { this.stop(); return; } // another session opened
    const m = all[at]!;
    this.parts = sentences(said(m), m !== store.live);
    if (this.i < this.parts.length || m === store.live) return;
    const next = all.slice(at + 1).find(x => said(x).trim());
    if (next) { this.key = keyOf(next); this.i = 0; this.off = 0; this.parts = sentences(said(next), next !== store.live); }
  }
  private async loop() {
    if (this.speaking) return;
    this.speaking = true;
    try {
      while (this.playing && !this.paused) {
        this.advance();
        if (!this.playing) break;
        if (this.i >= this.parts.length) {
          if (store.busy || store.live) this.waiting = true; else this.stop(); // Sage is done: so is reading
          break;
        }
        this.waiting = false;
        const n = this.run, end = await this.say(n);
        if (n !== this.run) continue; // moved, stopped or retuned meanwhile: the position is already right
        if (end < 0) { this.stop(); break; }
        this.i = end; this.off = 0;
      }
    } finally { this.speaking = false; }
  }
  private cancel() {
    if (hasSpeech()) speechSynthesis.cancel();
    this.audio?.pause(); this.audio = null;
    this.endAudio?.(); this.endAudio = null;
  }
  /** Read on from (i, off). Returns the sentence after the last one said, or -1 on failure. */
  private async say(n: number): Promise<number> {
    this.word = null;
    if (store.prefs.tts.engine === "system") {
      // Every finished sentence in one utterance: no pause between sentences.
      const { text, where, end } = joinFrom(this.parts, this.i, this.off);
      const ok = await this.speak(text, n, (c, len) => { const [k, at] = where(c); this.i = k; this.word = [at, at + len]; });
      return ok ? end : -1;
    }
    const base = this.off, ok = await this.play(this.parts[this.i]!.slice(base), this.parts.slice(this.i + 1, this.i + 3), n, (c, len) => {
      if (this.word?.[0] !== base + c) this.word = [base + c, base + c + len];
    });
    return ok ? this.i + 1 : -1;
  }
  private speak(text: string, n: number, onWord: (c: number, len: number) => void) {
    if (!hasSpeech()) { store.toast("This computer has no speech voices. Choose another voice in Settings → Read aloud.", "warning"); return Promise.resolve(false); }
    return new Promise<boolean>(res => {
      const p = store.prefs.tts, u = (this.utter = new SpeechSynthesisUtterance(text));
      const v = this.voices.find(x => x.voiceURI === p.voice) ?? this.voices[0];
      if (v) { u.voice = v; u.lang = v.lang; }
      u.rate = p.rate; u.pitch = p.pitch; u.volume = p.volume;
      u.onboundary = e => { if (e.name === "word" && n === this.run) onWord(e.charIndex, e.charLength || wordAt(text, e.charIndex)[1] - e.charIndex); };
      u.onend = () => res(true);
      u.onerror = e => res(e.error === "interrupted" || e.error === "canceled");
      if (speechSynthesis.paused) speechSynthesis.resume(); // a cancel while paused leaves the synth paused
      speechSynthesis.speak(u);
    });
  }
  private kokoro(text: string, voice: string): Promise<string> {
    if (!this.worker) {
      this.worker = new Worker(new URL("./kokoro.worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (e: MessageEvent<{ id?: number; wav?: ArrayBuffer; error?: string; progress?: number }>) => {
        const d = e.data;
        if (d.progress !== undefined) { this.loading = `Downloading the Kokoro voice (once)… ${d.progress}%`; return; }
        const job = this.jobs.get(d.id!);
        this.jobs.delete(d.id!);
        this.loading = "";
        if (d.wav) job?.ok(URL.createObjectURL(new Blob([d.wav], { type: "audio/wav" }))); else job?.fail(new Error(`Kokoro: ${d.error}`));
      };
    }
    if (!this.jobs.size) this.loading ||= "Starting the Kokoro voice…";
    const id = ++this.jobN;
    return new Promise<string>((ok, fail) => { this.jobs.set(id, { ok, fail }); this.worker!.postMessage({ id, text, voice }); });
  }
  private fetchAudio(text: string): Promise<string> {
    const p = store.prefs.tts, k = p.engine === "kokoro" ? `kokoro\n${p.kokoroVoice}\n${text}` : `${p.url}\n${p.model}\n${p.apiVoice}\n${text}`;
    let hit = this.cache.get(k);
    if (hit) return hit;
    hit = p.engine === "kokoro" ? this.kokoro(text, p.kokoroVoice) : fetch(`${p.url.trim().replace(/\/+$/, "")}/audio/speech`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(p.key.trim() ? { Authorization: `Bearer ${p.key.trim()}` } : {}) },
      body: JSON.stringify({ model: p.model, voice: p.apiVoice, input: text, response_format: "mp3" }),
    }).then(async r => {
      if (!r.ok) throw new Error(`${r.status} ${(await r.text().catch(() => "")).slice(0, 160)}`);
      return URL.createObjectURL(await r.blob());
    });
    this.cache.set(k, hit);
    hit.catch(() => this.cache.delete(k));
    // 64: a whole whiteboard script (up to ~40 lines) fits, with room for the chat.
    if (this.cache.size > 64) { const [old, url] = this.cache.entries().next().value!; this.cache.delete(old); url.then(URL.revokeObjectURL, () => {}); }
    return hit;
  }
  private async play(text: string, ahead: string[], n: number, onWord: (c: number, len: number) => void): Promise<boolean> {
    for (const t of ahead) this.fetchAudio(t).catch(() => {}); // make the next sentences now: no gap between them
    let url: string;
    try { url = await this.fetchAudio(text); }
    catch (e) {
      if (n === this.run) store.toast(`Read aloud failed: ${(e as Error).message || "the speech service did not answer"}. Check Settings → Read aloud.`, "error");
      return n !== this.run; // a stop or seek dropped it: not a failure
    }
    if (n !== this.run) return true;
    return new Promise<boolean>(res => {
      const p = store.prefs.tts, a = (this.audio = new Audio(url));
      a.playbackRate = p.rate; a.volume = p.volume;
      // shortcut: these engines give no word timings, so the word is estimated from playback progress; upgrade if a provider returns timestamps.
      const follow = () => {
        if (this.audio !== a) return;
        if (a.duration > 0 && isFinite(a.duration)) { const [s, e] = wordAt(text, Math.floor(text.length * a.currentTime / a.duration)); onWord(s, e - s); }
        requestAnimationFrame(follow);
      };
      requestAnimationFrame(follow);
      a.onended = () => res(true);
      a.onerror = () => res(false);
      this.endAudio = () => res(true);
      if (!this.paused) a.play().catch(() => res(false));
    });
  }
}

export const tts = new Tts();
