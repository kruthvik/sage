// Speech to text, on this computer: Whisper (base, multilingual) runs inside the app in a worker, like the Kokoro voice
// (kokoro.worker.ts). The model downloads once from Hugging Face and stays in the app's cache; audio never leaves the computer.
import { env, pipeline } from "@huggingface/transformers";
import mjs from "ort-dist/ort-wasm-simd-threaded.jsep.mjs?url";
import wasm from "ort-dist/ort-wasm-simd-threaded.jsep.wasm?url";

env.backends.onnx.wasm!.wasmPaths = { mjs: new URL(mjs, self.location.href).href, wasm: new URL(wasm, self.location.href).href };

let model: Promise<any> | null = null;
const load = async () => {
  const gpu = !!(await (navigator as any).gpu?.requestAdapter().catch(() => null));
  return pipeline("automatic-speech-recognition", "onnx-community/whisper-base", {
    device: gpu ? "webgpu" : "wasm", dtype: gpu ? "fp32" : "q8",
    progress_callback: (p: any) => { if (p.status === "progress" && p.total > 1e6) postMessage({ progress: Math.round(p.progress) }); },
  } as any);
};

self.onmessage = async (e: MessageEvent<{ id: number; audio: Float32Array }>) => {
  const { id, audio } = e.data;
  try {
    const asr = await (model ??= load());
    const out = await asr(audio, { chunk_length_s: 30, stride_length_s: 5 });
    postMessage({ id, text: String((Array.isArray(out) ? out[0] : out)?.text ?? "").trim() });
  } catch (err) {
    model = null; // the next try loads again (e.g. the download failed)
    postMessage({ id, error: (err as Error)?.message ?? String(err) });
  }
};
