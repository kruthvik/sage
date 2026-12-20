// What read-aloud says, as words: LaTeX maths, symbols and units spoken the way a teacher says them, and text in
// other languages marked so Kokoro speaks it with that language's sounds (and, where Kokoro has one, its native voice).
// A language run sits between private-use characters ( + language index … ): they are not letters, so
// the reading cursor (tts.svelte.ts letters) still finds each sentence on screen.

/** Languages read-aloud knows: the espeak-ng code that turns their text into sounds, Kokoro's native voices for it
 *  ([female, male]) when it has them, and the BCP 47 tag for this computer's own voices. */
export const LANGS: Record<string, { espeak: string; kokoro?: [string, string]; bcp47: string }> = {
  en: { espeak: "en-us", bcp47: "en" },
  es: { espeak: "es", kokoro: ["ef_dora", "em_alex"], bcp47: "es" },
  fr: { espeak: "fr-fr", kokoro: ["ff_siwis", "ff_siwis"], bcp47: "fr" },
  it: { espeak: "it", kokoro: ["if_sara", "im_nicola"], bcp47: "it" },
  pt: { espeak: "pt-br", kokoro: ["pf_dora", "pm_alex"], bcp47: "pt" },
  hi: { espeak: "hi", kokoro: ["hf_alpha", "hm_omega"], bcp47: "hi" },
  ja: { espeak: "ja", kokoro: ["jf_alpha", "jm_kumo"], bcp47: "ja" },
  zh: { espeak: "cmn", kokoro: ["zf_xiaobei", "zm_yunjian"], bcp47: "zh" },
  de: { espeak: "de", bcp47: "de" }, nl: { espeak: "nl", bcp47: "nl" }, ru: { espeak: "ru", bcp47: "ru" }, el: { espeak: "el", bcp47: "el" },
  ar: { espeak: "ar", bcp47: "ar" }, ko: { espeak: "ko", bcp47: "ko" }, la: { espeak: "la", bcp47: "la" }, pl: { espeak: "pl", bcp47: "pl" },
  tr: { espeak: "tr", bcp47: "tr" }, vi: { espeak: "vi", bcp47: "vi" }, sv: { espeak: "sv", bcp47: "sv" }, he: { espeak: "he", bcp47: "he" },
};
const CODES = Object.keys(LANGS);
const END = "";
export const tag = (lang: string, text: string) => CODES.includes(lang) && lang !== "en" ? `${String.fromCharCode(0xE000 + CODES.indexOf(lang))}${text}${END}` : text;
/** A sentence as runs of one language each (lang undefined = the reader's own language). */
export function runs(text: string): { lang?: string; text: string }[] {
  const out: { lang?: string; text: string }[] = [];
  for (const m of text.matchAll(/([-])([^-]*)?|[^-]+/g)) {
    const t = (m[2] ?? m[0]).trim();
    if (t) out.push(m[1] ? { lang: CODES[m[1].charCodeAt(0) - 0xE000], text: t } : { text: t });
  }
  return out;
}
/** Like runs, untrimmed, with where each run's text starts in `text`: this computer's voices say one run at a time in
 *  its own language's voice, and word positions stay true to the sentence. */
export function langRuns(text: string): { lang?: string; text: string; at: number }[] {
  const out: { lang?: string; text: string; at: number }[] = [];
  for (const m of text.matchAll(/([-])([^-]*)?|[^-]+/g)) {
    const t = m[1] ? m[2] ?? "" : m[0], at = m.index! + (m[1] ? 1 : 0);
    if (/[\p{L}\p{N}]/u.test(t)) out.push(m[1] ? { lang: CODES[m[1].charCodeAt(0) - 0xE000], text: t, at } : { text: t, at });
  }
  return out;
}
export const plain = (text: string) => text.replace(/[-]/g, "");

