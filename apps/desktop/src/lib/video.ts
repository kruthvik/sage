/** Video for a listening recap: one slide per spoken line, the narration playing under it, recorded live to MP4 (or WebM). */
export interface Slide { heading: string; text: string; start: number; end: number }

/** Lines with the seconds each one lasts (voice plus pause) → slides laid end to end. Pure, so it is tested. */
export function planSlides(lines: { heading: string; show: string }[], seconds: number[]): Slide[] {
  let t = 0;
  return lines.map((l, i) => ({ heading: l.heading, text: l.show, start: t, end: (t += Math.max(0.1, seconds[i] ?? 0)) }));
}
export const slideAt = (slides: Slide[], t: number) => slides.find(s => t < s.end) ?? slides.at(-1);

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = []; let line = "";
  for (const w of text.split(/\s+/)) {
    if (line && ctx.measureText(`${line} ${w}`).width > width) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  return line ? [...out, line] : out;
}

function draw(ctx: CanvasRenderingContext2D, s: Slide, t: number, total: number, c: { paper: string; ink: string; accent: string }) {
  const W = 1280, H = 720;
  ctx.fillStyle = c.paper; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = c.accent; ctx.textBaseline = "top"; ctx.font = "600 38px system-ui, sans-serif";
  ctx.fillText(s.heading, 80, 70, W - 160);
  ctx.fillStyle = c.ink; ctx.font = "500 52px system-ui, sans-serif";
  const rows = wrap(ctx, s.text, W - 160).slice(0, 8);
  rows.forEach((r, i) => ctx.fillText(r, 80, 190 + i * 74));
  ctx.fillStyle = c.accent; ctx.fillRect(0, H - 10, W * Math.min(1, t / total), 10);
}

/** Plays `audio` into a recording of the slides (real time). Resolves with the file and its extension; aborts reject. */
export async function recordVideo(audio: Blob, slides: Slide[], progress: (t: number, total: number) => void, signal: AbortSignal): Promise<{ blob: Blob; ext: "mp4" | "webm" }> {
  const type = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find(t => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error("this system cannot record video");
  const css = getComputedStyle(document.documentElement), pick = (n: string, d: string) => css.getPropertyValue(n).trim() || d;
  const colors = { paper: pick("--paper", "#ffffff"), ink: pick("--ink", "#111111"), accent: pick("--accent", "#2f6fed") };
  const canvas = Object.assign(document.createElement("canvas"), { width: 1280, height: 720 }), ctx = canvas.getContext("2d")!;
  const ac = new AudioContext(), dest = ac.createMediaStreamDestination(), src = ac.createBufferSource();
  src.buffer = await ac.decodeAudioData(await audio.arrayBuffer());
  src.connect(dest);
  const total = slides.at(-1)?.end ?? 0, chunks: Blob[] = [];
  const rec = new MediaRecorder(new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]), { mimeType: type });
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((ok, fail) => { rec.onstop = () => ok(); rec.onerror = () => fail(new Error("the recording failed")); });
  let t0 = 0;
  const tick = () => { const t = (ac.currentTime - t0); const s = slideAt(slides, t); if (s) draw(ctx, s, t, total, colors); progress(Math.min(t, total), total); };
  rec.start(1000); t0 = ac.currentTime; tick();
  const timer = setInterval(tick, 100);
  const end = new Promise<void>(ok => { src.onended = () => ok(); signal.addEventListener("abort", () => ok()); });
  src.start();
  await end;
  clearInterval(timer);
  if (rec.state !== "inactive") rec.stop();
  await done;
  void ac.close();
  if (signal.aborted) throw new Error("cancelled");
  return { blob: new Blob(chunks, { type: type.split(";")[0] }), ext: type.startsWith("video/mp4") ? "mp4" : "webm" };
}
