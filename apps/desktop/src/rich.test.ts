// LaTeX and images everywhere: Markdown pictures (lib/md.ts), the bundled KaTeX for Sage pages (lib/page-host.ts)
// and the script that asks for it inside every page (apps/sage/page-kit.ts PAGE_RICH).
import { describe, expect, it } from "vitest";
import { md } from "./lib/md.ts";
import { inlineFonts, pageReply } from "./lib/page-host.ts";
import { PAGE_RICH, THEMED } from "../../sage/page-kit.ts";

describe("md pictures", () => {
  it("shows Wikimedia and inline raster pictures, nothing else", () => {
    expect(md("![cell](https://upload.wikimedia.org/a/b.png)")).toContain('<img class="md-img" src="https://upload.wikimedia.org/a/b.png" alt="cell"');
    expect(md("![dot](data:image/png;base64,iVBORw0=)")).toContain("<img ");
    expect(md("![x](https://evil.example/a.png)")).not.toContain("<img");
    expect(md("![x](data:image/svg+xml;base64,PHN2Zz4=)")).not.toContain("<img");
    expect(md('![x" onerror="y](https://upload.wikimedia.org/a.png)')).not.toMatch(/onerror="y/);
  });
  it("typesets maths next to a picture", () => {
    expect(md("$x^2$ ![a](https://upload.wikimedia.org/a.png)", true)).toMatch(/katex.*<img/s);
  });
});

describe("page host", () => {
  it("inlines only the woff2 fonts as data", async () => {
    const css = '@font-face{font-family:K;src:url(/a.woff2) format("woff2"),url(/a.woff) format("woff"),url(/a.ttf) format("truetype")}';
    const out = await inlineFonts(css, async u => `data:font/x;base64,${u.length}`);
    expect(out).toBe('@font-face{font-family:K;src:url(data:font/x;base64,8) format("woff2")}');
  });
  it("answers the katex request with the bundled code", async () => {
    const r = (await pageReply({ sage: "katex?" })) as any;
    expect(r.sage).toBe("katex");
    expect(r.js).toContain("katex");
    expect(r.auto).toContain("renderMathInElement");
    expect(typeof r.css).toBe("string"); // vitest skips CSS, so only a real build fills it
  }, 20_000);
  it("ignores other messages and bad image requests", async () => {
    expect(await pageReply({ sage: "submit" })).toBeNull();
    expect(await pageReply({ sage: "image?", id: "x", query: "cell" })).toBeNull();
  });
});

describe("page script", () => {
  it("is in every themed page", () => expect(THEMED).toContain(PAGE_RICH));
  it("asks the app for KaTeX when the page holds maths, and for pictures", () => {
    const sent: any[] = [];
    const fake = { postMessage: (m: any) => sent.push(m) };
    Object.defineProperty(HTMLElement.prototype, "innerText", { configurable: true, get() { return this.textContent; } });
    document.body.innerHTML = '<p>Area is $\\pi r^2$ here</p><img data-picture="mitochondrion">';
    new Function("parent", PAGE_RICH.replace(/^<script>|<\/script>$/g, ""))(fake);
    expect(sent.map(m => m.sage)).toEqual(["image?", "katex?"]);
    const img = document.querySelector("img")!;
    const reply = (data: any) => { const e = new MessageEvent("message", { data }); Object.defineProperty(e, "source", { value: fake }); window.dispatchEvent(e); };
    reply({ sage: "image", id: sent[0].id, url: "https://upload.wikimedia.org/m.png", alt: "Mitochondrion", credit: "A" });
    expect(img.getAttribute("src")).toBe("https://upload.wikimedia.org/m.png");
    expect(img.alt).toBe("Mitochondrion");
    reply({ sage: "katex", css: ".katex{}", js: "", auto: "" });
    return Promise.resolve().then(() => expect(document.head.querySelector("style")?.textContent).toBe(".katex{}"));
  });
});
