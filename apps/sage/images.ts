// show_image: a real picture from Wikimedia Commons (free, licensed media) inline in the chat: a painting, a cell, a
// map, a historical photo, an apparatus. One search call, no model call, and the tutor gets back one short line (the
// picture's title and credit), so it stays fast and cheap in tokens. The app draws the picture from the tool's details.
import { Type } from "typebox";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export interface ImageAsset { url: string; page: string; title: string; credit: string; license: string; caption: string; width: number; height: number }

const API = "https://commons.wikimedia.org/w/api.php";
const strip = (html: string) => html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

/** The best picture for a search on Wikimedia Commons, or null. Only bitmap and SVG images, served from Wikimedia (upload.wikimedia.org, or thumb.wikimedia.org for thumbnails since 2026).
 *  drawing: drawings only (SVG diagrams, icons and clipart), no photos. */
export async function findImage(query: string, signal?: AbortSignal, fetcher: typeof fetch = fetch, drawing = false): Promise<Omit<ImageAsset, "caption"> | null> {
  const q = new URLSearchParams({ action: "query", format: "json", origin: "*", generator: "search", gsrsearch: `${query} filetype:${drawing ? "drawing" : "bitmap|drawing"}`,
    gsrnamespace: "6", gsrlimit: "6", prop: "imageinfo", iiprop: "url|size|extmetadata|mime", iiurlwidth: "960" });
  const r = await fetcher(`${API}?${q}`, { signal, headers: { "Api-User-Agent": "Sage-tutor/1.0" } });
  if (!r.ok) throw new Error(`Wikimedia Commons answered ${r.status}`);
  const pages = Object.values((await r.json() as any)?.query?.pages ?? {}) as any[];
  pages.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    const url = String(ii?.thumburl ?? ii?.url ?? "").replace(/\?utm_[^#]*$/, ""); // thumbnails carry tracking parameters
    if (!/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(url) || !/^image\/(jpeg|png|gif|webp|svg\+xml)$/.test(ii?.mime ?? "")) continue;
    const meta = ii.extmetadata ?? {};
    return { url, page: ii.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}`, title: String(p.title).replace(/^File:/, "").replace(/\.\w+$/, ""),
      credit: strip(meta.Artist?.value ?? "").slice(0, 120) || "Wikimedia Commons", license: strip(meta.LicenseShortName?.value ?? "").slice(0, 40),
      width: ii.thumbwidth ?? ii.width ?? 0, height: ii.thumbheight ?? ii.height ?? 0 };
  }
  return null;
}

export function imageTools(fetcher: typeof fetch = fetch) {
  return (api: ExtensionAPI) => {
    api.registerTool({ name: "show_image", label: "Show a picture",
      description: "Show a real picture inline in the chat, where you call it, from Wikimedia Commons (free media): a painting or artwork, a historical photo or document, an organism, cell or organ, a map, a landmark, a lab apparatus, a rock or mineral, an instrument. Use it when seeing the real thing teaches more than words: dual coding for history, biology, geography, art, chemistry, physics set-ups. query: 2–5 plain English words naming the thing (e.g. 'mitochondrion electron micrograph', 'Treaty of Versailles signing'). drawing: true for a clean drawing, icon or clipart instead of a photo (a labelled diagram of a thing, a simple illustration). caption: one sentence on what to notice. Not for diagrams of ideas (use map or show_study_widget) and never the answer to a question you are about to ask.",
      parameters: Type.Object({ query: Type.String({ minLength: 2, maxLength: 120 }), caption: Type.String({ maxLength: 300 }), drawing: Type.Optional(Type.Boolean()) }),
      async execute(_id, { query, caption, drawing }, signal) {
        const out = (text: string, image?: ImageAsset) => ({ content: [{ type: "text" as const, text }], details: { image } as { image?: ImageAsset } });
        let found: Awaited<ReturnType<typeof findImage>>;
        try { found = await findImage(query, signal, fetcher, drawing); }
        catch (e) { return out(`No picture shown: ${(e as Error).message}. Carry on without it.`); }
        if (!found) return out(`No picture found for "${query}". Try other words once, or carry on without it.`);
        const image: ImageAsset = { ...found, caption };
        return out(`Shown: "${image.title}" (${image.credit}${image.license ? `, ${image.license}` : ""}).`, image);
      },
    });
  };
}