// Text in another script is that language even when the tutor did not mark it.
const SCRIPTS: [RegExp, string][] = [
  [/[\p{Script=Devanagari}]+(?:[\s,.;:!?]+[\p{Script=Devanagari}]+)*/gu, "hi"],
  [/[\p{Script=Hiragana}\p{Script=Katakana}][\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー、。]*/gu, "ja"],
  [/[\p{Script=Han}][\p{Script=Han}，。、？！]*/gu, "zh"],
  [/[\p{Script=Cyrillic}]+(?:[\s,.;:!?-]+[\p{Script=Cyrillic}]+)*/gu, "ru"],
  [/[\p{Script=Arabic}]+(?:[\s،.؛:!?]+[\p{Script=Arabic}]+)*/gu, "ar"],
  [/[\p{Script=Hebrew}]+(?:[\s,.;:!?]+[\p{Script=Hebrew}]+)*/gu, "he"],
  [/[\p{Script=Hangul}]+(?:[\s,.;:!?]+[\p{Script=Hangul}]+)*/gu, "ko"],
  [/[\p{Script=Greek}]{2,}(?:\s+[\p{Script=Greek}]{2,})*/gu, "el"], // a lone α is maths, not Greek
];
function scripts(text: string) {
  // Only outside runs the tutor already marked.
  return text.split(/([-][^]*)/).map((part, i) => i % 2 ? part : SCRIPTS.reduce((t, [re, lang]) => t.replace(re, m => tag(lang, m)), part)).join("");
}

const GREEK: Record<string, string> = {
  alpha: "alpha", beta: "beta", gamma: "gamma", delta: "delta", epsilon: "epsilon", varepsilon: "epsilon", zeta: "zeta", eta: "eta", theta: "theta", vartheta: "theta",
  iota: "iota", kappa: "kappa", lambda: "lambda", mu: "mu", nu: "nu", xi: "ksi", pi: "pi", rho: "rho", sigma: "sigma", tau: "tau", upsilon: "upsilon",
  phi: "phi", varphi: "phi", chi: "chi", psi: "psi", omega: "omega",
};
const CMD: Record<string, string> = {
  ...GREEK, ...Object.fromEntries(Object.entries(GREEK).map(([k, v]) => [k[0]!.toUpperCase() + k.slice(1), `capital ${v}`])),
  partial: "partial", nabla: "del", infty: "infinity", cdot: "times", times: "times", div: "divided by", pm: "plus or minus", mp: "minus or plus",
  le: "is less than or equal to", leq: "is less than or equal to", ge: "is greater than or equal to", geq: "is greater than or equal to", ne: "is not equal to", neq: "is not equal to",
  approx: "is approximately", sim: "is similar to", equiv: "is equivalent to", propto: "is proportional to", to: "approaches", rightarrow: "gives", Rightarrow: "implies",
  implies: "implies", iff: "if and only if", leftrightarrow: "corresponds to", in: "in", notin: "not in", subset: "subset of", subseteq: "subset of", cup: "union", cap: "intersection",
  forall: "for all", exists: "there exists", int: "the integral of", iint: "the double integral of", oint: "the contour integral of", sum: "the sum of", prod: "the product of",
  lim: "the limit", sin: "sine", cos: "cosine", tan: "tangent", sec: "secant", csc: "cosecant", cot: "cotangent", arcsin: "arc sine", arccos: "arc cosine", arctan: "arc tangent",
  sinh: "hyperbolic sine", cosh: "hyperbolic cosine", tanh: "hyperbolic tangent", ln: "natural log of", log: "log of", exp: "e to the", det: "determinant of", max: "max", min: "min",
  ldots: "and so on", cdots: "and so on", dots: "and so on", angle: "angle", circ: "degrees", perp: "is perpendicular to", parallel: "is parallel to", hbar: "h bar", ell: "l",
  mathbb: "", mathrm: "", mathbf: "", text: "", textbf: "", operatorname: "", left: "", right: "", big: "", Big: "", displaystyle: "", quad: ",", qquad: ",",
};
const POWER: Record<string, string> = { "2": "squared", "3": "cubed", "-1": "inverse", T: "transpose", "\\prime": "prime", "'": "prime" };
const SYM: Record<string, string> = { "=": " equals ", "+": " plus ", "-": " minus ", "<": " is less than ", ">": " is greater than ", "/": " over ", "*": " times ", "!": " factorial ", ",": ", ", "|": " ", "'": " prime " };

/** The {…} group (or single token) starting at i, and where it ends. */
function group(s: string, i: number): [string, number] {
  while (s[i] === " ") i++;
  if (s[i] === "{") { let depth = 0, k = i; for (; k < s.length; k++) { if (s[k] === "{") depth++; else if (s[k] === "}" && --depth === 0) break; } return [s.slice(i + 1, k), k + 1]; }
  if (s[i] === "\\") { const m = s.slice(i).match(/^\\([a-zA-Z]+|.)/)!; return [m[0], i + m[0].length]; }
  return [s[i] ?? "", i + 1];
}

