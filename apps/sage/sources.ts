// The tutor's own file tools for this session's sources folder (lesson.ts sourcesDir): read a PDF's text, and print
// anything to a PDF. Sage ships them, so a fresh install reads and makes PDFs with no Pi package of the learner's.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { Type } from "typebox";
import * as pi from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { show, slug, sourceSessionGeneration, sourcesDir, text } from "./lesson.ts";
import { printPage, printPdf } from "./resources.ts";
import { pageText, sensitive } from "./tools.ts";

const PDF_LIMITS = { bytes: 50 * 1024 * 1024, pages: 500, ms: 30_000 };
const NO_TEXT = "(no text on this page: a scan or an image)";
/** Scanned pages drawn per read_source call: each picture is ~1-2k tokens of context. */
const SCANS_PER_READ = 4;

/** A PDF's text per page, read by pdf.js (unpdf) in a separate Bun process: an untrusted file never blocks or
 *  crashes the tutor, and a deadline stops a hostile one. Fonts and scripts are never evaluated. */
export async function pdfPages(file: string): Promise<string[]> {
  if (statSync(file).size > PDF_LIMITS.bytes) throw new Error("the PDF is over 50 MB");
  const entry = Bun.resolveSync("unpdf", import.meta.dir);
  const code = `const u = await import(${JSON.stringify(Bun.pathToFileURL(entry).href)});
const doc = await u.getDocumentProxy(new Uint8Array(await Bun.file(process.argv[1]).arrayBuffer()), { isEvalSupported: false, disableFontFace: true, useSystemFonts: false });
if (doc.numPages > ${PDF_LIMITS.pages}) throw new Error("over ${PDF_LIMITS.pages} pages");
const r = await u.extractText(doc, { mergePages: false });
process.stdout.write(JSON.stringify(r.text.map(t => String(t ?? "").replace(/\\u0000/g, "").trim())));`;
  const p = Bun.spawn([process.execPath, "-e", code, file], { stdout: "pipe", stderr: "pipe" });
  const timer = setTimeout(() => p.kill(), PDF_LIMITS.ms);
  const [out, err, exit] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  clearTimeout(timer);
  if (exit !== 0) throw new Error(/password/i.test(err) ? "the PDF is password-protected" : (err.trim().split("\n").at(-1) || "it took too long").slice(0, 300));
  return JSON.parse(out) as string[];
}

