import { describe, expect, it } from "vitest";
import { joinFrom, sentences, speechText } from "./lib/tts.svelte.ts";

describe("read aloud text", () => {
  it("drops markup and names code and display maths", () => {
    const t = speechText("## Photosynthesis\n- Plants make **sugar** from [light](https://x.y).\n```py\nprint(1)\n```\n$$E=mc^2$$\n> [!TIP] Remember it.");
    expect(t).not.toMatch(/[#*`[\]]/);
    expect(t).toContain("Plants make sugar from light.");
    expect(t).toContain("(code example)");
    expect(t).toContain("(formula)");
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
