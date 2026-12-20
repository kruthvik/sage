import { expect, test } from "bun:test";
import { checkPoster, posterHtml, resolvePosterPictures, type Poster } from "./poster.ts";
import { SAMPLE_POSTER } from "./poster-sample.ts";
import { MAKER_RULES, POSTER_GUIDE, RECIPES } from "./resource-prompts.ts";
import { KINDS } from "./resource-kinds.ts";

test("poster: the sample spec passes and draws every box, icons, answers, in the chosen theme with one accent", () => {
  expect(checkPoster(SAMPLE_POSTER)).toEqual([]);
  const html = posterHtml(SAMPLE_POSTER, "obsidian", "Cheat sheet", "Made by Sage on 2026-12-09");
  expect(html).toContain('data-theme="obsidian"'); // on screen: the learner's theme; the PDF is printed in "sage" (resources.ts)
  expect(posterHtml(SAMPLE_POSTER)).toContain('data-theme="sage"');
  expect(html).not.toMatch(/<section class="sec[^"]*" style="--h:#/); // no colour per box: Sage's one-accent look
  expect(html.match(/<section class="sec/g)?.length).toBe(SAMPLE_POSTER.sections.length + 1); // + the Answers box
  expect(html).toContain('class="cmp"');
  expect(html).toContain("<svg class=\"ic\"");
  expect(html).toContain("Answers");
  expect(html).toContain("You wrote:");
  expect(html).not.toContain("mermaid.min.js"); // only loaded when a diagram is there
});

test("poster: a one-page sheet is held to what fits one printed page, and drawn denser", () => {
  expect(checkPoster(SAMPLE_POSTER, "cheatsheet")).toEqual([]);
  const long: Poster = { title: "T", sections: Array.from({ length: 9 }, (_, i) => ({ title: `Box ${i}`, blocks: [{ type: "terms" as const, items: Array.from({ length: 8 }, () => ({ term: "term", meaning: "a plain line of about ten words to say what it means" })) }] })) };
  const out = checkPoster(long, "onepage");
  expect(out.some(l => /9 boxes/.test(l))).toBe(true);
  expect(out.some(l => /words: a one-page sheet/.test(l))).toBe(true);
  expect(checkPoster(long)).toEqual([]);
  expect(posterHtml(SAMPLE_POSTER, "sage", "", "", true)).toContain('class="one"');
});

test("coverage: a plural or the initials name a subtopic; a missing one is reported", async () => {
  const { missingSubtopics } = await import("./resources.ts");
  expect(missingSubtopics("CAFO vs rotational grazing. IPM: chemicals last.", ["CAFOs", "integrated pest management", "rotational grazing", "mine reclamation"])).toEqual(["mine reclamation"]);
});

test("poster: a wide box waits until a full row of boxes is above it", () => {
  const box = (title: string, wide = false) => ({ title, wide, blocks: [{ type: "terms" as const, items: [{ term: "a", meaning: "b" }, { term: "c", meaning: "d" }] }] });
  const p: Poster = { title: "T", sections: [box("A"), box("Wide", true), box("B"), box("C"), box("D")] };
  const order = [...posterHtml(p).matchAll(/<h2>([^<]+)<\/h2>/g)].map(m => m[1]);
  expect(order).toEqual(["A", "B", "C", "Wide", "D"]);
});

test("poster: problems name the place and the fix", () => {
  expect(checkPoster({ title: "T" })[0]).toMatch(/sections/);
  const wall: Poster = { title: "T", sections: [1, 2, 3].map(i => ({ title: `S${i}`, blocks: [{ type: "points" as const, items: [{ text: "word ".repeat(45).trim() }] }] })) };
  const out = checkPoster(wall);
  expect(out.some(l => l.startsWith("sections[0].blocks[0].items[0].text: 45 words"))).toBe(true);
  expect(out.some(l => /visual blocks/.test(l))).toBe(true);
  expect(out.some(l => /three boxes in a row are only lists/.test(l))).toBe(true);
  const bad: Poster = { ...SAMPLE_POSTER, sections: [{ title: "X", blocks: [{ type: "table", headers: ["a", "b"], rows: [["1"] as any] }] }, ...SAMPLE_POSTER.sections] };
  expect(checkPoster(bad).join("\n")).toMatch(/sections\[0\]\.blocks\[0\]/);
  // A bad block is checked against its own kind, not against every kind of block.
  const odd = { ...SAMPLE_POSTER, sections: [{ title: "X", blocks: [{ type: "terms", items: [{ term: "a" }] }, { type: "bullets", items: [] }] }, ...SAMPLE_POSTER.sections] };
  const said = checkPoster(odd).join("\n");
  expect(said).not.toMatch(/must be equal to constant/);
  expect(said).toMatch(/sections\[0\]\.blocks\[0\]\.items\[0\]/);
  expect(said).toMatch(/unknown block type "bullets"/);
});

test("poster: text is escaped, a single $ stays money, pictures resolve or drop", async () => {
  const p: Poster = { title: "<script>", sections: [{ title: "Cost", blocks: [{ type: "text", text: "$5 and $10, **bold**" }, { type: "image", find: "nothing here", caption: "x" }] }] };
  const html = posterHtml(p);
  expect(html).not.toContain("<script>alert");
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toContain("katex.min.js"); // no maths delimiters: nothing to render
  const fx = posterHtml({ title: "F", sections: [{ title: "Growth", blocks: [{ type: "formula", latex: "A=P(1+r)^t" }] }] });
  expect(fx).toContain("katex.min.js"); // a formula block brings its own delimiters, so KaTeX loads
  expect(html).toContain("<strong>bold</strong>");
  const none = await resolvePosterPictures(p, (async () => new Response("{}")) as unknown as typeof fetch);
  expect(none.sections[0]!.blocks.map(b => b.type)).toEqual(["text"]);
});

test("resource prompts: every kind has a recipe; the guide carries the blocks, icons and a full example", () => {
  for (const k of Object.keys(KINDS)) expect(RECIPES[k as keyof typeof RECIPES]?.length).toBeGreaterThan(80);
  expect(POSTER_GUIDE).toContain('"type":"compare"');
  expect(POSTER_GUIDE).toContain("trees");
  expect(POSTER_GUIDE).toContain(SAMPLE_POSTER.title);
  expect(MAKER_RULES.length).toBeGreaterThan(3000);
});