/** LaTeX as a teacher reads it aloud: "\frac{\partial f}{\partial x}" → "partial f over partial x". */
export function spokenMath(tex: string): string {
  const say = (s: string): string => {
    let out = "", i = 0;
    while (i < s.length) {
      const c = s[i]!;
      if (c === "\\") {
        const m = s.slice(i).match(/^\\([a-zA-Z]+|.)/)!; i += m[0].length; const name = m[1]!;
        if (name === "frac" || name === "dfrac" || name === "tfrac") { const [a, j] = group(s, i); const [b, k] = group(s, j); i = k; const A = say(a).trim(), B = say(b).trim(); out += A.includes(" ") || B.includes(" ") ? ` the fraction ${A}, over ${B}, ` : ` ${A} over ${B} `; }
        else if (name === "sqrt") { let n = ""; if (s[i] === "[") { const e = s.indexOf("]", i); n = s.slice(i + 1, e); i = e + 1; } const [a, j] = group(s, i); i = j; out += n === "3" ? ` the cube root of ${say(a)}, ` : n ? ` the ${say(n)}th root of ${say(a)}, ` : ` the square root of ${say(a)}, `; }
        else if (name === "vec" || name === "overrightarrow") { const [a, j] = group(s, i); i = j; out += ` vector ${say(a)} `; }
        else if (name === "hat") { const [a, j] = group(s, i); i = j; out += ` ${say(a)} hat `; }
        else if (name === "bar" || name === "overline") { const [a, j] = group(s, i); i = j; out += ` ${say(a)} bar `; }
        else if (name === "dot") { const [a, j] = group(s, i); i = j; out += ` ${say(a)} dot `; }
        else if (name === "binom") { const [a, j] = group(s, i); const [b, k] = group(s, j); i = k; out += ` ${say(a)} choose ${say(b)} `; }
        else if (["mathbb", "mathrm", "mathbf", "text", "textbf", "operatorname", "mathit", "mathcal"].includes(name)) { const [a, j] = group(s, i); i = j; out += name === "mathbb" ? ({ R: " the real numbers ", N: " the natural numbers ", Z: " the integers ", Q: " the rationals ", C: " the complex numbers " }[a] ?? ` ${a} `) : ` ${name.startsWith("text") ? a : say(a)} `; }
        else if (name === "," || name === ";" || name === "!" || name === " ") out += " ";
        else if (name === "{" || name === "}") out += " ";
        else out += ` ${CMD[name] ?? name} `;
      } else if (c === "^") {
        const [a, j] = group(s, i + 1); i = j;
        const key = a.trim();
        out += POWER[key] ? ` ${POWER[key]} ` : key === "\\circ" ? " degrees " : ` to the power of ${say(key).trim()}, `;
      } else if (c === "_") {
        const [a, j] = group(s, i + 1); i = j; out += ` sub ${say(a)} `;
      } else if (c === "(" || c === "[") {
        // f(x, y) → "f of x, y"; a bare bracket is just a pause.
        const prev = out.trimEnd().split(" ").pop() ?? "";
        out += /^[a-zA-Z]$/.test(prev) || prev === "prime" ? " of " : " ";
        i++;
      } else if (c === ")" || c === "]" || c === "{" || c === "}" || c === "&") { out += " "; i++; }
      else if (SYM[c]) { out += SYM[c]; i++; }
      else if (/[0-9.]/.test(c)) { const m = s.slice(i).match(/^[0-9]*\.?[0-9]+/)!; out += ` ${m[0]} `; i += m[0].length; }
      else if (/[a-zA-Z]/.test(c)) { out += ` ${c} `; i++; } // letters one by one: "xy" is x times y
      else { out += " "; i++; }
    }
    return out;
  };
  return say(tex).replace(/\s+,/g, ",").replace(/(,\s*)+/g, ", ").replace(/\s+/g, " ").replace(/^[,\s]+|[,\s]+$/g, "").trim();
}

