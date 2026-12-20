// What the app gives a Sage page in a frame (apps/sage/page-kit.ts PAGE_RICH): the bundled KaTeX (offline) and a picture
// lookup. The page asks by message; the app answers with its own code and the same Wikimedia lookup question cards use.
import katexJs from "katex/dist/katex.min.js?raw";
import autoJs from "katex/dist/contrib/auto-render.min.js?raw";
import katexCss from "katex/dist/katex.min.css?inline";
import { findImage } from "../../../sage/images.ts";

const dataUri = async (url: string) => {
  const blob = await (await fetch(url)).blob();
  return await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
};

/** KaTeX's stylesheet with its fonts inline (woff2 only), so a page in an opaque-origin frame needs no network or file access. */
export async function inlineFonts(css: string, toData: (url: string) => Promise<string> = dataUri): Promise<string> {
  const urls = new Set<string>();
  const woff2 = css.replace(/src:\s*url\(["']?([^)"']+)["']?\)\s*format\(["']woff2["']\)[^;}]*/g, (_, u: string) => { urls.add(u); return `src:url(@@${u}@@) format("woff2")`; });
  const data = new Map(await Promise.all([...urls].map(async u => [u, u.startsWith("data:") ? u : await toData(u)] as const)));
  return woff2.replace(/@@([^@]+)@@/g, (_, u: string) => data.get(u)!);
}

let bundle: Promise<{ js: string; auto: string; css: string }> | undefined;
export const katexBundle = () => (bundle ??= inlineFonts(katexCss).then(css => ({ js: katexJs, auto: autoJs, css })).catch(e => { bundle = undefined; throw e; }));

// One lookup per picture: a card redrawn (or answered) shows the same picture without asking again.
const found = new Map<string, ReturnType<typeof findImage>>();
export function findPicture(query: string, drawing: boolean) {
  const key = `${drawing ? "d" : "p"}:${query}`;
  if (!found.has(key)) found.set(key, findImage(query, undefined, fetch, drawing).catch(() => null));
  return found.get(key)!;
}

/** The answer to a page's {sage: "katex?"} or {sage: "image?"} message, or null for any other message. */
export async function pageReply(data: any): Promise<object | null> {
  if (data?.sage === "katex?") return { sage: "katex", ...(await katexBundle()) };
  if (data?.sage === "image?" && typeof data.query === "string" && data.query.trim() && Number.isInteger(data.id)) {
    const img = await findPicture(data.query.trim().slice(0, 80), data.drawing === true);
    return { sage: "image", id: data.id, url: img?.url ?? "", alt: img?.title ?? "", credit: img ? `${img.credit}${img.license ? ` · ${img.license}` : ""}` : "" };
  }
  return null;
}
