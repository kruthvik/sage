// Spanish text → the IPA sounds Kokoro reads (lib/kokoro.worker.ts). The bundled eSpeak NG (the phonemizer package)
// has English data only, so Spanish runs fell back to the English voice (2026-12-13: "it's not switching"). Spanish
// spelling is regular enough for rules. Latin American pronunciation (seseo: "c" before e/i and "z" say s), the
// variety most US classes teach.
// shortcut: Spanish only; other languages still fall back to English sounds. Upgrade: a full eSpeak NG build.

const V = "aeiouáéíóúü";
const ACCENT: Record<string, string> = { á: "a", é: "e", í: "i", ó: "o", ú: "u", ü: "u" };
// Unstressed little words, as eSpeak reads them.
const CLITIC = new Set(["a", "al", "de", "del", "el", "la", "las", "lo", "los", "le", "les", "me", "te", "se", "nos", "os", "un", "una", "y", "o", "u", "e", "en", "con", "por", "que", "su", "sus", "mi", "mis", "tu", "tus", "si", "no", "ni", "es"]);

/** One word's letters → [sound, isVowel, stressed by its accent mark] units. */
function units(w: string): [string, boolean, boolean][] {
  const out: [string, boolean, boolean][] = [];
  for (let i = 0; i < w.length; i++) {
    const c = w[i]!, n = w[i + 1] ?? "", front = "eiéí".includes(n);
    const vowelNear = (k: number) => !!w[k] && V.includes(w[k]!);
    if (V.includes(c)) { out.push([ACCENT[c] ?? c, true, c in ACCENT && c !== "ü"]); continue; }
    if (c === "c" && n === "h") { out.push(["tʃ", false, false]); i++; }
    else if (c === "l" && n === "l") { out.push(["ʝ", false, false]); i++; }
    else if (c === "r" && n === "r") { out.push(["r", false, false]); i++; }
    else if (c === "q" && n === "u") { out.push(["k", false, false]); i++; }
    else if (c === "g" && n === "u" && "eiéí".includes(w[i + 2] ?? "")) { out.push([vowelNear(i - 1) ? "ɣ" : "ɡ", false, false]); i++; }
    else if (c === "c") out.push([front ? "s" : "k", false, false]);
    else if (c === "g") out.push([front ? "x" : vowelNear(i - 1) && vowelNear(i + 1) ? "ɣ" : "ɡ", false, false]);
    else if (c === "z") out.push(["s", false, false]);
    else if (c === "j") out.push(["x", false, false]);
    else if (c === "ñ") out.push(["ɲ", false, false]);
    else if (c === "h") continue; // silent
    else if (c === "x") out.push(["ks", false, false]);
    else if (c === "y") out.push(vowelNear(i + 1) ? ["ʝ", false, false] : ["i", true, false]);
    else if (c === "b" || c === "v") out.push([vowelNear(i - 1) && vowelNear(i + 1) ? "β" : "b", false, false]);
    else if (c === "d") out.push([vowelNear(i - 1) && (vowelNear(i + 1) || i === w.length - 1) ? "ð" : "d", false, false]);
    else if (c === "r") out.push([i === 0 || "nls".includes(w[i - 1]!) ? "r" : "ɾ", false, false]);
    else if (/[a-zñ]/.test(c)) out.push([c, false, false]);
  }
  return out;
}

/** A word in IPA, with ˈ before its stressed syllable. */
export function spanishWord(word: string): string {
  const w = word.toLowerCase(), u = units(w);
  // Syllable nuclei: a vowel run, split where two strong vowels (a, e, o) meet or an accented i/u stands.
  const nuclei: number[] = [];
  u.forEach(([s, v, acc], k) => {
    if (!v) return;
    const prev = u[k - 1];
    const joins = prev?.[1] && !(("aeo".includes(s) && "aeo".includes(prev[0])) || (acc && "iu".includes(s)) || (prev[2] && "iu".includes(prev[0])));
    if (!joins) nuclei.push(k);
  });
  if (!nuclei.length) return u.map(x => x[0]).join("");
  let stress = u.findIndex(x => x[2]);
  if (stress >= 0) stress = [...nuclei].reverse().find(k => k <= stress)!;
  else if (nuclei.length === 1) stress = CLITIC.has(w) ? -1 : nuclei[0]!;
  else stress = /[aeiouns]$/.test(w) ? nuclei.at(-2)! : nuclei.at(-1)!;
  if (stress < 0) return u.map(x => x[0]).join("");
  // ˈ goes right before the stressed vowel, as eSpeak writes it and Kokoro was trained on. Before the syllable's first
  // consonant it sounded garbled: Whisper understood 40% of the words, against 97% this way (2026-12-13 check).
  return u.slice(0, stress).map(x => x[0]).join("") + "ˈ" + u.slice(stress).map(x => x[0]).join("");
}

/** Spanish text → IPA for Kokoro: words in IPA, the punctuation Kokoro knows kept, ¿ and ¡ dropped. */
export function spanishIpa(text: string): string {
  return text.replace(/[¿¡«»“”"]/g, "").replace(/[—–]/g, ",").replace(/\p{L}+/gu, spanishWord).replace(/\s+/g, " ").trim();
}
