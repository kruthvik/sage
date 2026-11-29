// Kokoro, built in: the Kokoro-82M voice model runs inside the app (ONNX in WebAssembly, or WebGPU when the computer
// has it), in a worker so the chat never freezes. The model downloads once from Hugging Face and stays in the app's
// cache; the ONNX engine files ship with the app (no code from a CDN).
import { KokoroTTS } from "kokoro-js";
import { env } from "@huggingface/transformers";
import mjs from "ort-dist/ort-wasm-simd-threaded.jsep.mjs?url";
import wasm from "ort-dist/ort-wasm-simd-threaded.jsep.wasm?url";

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

// One sentence at a time, in order: generating two at once would only slow both down.
let queue = Promise.resolve();
let skip = 0; // jobs up to this id were dropped by a stop: do not make them
self.onmessage = (e: MessageEvent<{ id: number; text: string; voice: string } | { skip: number }>) => {
  if ("skip" in e.data) { skip = e.data.skip; return; }
  const { id, text, voice } = e.data;
  queue = queue.then(async () => {
    if (id <= skip) return;
    try {
      model ??= load();
      const audio = await (await model).generate(text, { voice: voice as any });
      const buf = await audio.toBlob().arrayBuffer();
      postMessage({ id, wav: buf }, { transfer: [buf] });
    } catch (err) {
      model = null; // let the next sentence retry the load (e.g. the download failed)
      postMessage({ id, error: (err as Error)?.message ?? String(err) });
    }
  });
};
