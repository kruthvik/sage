// The tutor's own file tools for this session's sources folder (lesson.ts sourcesDir): read a PDF's text, and print
// anything to a PDF. Sage ships them, so a fresh install reads and makes PDFs with no Pi package of the learner's.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { Type } from "typebox";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { show, slug, sourcesDir, text } from "./lesson.ts";
import { printPage, printPdf } from "./resources.ts";

const PDF_LIMITS = { bytes: 50 * 1024 * 1024, pages: 500, ms: 30_000 };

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

/** The page text of a source PDF, cached beside it in .text/ so grep and read work on it too. */
export async function pdfText(file: string) {
  const cache = join(dirname(file), ".text", `${basename(file)}.txt`);
  if (existsSync(cache) && statSync(cache).mtimeMs >= statSync(file).mtimeMs) return readFileSync(cache, "utf8");
  const body = (await pdfPages(file)).map((t, i) => `--- page ${i + 1} ---\n${t || "(no text on this page: a scan or an image)"}`).join("\n\n");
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
/** Build a guide for every source without one, in the background, one helper call per source. Text, Markdown and
 *  PDF only (images and Office files have no text here). `done` redraws the panel. */
export function ensureGuides(study: string, files: string[], ask: (system: string, input: string) => Promise<string>, done: () => void) {
  for (const f of files) {
    const key = `${sourcesDir(study)}|${f}`, file = join(sourcesDir(study), f);
    if (building.has(key) || existsSync(guidePath(study, f)) || !/\.(pdf|md|txt)$/i.test(f)) continue;
    building.add(key);
    void (async () => {
      const body = /\.pdf$/i.test(f) ? await pdfText(file) : readFileSync(file, "utf8");
      const guide = parseGuide(await ask(GUIDE_SYSTEM, `Source: ${f}\n\n${body.slice(0, 60_000)}`));
      if (!guide) return;
      mkdirSync(dirname(guidePath(study, f)), { recursive: true });
      writeFileSync(guidePath(study, f), JSON.stringify(guide));
      done();
    })().catch(() => {}).finally(() => building.delete(key));
  }
}

export function sourceTools(study: string) {
  return (api: ExtensionAPI) => {
    api.registerTool({
      name: "read_source", label: "Read a PDF",
      description: "Read the text of a PDF (a source, a past paper, any PDF on this computer), page by page. The text is also saved in the sources folder's .text/ folder, so you can grep it afterwards. Use read for other files.",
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
        for (let i = a - 1; i < b && out.length < 60_000; i++, last++) out += `${pages[i]}\n\n`;
        return text(`${basename(file)}: pages ${a}-${last} of ${pages.length}${last < b ? ` (more: from=${last + 1})` : ""}\n\n${out.trim()}`);
      },
    });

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
