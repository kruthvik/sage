// Kokoro, built in: the Kokoro-82M voice model runs inside the app (ONNX in WebAssembly, or WebGPU when the computer
// has it), in a worker so the chat never freezes. The model downloads once from Hugging Face and stays in the app's
// cache; the ONNX engine files ship with the app (no code from a CDN).
// A sentence may hold runs in other languages (lib/speech.ts): each run is turned into that language's sounds by
// eSpeak NG and said with Kokoro's native voice for it when there is one, and the runs join into one clip.
import { KokoroTTS } from "kokoro-js";
import { phonemize } from "phonemizer";
import { env, RawAudio } from "@huggingface/transformers";
import mjs from "ort-dist/ort-wasm-simd-threaded.jsep.mjs?url";
import wasm from "ort-dist/ort-wasm-simd-threaded.jsep.wasm?url";
import { LANGS, runs } from "./speech.ts";
import { spanishIpa } from "./spanish-ipa.ts";

env.backends.onnx.wasm!.wasmPaths = { mjs: new URL(mjs, self.location.href).href, wasm: new URL(wasm, self.location.href).href };

let model: Promise<KokoroTTS> | null = null;
const load = async () => {
  // WebGPU is fast enough to speak with no gaps but needs the full-precision model (about 330 MB); the CPU uses the
  // 8-bit one (about 90 MB).
  const gpu = !!(await (navigator as any).gpu?.requestAdapter().catch(() => null));
  return KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
    dtype: gpu ? "fp32" : "q8", device: gpu ? "webgpu" : "wasm",
    progress_callback: (p: any) => { if (p.status === "progress" && p.total > 1e6) postMessage({ progress: Math.round(p.progress) }); },
  });
};

/** One run in another language: its sounds from eSpeak NG, said with that language's Kokoro voice (same gender as
 *  the chosen voice), or the chosen voice when Kokoro has none for it. */
async function foreign(tts: KokoroTTS, text: string, lang: string, voice: string) {
  const l = LANGS[lang]!, male = /^.m_/.test(voice);
  // The bundled eSpeak NG knows English only: Spanish comes from lib/spanish-ipa.ts.
  const sounds = lang === "es" ? spanishIpa(text) : (await phonemize(text, l.espeak)).join(" ");
  const { input_ids } = (tts as any).tokenizer(sounds, { truncation: true });
  // kokoro-js lists only its English voices, but loads any voice of the model by name.
  // 0.9: foreign words a little slower for a learner; Whisper still understood them as well as at full speed.
  return (tts as any).generate_from_ids(input_ids, { voice: l.kokoro ? l.kokoro[male ? 1 : 0] : voice, speed: 0.9 }) as Promise<RawAudio>;
}

async function speak(text: string, voice: string) {
  const tts = await (model ??= load());
  const parts = runs(text);
  if (parts.length === 1 && !parts[0]!.lang) return tts.generate(parts[0]!.text, { voice: voice as any });
  const clips: RawAudio[] = [];
  for (const p of parts) {
    if (!/[\p{L}\p{N}]/u.test(p.text)) continue;
    clips.push(p.lang ? await foreign(tts, p.text, p.lang, voice).catch(() => tts.generate(p.text, { voice: voice as any })) : await tts.generate(p.text, { voice: voice as any }));
  }
  const gap = new Float32Array(Math.round(24000 * .08)), all = new Float32Array(clips.reduce((n, c) => n + c.audio.length + gap.length, 0));
  let at = 0;
  for (const c of clips) { all.set(c.audio, at); at += c.audio.length + gap.length; }
  return new RawAudio(all, clips[0]?.sampling_rate ?? 24000);
}

// One sentence at a time, in order: generating two at once would only slow both down.
let queue = Promise.resolve();
let skip = 0; // jobs up to this id were dropped by a stop: do not make them
self.onmessage = (e: MessageEvent<{ id: number; text: string; voice: string } | { skip: number }>) => {
  if ("skip" in e.data) { skip = e.data.skip; return; }
  const { id, text, voice } = e.data;
  queue = queue.then(async () => {
    if (id <= skip) return;
    try {
      const buf = await (await speak(text, voice)).toBlob().arrayBuffer();
      postMessage({ id, wav: buf }, { transfer: [buf] });
    } catch (err) {
      model = null; // let the next sentence retry the load (e.g. the download failed)
      postMessage({ id, error: (err as Error)?.message ?? String(err) });
    }
  });
};
