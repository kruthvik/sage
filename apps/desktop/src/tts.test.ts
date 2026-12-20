import { describe, expect, it, test } from "vitest";
import { joinFrom, sentences, speechText } from "./lib/tts.svelte.ts";

describe("read aloud text", () => {
  it("drops markup and names code and display maths", () => {
    const t = speechText("## Photosynthesis\n- Plants make **sugar** from [light](https://x.y).\n```py\nprint(1)\n```\n$$E=mc^2$$\n> [!TIP] Remember it.");
    expect(t).not.toMatch(/[#*`[\]]/);
    expect(t).toContain("Plants make sugar from light.");
    expect(t).toContain("(code example)");
    expect(t).toContain("E equals m c squared."); // maths is said, not skipped
    expect(t).toContain("Remember it.");
  });

  it("splits into sentences and lines; headings stand alone", () => {
    expect(sentences("Cells divide. Then they grow!\nNext step", true)).toEqual(["Cells divide.", "Then they grow!", "Next step"]);
  });

  it("while streaming, holds back the unfinished sentence and keeps decimals whole", () => {
    expect(sentences("Pi is 3.14 roughly. The next one is still bei", false)).toEqual(["Pi is 3.14 roughly."]);
    expect(sentences("No full stop yet", false)).toEqual([]);
    // Text already counted never changes as more streams in, so positions stay stable.
    const a = sentences("One. Two. Thr", false), b = sentences("One. Two. Three. Fo", false);
    expect(b.slice(0, a.length)).toEqual(a);
  });

  it("joins sentences from a picked word into one utterance and maps its words back", () => {
    const { text, where, end } = joinFrom(["Cells divide.", "Then they grow!", "Next step"], 0, 6);
    expect(text).toBe("divide. Then they grow! Next step ");
    expect(end).toBe(3);
    expect(where(0)).toEqual([0, 6]);                          // "divide" is at 6 in sentence 0
    expect(where(text.indexOf("grow"))).toEqual([1, 10]);      // "grow" is at 10 in sentence 1
    expect(where(text.indexOf("step"))).toEqual([2, 5]);
  });
});

test("maths, units and other languages are read as words, and the cursor still finds the sentence", async () => {
  const { spokenMath, speechText, runs, plain } = await import("./lib/speech.ts");
  const { letters } = await import("./lib/tts.svelte.ts");
  expect(spokenMath(String.raw`\frac{\partial f}{\partial x}`)).toBe("the fraction partial f, over partial x");
  expect(spokenMath("f(x,y)=x^2+2y")).toBe("f of x, y equals x squared plus 2 y");
  expect(spokenMath(String.raw`\sqrt{x^2+1}`)).toBe("the square root of x squared plus 1");
  expect(speechText("It moves at 3 m/s, e.g. a walk; 20 °C ≈ room.")).toBe("It moves at 3 metres per second, for example a walk; 20 degrees Celsius is approximately room.");
  expect(speechText("We hold $y$ fixed. It costs $500 and $200.")).toBe("We hold y fixed. It costs $500 and $200.");
  const mixed = speechText("Say [está]{lang=es} here, then 你好.");
  expect(runs(mixed)).toEqual([{ text: "Say" }, { lang: "es", text: "está" }, { text: "here, then" }, { lang: "zh", text: "你好。".slice(0, 2) }, { text: "." }]);
  expect(letters(mixed).s).toBe(letters(plain(mixed)).s); // the tags are not letters
  // This computer's voices say each run in turn; each run knows where it sits in the sentence (for the reading cursor).
  const { langRuns } = await import("./lib/speech.ts");
  const parts = langRuns(mixed);
  expect(parts.map(r => r.lang)).toEqual([undefined, "es", undefined, "zh"]); // "." alone has no letters: not said
  for (const r of parts) expect(mixed.slice(r.at, r.at + r.text.length)).toBe(r.text);
});

test("Spanish becomes the sounds Kokoro's Spanish voices read (the bundled eSpeak has English only)", async () => {
  const { spanishIpa } = await import("./lib/spanish-ipa.ts");
  // The stress mark sits right before the stressed vowel, as Kokoro was trained (eSpeak style).
  expect(spanishIpa("¿Viste a Clara? —Sí, la vi.")).toBe("bˈiste a klˈaɾa? ,sˈi, la bˈi.");
  expect(spanishIpa("No, todavía no la archivé.")).toBe("no, toðaβˈia no la aɾtʃiβˈe.");
  expect(spanishIpa("guitarra perro ciudad llamar niño")).toBe("ɡitˈara pˈero siuðˈað ʝamˈaɾ nˈiɲo");
  expect(spanishIpa("encontraste")).toBe("enkontɾˈaste");
});