// Scanned pages as pictures, so the tutor sees them itself (2026-12-14: the Wiley homework PDFs were screenshots, so
// read_source gave "(no text)" and the tutor rebuilt their questions from a helper's description). Windows' own PDF
// renderer (WinRT, no install); the path and page numbers arrive on stdin as data, never as script text.
const RENDER_PS = String.raw`$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {$_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + "`" + String.raw`1'}
$asAction=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {$_.Name -eq 'AsTask' -and -not $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'}
function Await($op,[Type]$t){$k=$asTask.MakeGenericMethod($t).Invoke($null,@($op));if(-not $k.Wait(20000)){throw 'timeout'};$k.Result}
[Windows.Storage.Streams.DataWriter,Windows.Storage.Streams,ContentType=WindowsRuntime]|Out-Null
[Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime]|Out-Null
[Windows.Data.Pdf.PdfPageRenderOptions,Windows.Data.Pdf,ContentType=WindowsRuntime]|Out-Null
[Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]|Out-Null
[Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime]|Out-Null
$req=ConvertFrom-Json ([Console]::In.ReadToEnd())
$in=[Windows.Storage.Streams.InMemoryRandomAccessStream]::new();$w=[Windows.Storage.Streams.DataWriter]::new($in)
$w.WriteBytes([IO.File]::ReadAllBytes($req.file));$null=Await ($w.StoreAsync()) ([uint32]);$null=$w.DetachStream();$in.Seek(0)
$pdf=Await ([Windows.Data.Pdf.PdfDocument]::LoadFromStreamAsync($in)) ([Windows.Data.Pdf.PdfDocument])
foreach($p in $req.pages){
 if($p -lt 1 -or $p -gt $pdf.PageCount){continue}
 $page=$pdf.GetPage($p-1);$out=[Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
 try{
  $s=[Math]::Min(2.0,1400/[Math]::Max($page.Size.Width,$page.Size.Height))
  $o=[Windows.Data.Pdf.PdfPageRenderOptions]::new();$o.DestinationWidth=[uint32][Math]::Ceiling($page.Size.Width*$s);$o.DestinationHeight=[uint32][Math]::Ceiling($page.Size.Height*$s)
  $k=$asAction.Invoke($null,@($page.RenderToStreamAsync($out,$o)));if(-not $k.Wait(20000)){throw 'timeout'}
  $out.Seek(0);$r=[Windows.Storage.Streams.DataReader]::new($out);$null=Await ($r.LoadAsync([uint32]$out.Size)) ([uint32])
  $b=New-Object byte[] ([int]$out.Size);$r.ReadBytes($b);[IO.File]::WriteAllBytes(($req.out -f $p),$b)
 } finally {$out.Dispose();$page.Dispose()}
}`;
/** PNGs of some pages of a PDF (Windows only), cached in .text/ beside the source. Pages that cannot be drawn are left out. */
export async function pdfPageImages(file: string, pages: number[]): Promise<{ page: number; png: string }[]> {
  const dir = join(dirname(file), ".text"), out = (p: number) => join(dir, `${basename(file)}.p${p}.png`);
  const fresh = (p: number) => existsSync(out(p)) && statSync(out(p)).mtimeMs >= statSync(file).mtimeMs;
  const todo = pages.filter(p => !fresh(p)), shell = Bun.which("powershell.exe");
  if (todo.length && shell && process.platform === "win32") {
    mkdirSync(dir, { recursive: true });
    const ps = Bun.spawn([shell, "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", RENDER_PS], { stdin: "pipe", stdout: "ignore", stderr: "pipe" });
    ps.stdin.write(JSON.stringify({ file, pages: todo, out: join(dir, `${basename(file)}.p{0}.png`).replace(/[{}]/g, m => m + m).replace("{{0}}", "{0}") }));
    await ps.stdin.end();
    const timer = setTimeout(() => ps.kill(), 60_000);
    await ps.exited; clearTimeout(timer);
  }
  return pages.filter(fresh).map(page => ({ page, png: readFileSync(out(page)).toString("base64") }));
}

/** The page text of a source PDF, cached beside it in .text/ so grep and read work on it too. */
export async function pdfText(file: string) {
  const cache = join(dirname(file), ".text", `${basename(file)}.txt`);
  if (existsSync(cache) && statSync(cache).mtimeMs >= statSync(file).mtimeMs) return readFileSync(cache, "utf8");
  const body = (await pdfPages(file)).map((t, i) => `--- page ${i + 1} ---\n${t || NO_TEXT}`).join("\n\n");
  mkdirSync(dirname(cache), { recursive: true });
  writeFileSync(cache, body);
  return body;
}

// ---- Source guides (as in NotebookLM): a summary, the key topics and questions to ask, per source ----
export interface SourceGuide { summary: string; topics: string[]; questions: string[] }
const guidePath = (study: string, file: string) => join(sourcesDir(study), ".guides", `${file}.json`);
/** Saved guides for this session's sources, by file name. */
export function readGuides(study: string, files: string[]): Record<string, SourceGuide> {
  return Object.fromEntries(files.flatMap(f => { try { return [[f, JSON.parse(readFileSync(guidePath(study, f), "utf8")) as SourceGuide]]; } catch { return []; } }));
}
/** The guide reply → a guide, or nothing when it cannot be read. */
export function parseGuide(reply: string): SourceGuide | undefined {
  try {
    const j = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1));
    const list = (v: unknown) => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map(x => x.slice(0, 200)).slice(0, 8) : [];
    return typeof j.summary === "string" && j.summary.trim() ? { summary: j.summary.trim().slice(0, 1500), topics: list(j.topics), questions: list(j.questions) } : undefined;
  } catch { return undefined; }
}
export const GUIDE_SYSTEM = `You write a source guide for a learner's study material. You get the text of one source (notes, slides, a textbook chapter, a past paper). Reply with JSON only:
{"summary":"4-6 sentences: what the source covers, its main argument or method, and what it would be used for in study","topics":["the 4-8 key topics, each a few words, in the source's order"],"questions":["4-6 questions a learner should be able to answer after studying it, from easy to hard; for a past paper, the kinds of questions it asks"]}
Use only what is in the source. Its own terms.`;
const building = new Set<string>();
/** When a guide last failed (no login, model error, unreadable reply), by key: it is tried again only after the wait. */
const failed = new Map<string, number>();
export const GUIDE_RETRY_MS = 5 * 60_000;
const guideKey = (study: string, f: string) => `${sourcesDir(study)}|${f}`;
/** The sources whose guide is being written now: the panel says "reading…" only for these. */
export function readingGuides(study: string, files: string[]): string[] {
  return files.filter(f => building.has(guideKey(study, f)));
}
/** Build a guide for every source without one, in the background, one helper call per source. Text, Markdown and
 *  PDF only (images and Office files have no text here). `done` redraws the panel, also after a failure. */
export function ensureGuides(study: string, files: string[], ask: (system: string, input: string) => Promise<string>, done: () => void, now = Date.now()) {
  const generation = sourceSessionGeneration();
  for (const f of files) {
    const key = guideKey(study, f), file = join(sourcesDir(study), f), destination = guidePath(study, f);
    if (building.has(key) || now - (failed.get(key) ?? -Infinity) < GUIDE_RETRY_MS) continue;
    if (existsSync(destination) || !/\.(pdf|md|txt)$/i.test(f)) continue;
    building.add(key);
    void (async () => {
      const before = statSync(file, { bigint: true });
      const body = /\.pdf$/i.test(f) ? await pdfText(file) : readFileSync(file, "utf8");
      const guide = parseGuide(await ask(GUIDE_SYSTEM, `Source: ${f}\n\n${body.slice(0, 60_000)}`));
      const after = statSync(file, { bigint: true });
      if (before.mtimeNs !== after.mtimeNs || before.size !== after.size || before.ino !== after.ino) return true;
      if (!guide) return false;
      mkdirSync(dirname(destination), { recursive: true });
      writeFileSync(destination, JSON.stringify(guide));
      return true;
    })().catch(() => false).then(ok => {
      building.delete(key);
      if (ok) failed.delete(key); else failed.set(key, Date.now());
      if (generation === sourceSessionGeneration()) done(); // Do not reuse a previous session's UI context.
    });
  }
}

// ---- Found sources (as NotebookLM's Discover): web pages a helper finds for a topic; the learner adds the ones they want ----
export interface FoundSource { title: string; url: string; why: string }
const foundPath = (study: string) => join(sourcesDir(study), ".found.json");
/** The suggestions waiting in this session's sources folder. */
export function readFound(study: string): FoundSource[] {
  try { return JSON.parse(readFileSync(foundPath(study), "utf8")) as FoundSource[]; } catch { return []; }
}
const writeFound = (study: string, found: FoundSource[]) => { mkdirSync(sourcesDir(study), { recursive: true }); writeFileSync(foundPath(study), JSON.stringify(found)); };
/** The finder's reply → up to 12 distinct http(s) sources, or nothing when it cannot be read. */
export function parseFound(reply: string): FoundSource[] | undefined {
  try {
    const j = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1));
    if (!Array.isArray(j.sources)) return undefined;
    const seen = new Set<string>();
    return j.sources.flatMap((s: { title?: unknown; url?: unknown; why?: unknown }) => {
      const url = typeof s?.url === "string" && URL.canParse(s.url) ? new URL(s.url) : undefined;
      if (!url || !/^https?:$/.test(url.protocol) || sensitive(url) || seen.has(url.href)) return [];
      seen.add(url.href);
      return [{ title: String(s.title || url.hostname).trim().slice(0, 150), url: url.href, why: typeof s.why === "string" ? s.why.trim().slice(0, 300) : "" }];
    }).slice(0, 12);
  } catch { return undefined; }
}
/** What to look for (Sources → the Web menu) and how hard (Fast or Deep research). */
export const FIND_KINDS = {
  web: "the pages that teach the topic best: open textbooks, university course notes, Khan Academy, Wikipedia, official syllabi and specifications",
  textbooks: "free, open textbook chapters only (OpenStax, LibreTexts, open university textbooks), the chapter on the topic rather than the book's home page",
  papers: "past exam papers, mark schemes and examiner reports for the topic (exam boards, universities), as PDFs where possible",
  academic: "university lecture notes, course readers and review articles that are free to read (arXiv, university sites, open journals)",
} as const;
export type FindKind = keyof typeof FIND_KINDS;
export const findSystem = (kind: FindKind = "web", deep = false) => `You find study sources on the web for a learner. Look for ${FIND_KINDS[kind] ?? FIND_KINDS.web}. ${deep
  ? "This is deep research: search with web_search in 6-8 varied queries, open the most promising results with fetch_content to check they really cover the topic, then pick the 8-12 best."
  : "Search with web_search (2-4 varied queries), then pick the 5-8 best."} Prefer free pages that load without a sign-in; PDFs are welcome. Use only URLs the search returned, never one you made up. Reply with JSON only:
{"sources":[{"title":"the page's title","url":"https://…","why":"one sentence: what it covers and why it helps"}]}`;
const finding = new Set<string>(), findFailed = new Map<string, number>();
/** Whether suggestions for this session's sources folder are being found now (the panel says "searching…"). */
export const findingSources = (study: string) => finding.has(sourcesDir(study));
/** Find web sources for `topic` with one helper call that can search. `auto` (a lesson with no sources): only once per
 *  folder, and after a failure only after the wait. Returns nothing when it does not start, else the error text or "". */
export function findSources(study: string, topic: string, ask: (system: string, input: string) => Promise<string>, auto = false, now = Date.now(), system = findSystem()): Promise<string> | undefined {
  const dir = sourcesDir(study);
  if (!topic.trim() || finding.has(dir)) return undefined;
  if (auto && (existsSync(foundPath(study)) || now - (findFailed.get(dir) ?? -Infinity) < GUIDE_RETRY_MS)) return undefined;
  finding.add(dir);
  return ask(system, `Topic: ${topic.trim().slice(0, 300)}`).then(reply => {
    const found = parseFound(reply);
    if (!found) throw new Error("the search reply could not be read");
    writeFound(study, found); findFailed.delete(dir);
    return found.length ? "" : "No good sources found. Try another wording.";
  }).catch((e: Error) => { findFailed.set(dir, Date.now()); return e.message || "the search failed"; })
    .finally(() => finding.delete(dir));
}
/** Drop suggestions (added or not wanted). */
export const dropFound = (study: string, urls: string[]) => writeFound(study, readFound(study).filter(f => !urls.includes(f.url)));

/** Write a new source file without replacing one: "name.md", then "name (2).md" … Returns the file name. */
export function saveSource(study: string, stem: string, ext: string, data: string | Uint8Array) {
  const dir = sourcesDir(study);
  mkdirSync(dir, { recursive: true });
  for (let i = 1; ; i++) {
    const name = i === 1 ? `${stem}${ext}` : `${stem} (${i})${ext}`;
    try { writeFileSync(join(dir, name), data, { flag: "wx" }); return name; }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; }
  }
}

const WEB_SOURCE_BYTES = 30 * 1024 * 1024;
/** Save a web page (as Markdown text) or a PDF into the sources folder; its guide is then built as for any source.
 *  No title: the page's own. Returns the file name. */
export async function saveWebSource(study: string, url: URL, title: string, signal?: AbortSignal): Promise<string> {
  if (!/^https?:$/.test(url.protocol)) throw new Error("only http(s) pages can be added");
  if (/(^|\.)(youtube\.com|youtu\.be)$/i.test(url.hostname))
    throw new Error("a video has no page text. On YouTube, click Show transcript under the description, copy it, and add it with Copied text");
  const res = await fetch(url, { signal: AbortSignal.any([AbortSignal.timeout(30_000), ...(signal ? [signal] : [])]), headers: { "user-agent": "Mozilla/5.0 (Sage tutor)" } });
  if (!res.ok) throw new Error(`the page answered ${res.status} ${res.statusText}`);
  // shortcut: a server without content-length is read whole before the size check; stream it if huge pages appear.
  if (Number(res.headers.get("content-length") ?? 0) > WEB_SOURCE_BYTES) throw new Error("the file is over 30 MB");
  const bytes = new Uint8Array(await res.arrayBuffer()), type = res.headers.get("content-type") ?? "";
  if (bytes.length > WEB_SOURCE_BYTES) throw new Error("the file is over 30 MB");
  const pdf = /pdf/i.test(type) || new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";
  if (!pdf && !/html|text|xml|json/i.test(type)) throw new Error(`it is not a page or a PDF (${type || "unknown type"})`);
  const page = pdf ? "" : new TextDecoder().decode(bytes), body = /html/i.test(type) ? pageText(page) : page;
  if (!pdf && body.trim().length < 200) throw new Error("the page has almost no text (it may need a browser or a sign-in)");
  const name = title.trim() || pageText(page.match(/<title[^>]*>([^<]*)/i)?.[1] ?? "").trim() || url.hostname;
  return saveSource(study, slug(name), pdf ? ".pdf" : ".md", pdf ? bytes : `# ${name}\n\nSource: ${res.url}\n\n${body}\n`);
}

/** The learner's Google Drive for desktop folder ("My Drive"), when it is on this computer: Sources → Drive picks from it. */
export function driveFolder(): string {
  const home = process.env.USERPROFILE ?? process.env.HOME ?? "";
  const letters = process.platform === "win32" ? [..."GHIJKLMNOPQRSTUVWXYZDEF"].map(l => `${l}:\\My Drive`) : [];
  return [...letters, join(home, "Google Drive", "My Drive"), join(home, "Google Drive"), join(home, "My Drive")]
    .find(p => { try { return statSync(p).isDirectory(); } catch { return false; } }) ?? "";
}

/** read_source: a PDF page by page, scans as pictures. The tutor, side chats and helpers all get this one tool, so every
 *  model that works on the sources sees scanned pages itself, not someone's OCR text (2026-12-15). */
export const readSourceTool = (study: string) => pi.defineTool({
      name: "read_source", label: "Read a PDF",
      description: "Read a PDF (a source, a past paper, any PDF on this computer), page by page. Scanned pages (screenshots, photos) come back as pictures you can read, a few per call. The text is also saved in the sources folder's .text/ folder, so you can grep it afterwards. Use read for other files.",
      parameters: Type.Object({
        path: Type.String({ description: "a file name in this session's sources folder, or a full path" }),
        from: Type.Optional(Type.Number({ description: "first page (default 1)" })), to: Type.Optional(Type.Number({ description: "last page (default: as many as fit)" })),
      }),
      async execute(_id, { path, from, to }) {
        const file = resolve(sourcesDir(study), path.replace(/^["']|["']$/g, ""));
        if (!existsSync(file) || !statSync(file).isFile()) return text(`No such file: ${file}`);
        if (!/\.pdf$/i.test(file)) return text("Not a PDF: use the read tool for this file.");
        let body: string;
        try { body = await pdfText(file); } catch (e) { return text(`Could not read ${basename(file)}: ${(e as Error).message}. If it is a scan, ask the learner for photos of the pages (you can read images).`); }
        const pages = body.split(/\n\n(?=--- page \d+ ---)/), a = Math.max(1, from ?? 1), b = Math.min(pages.length, to ?? pages.length);
        let out = "", last = a - 1;
        const scans: number[] = [];
        for (let i = a - 1; i < b && out.length < 60_000 && scans.length < SCANS_PER_READ; i++, last++) {
          out += `${pages[i]}\n\n`;
          if (pages[i]!.endsWith(NO_TEXT)) scans.push(i + 1);
        }
        // Scanned pages come back as pictures, so you read them yourself instead of through a helper's description.
        const images = scans.length ? await pdfPageImages(file, scans).catch(() => []) : [];
        const head = `${basename(file)}: pages ${a}-${last} of ${pages.length}${last < b ? ` (more: from=${last + 1})` : ""}${images.length ? `. Pages ${images.map(i => i.page).join(", ")} are scans: their pictures follow, read them directly.` : ""}`;
        return { content: [{ type: "text" as const, text: `${head}\n\n${out.trim()}` }, ...images.map(i => ({ type: "image" as const, data: i.png, mimeType: "image/png" }))], details: undefined };
      },
});

export function sourceTools(study: string) {
  return (api: ExtensionAPI) => {
    api.registerTool(readSourceTool(study));

    api.registerTool({
      name: "save_pdf", label: "Make a PDF",
      description: "Print anything to a PDF (A4) and show it: notes, a worksheet, a formula sheet, a letter, a page you wrote. Give markdown ($…$ maths), a complete html page, or the path of an .md or .html file. It is saved in this session's sources folder. For study resources from the lesson (cheat sheet, practice test…), use make_resource with pdf: true instead, so they are listed with the lesson.",
      parameters: Type.Object({
        title: Type.String({ description: "short, e.g. 'Week 3 worksheet'" }),
        markdown: Type.Optional(Type.String()), html: Type.Optional(Type.String()),
        file: Type.Optional(Type.String({ description: "an .md or .html file to print instead" })),
      }),
      async execute(_id, { title, markdown, html, file }, _signal, _update, ctx) {
        let page = html?.trim() ? html : markdown?.trim() ? printPage(title, markdown) : "";
        if (!page && file) {
          const f = resolve(sourcesDir(study), file);
          if (!existsSync(f)) return text(`No such file: ${f}`);
          page = /\.html?$/i.test(f) ? readFileSync(f, "utf8") : printPage(title, readFileSync(f, "utf8"));
        }
        if (!page) return text("Give markdown, html or a file to print.");
        const pdf = join(sourcesDir(study), `${slug(title) || "document"}.pdf`);
        mkdirSync(dirname(pdf), { recursive: true });
        try { await printPdf(page, pdf); } catch (e) { return text(`The PDF could not be made: ${(e as Error).message}.`); }
        show(ctx, { title, file: pdf });
        return text(`Saved ${pdf} and showed it in the browser pane. Tell the learner in one line.`);
      },
    });
  };
}
