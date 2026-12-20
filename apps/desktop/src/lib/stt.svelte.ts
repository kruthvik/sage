// The message box's microphone (Settings → Voice input, off by default): record, then Whisper turns the speech into
// text on this computer (stt.worker.ts).
export type SttState = "idle" | "recording" | "working";

class Stt {
  state = $state<SttState>("idle");
  seconds = $state(0);
  note = $state(""); // first use: download progress
  level = $state(0); // 0–1, how loud you are now (the button's ring)
  private rec: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private tick?: ReturnType<typeof setInterval>;
  private meter: AudioContext | null = null;
  private worker: Worker | null = null;
  private idle?: ReturnType<typeof setTimeout>;
  private jobs = new Map<number, { ok: (t: string) => void; fail: (e: Error) => void }>();
  private n = 0;

  async start() {
    if (this.state !== "idle") return;
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    this.chunks = []; this.seconds = 0;
    this.rec = new MediaRecorder(this.stream);
    this.rec.ondataavailable = e => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.start();
    this.state = "recording";
    const started = Date.now();
    this.meter = new AudioContext();
    const an = this.meter.createAnalyser(), buf = new Uint8Array(an.fftSize);
    this.meter.createMediaStreamSource(this.stream).connect(an);
    this.tick = setInterval(() => {
      an.getByteTimeDomainData(buf);
      let peak = 0; for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      this.level = Math.min(1, peak / 64);
      this.seconds = Math.floor((Date.now() - started) / 1000);
    }, 80);
  }

  /** Stop recording. keep: turn the speech into text (else throw it away). Resolves to the text ("" when cancelled). */
  async stop(keep = true): Promise<string> {
    if (this.state !== "recording" || !this.rec) return "";
    const done = new Promise<void>(r => (this.rec!.onstop = () => r()));
    this.rec.stop(); await done;
    clearInterval(this.tick); this.level = 0; void this.meter?.close(); this.meter = null;
    this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; this.rec = null;
    if (!keep || !this.chunks.length) { this.state = "idle"; return ""; }
    this.state = "working";
    try {
      // Whisper wants mono 16 kHz samples.
      const ctx = new AudioContext({ sampleRate: 16000 });
      const audio = (await ctx.decodeAudioData(await new Blob(this.chunks).arrayBuffer())).getChannelData(0);
      void ctx.close();
      return await this.transcribe(audio);
    } finally { this.state = "idle"; this.note = ""; }
  }

  private transcribe(audio: Float32Array): Promise<string> {
    clearTimeout(this.idle);
    if (!this.worker) {
      this.worker = new Worker(new URL("./stt.worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (e: MessageEvent<{ id?: number; text?: string; error?: string; progress?: number }>) => {
        const d = e.data;
        if (d.progress !== undefined) { this.note = `Downloading speech recognition (once)… ${d.progress}%`; return; }
        const job = this.jobs.get(d.id!); this.jobs.delete(d.id!); this.note = "";
        if (d.error !== undefined) job?.fail(new Error(d.error)); else job?.ok(d.text ?? "");
        // The model holds a few hundred MB: free it when the microphone has not been used for a while.
        this.idle = setTimeout(() => { this.worker?.terminate(); this.worker = null; }, 5 * 60_000);
      };
    }
    const id = ++this.n;
    return new Promise((ok, fail) => { this.jobs.set(id, { ok, fail }); this.worker!.postMessage({ id, audio }, [audio.buffer]); });
  }
}

export const stt = new Stt();