// Symbols and units in plain text, and a few abbreviations a voice reads badly.
const TERMS: [RegExp, string][] = [
  [/(\d)\s*°\s*C\b/g, "$1 degrees Celsius"], [/(\d)\s*°\s*F\b/g, "$1 degrees Fahrenheit"], [/(\d)\s*°/g, "$1 degrees"], [/(\d)\s*K\b/g, "$1 kelvin"],
  [/(\d)\s*m\/s²|(\d)\s*m\/s\^2/g, "$1$2 metres per second squared"], [/(\d)\s*m\/s\b/g, "$1 metres per second"], [/(\d)\s*km\/h\b/g, "$1 kilometres per hour"],
  [/(\d)\s*kg\b/g, "$1 kilograms"], [/(\d)\s*mol\b/g, "$1 moles"], [/(\d)\s*kJ\b/g, "$1 kilojoules"], [/(\d)\s*J\b/g, "$1 joules"], [/(\d)\s*N\b/g, "$1 newtons"],
  [/(\d)\s*W\b/g, "$1 watts"], [/(\d)\s*V\b/g, "$1 volts"], [/(\d)\s*Ω/g, "$1 ohms"], [/(\d)\s*Hz\b/g, "$1 hertz"], [/(\d)\s*Pa\b/g, "$1 pascals"], [/(\d)\s*%/g, "$1 percent"],
  [/(\d)\s*cm\b/g, "$1 centimetres"], [/(\d)\s*mm\b/g, "$1 millimetres"], [/(\d)\s*km\b/g, "$1 kilometres"], [/(\d)\s*m\b/g, "$1 metres"], [/(\d)\s*g\b/g, "$1 grams"], [/(\d)\s*s\b/g, "$1 seconds"],
  [/\be\.g\./gi, "for example"], [/\bi\.e\./gi, "that is"], [/\betc\./gi, "and so on"], [/\bvs\.?(?=\s)/gi, "versus"], [/\bcf\./gi, "compare"], [/\bapprox\./gi, "approximately"],
  [/≈/g, " is approximately "], [/≠/g, " is not equal to "], [/≤/g, " is at most "], [/≥/g, " is at least "], [/±/g, " plus or minus "], [/×/g, " times "], [/÷/g, " divided by "],
  [/→|⟶/g, " gives "], [/⇒/g, " implies "], [/⇔/g, " if and only if "], [/∞/g, " infinity "], [/√/g, " square root of "], [/∑/g, " the sum of "], [/∫/g, " the integral of "],
  [/∂/g, " partial "], [/∆|Δ/g, " delta "], [/π/g, " pi "], [/θ/g, " theta "], [/λ/g, " lambda "], [/μ/g, " mu "], [/σ/g, " sigma "], [/ω/g, " omega "], [/α/g, " alpha "], [/β/g, " beta "],
  [/²/g, " squared"], [/³/g, " cubed"], [/½/g, " one half"], [/¼/g, " one quarter"], [/¾/g, " three quarters"], [/&/g, " and "],
];
export const spokenTerms = (text: string) => TERMS.reduce((t, [re, to]) => t.replace(re, to), text).replace(/[ \t]{2,}/g, " ");

const MATH = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$\p{N}])\$([^$\n]+?)\$(?!\p{N})/gu;
/** Markdown → words worth saying: no markup, links as their text, code named, maths and symbols said in words,
 *  marked language runs ([está]{lang=es}) and other scripts tagged for the voice. */
export function speechText(md: string): string {
  const text = md
    .replace(/<!--[\s\S]*?(-->|$)/g, "")
    .replace(/```[\s\S]*?(```|$)/g, "\n(code example)\n")
    .replace(/\[([^\]\n]{1,400})\]\{lang=([a-z]{2})(?:-[a-zA-Z]{2})?\}/g, (_, t: string, lang: string) => tag(lang, t))
    .replace(MATH, (all, dd, br, pa, d) => {
      if (d !== undefined && !/\\[a-zA-Z]|[\^_{]|^\S(?:.*\S)?$/.test(d)) return all; // "$500 and $200" stays text (lib/md.ts)
      const said = spokenMath((dd ?? br ?? pa ?? d) as string);
      return dd !== undefined || br !== undefined ? `\n${said}.\n` : said;
    })
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|EXAMPLE|DEFINITION|RULE|MISTAKE|SUMMARY)\]/gi, "")
    .replace(/^[ \t]*(?:>[ \t]*)*(?:#{1,6}|[-*+]|\d+[.)])?[ \t]+/gm, "")
    .replace(/^[ \t]*\|?[ \t:|-]*-[ \t:|-]*$/gm, "")
    .replace(/\|/g, ", ")
    .replace(/==/g, "")
    .replace(/[*_~`]+/g, "")
    .replace(/[ \t]+/g, " ");
  return scripts(spokenTerms(text));
}
