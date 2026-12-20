// Safe maths formulas for study widgets: "sin(a*x) + y^2/2", "2x(1-x)", "e^(-t)". A small parser, never eval: the
// tutor's text is untrusted, so only numbers, named variables, + - * / ^, brackets and the functions below exist.
// Implicit multiplication works ("2x", "3(x+1)", "x y"), as people write it.

export type Fn = (vars: Record<string, number>) => number;

const FUNCS: Record<string, (...a: number[]) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, exp: Math.exp,
  ln: Math.log, log: Math.log10, log2: Math.log2, floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
  min: Math.min, max: Math.max, pow: Math.pow, mod: (a, b) => ((a % b) + b) % b,
  sec: x => 1 / Math.cos(x), csc: x => 1 / Math.sin(x), cot: x => 1 / Math.tan(x),
};
const CONSTS: Record<string, number> = { pi: Math.PI, π: Math.PI, e: Math.E, tau: 2 * Math.PI };

/** Compile a formula over the given variable names. Throws an Error that says what is wrong (the tutor reads it). */
export function compile(src: string, names: readonly string[]): Fn {
  if (src.length > 300) throw new Error("formula too long (300 characters at most)");
  const toks = src.replace(/\*\*/g, "^").replace(/[·×]/g, "*").replace(/−/g, "-").match(/\d*\.?\d+(?:e[+-]?\d+)?|[a-zA-Zπ_][a-zA-Z0-9_]*|\S/g) ?? [];
  let i = 0;
  const peek = () => toks[i], take = () => toks[i++];
  const fail = (why: string): never => { throw new Error(`${why} in "${src}"`); };
  const expect = (t: string) => { if (take() !== t) fail(`expected "${t}"`); };
  const starts = (t?: string) => !!t && (/^[\d.a-zA-Zπ_]/.test(t) || t === "(");

  // sum := product (("+"|"-") product)*   product := unary (("*"|"/"|implicit) unary)*   unary := "-" unary | power
  // power := atom ("^" unary)?   (right-assoc, and -x^2 = -(x^2) as in maths)
  function sum(): Fn {
    let l = product();
    while (peek() === "+" || peek() === "-") {
      const op = take(), a = l, b = product();
      l = op === "+" ? v => a(v) + b(v) : v => a(v) - b(v);
    }
    return l;
  }
  function product(): Fn {
    let l = unary();
    for (;;) {
      const t = peek();
      if (t === "*" || t === "/") { take(); const a = l, b = unary(); l = t === "*" ? v => a(v) * b(v) : v => a(v) / b(v); }
      else if (starts(t)) { const a = l, b = power(); l = v => a(v) * b(v); }
      else return l;
    }
  }
  function unary(): Fn {
    if (peek() === "-") { take(); const a = unary(); return v => -a(v); }
    if (peek() === "+") { take(); return unary(); }
    return power();
  }
  function power(): Fn {
    const base = atom();
    if (peek() !== "^") return base;
    take(); const ex = unary();
    return v => Math.pow(base(v), ex(v));
  }
  function atom(): Fn {
    const t = take();
    if (t === undefined) return fail("formula ends too early");
    if (t === "(") { const e = sum(); expect(")"); return e; }
    if (t === "|") { const e = sum(); expect("|"); return v => Math.abs(e(v)); }
    if (/^[\d.]/.test(t)) { const n = Number(t); if (!Number.isFinite(n)) fail(`bad number "${t}"`); return () => n; }
    if (names.includes(t)) return v => (Object.hasOwn(v, t) ? v[t]! : NaN);
    if (Object.hasOwn(FUNCS, t) && peek() === "(") {
      take(); const args = [sum()];
      while (peek() === ",") { take(); args.push(sum()); }
      expect(")");
      const f = FUNCS[t]!;
      return v => f(...args.map(a => a(v)));
    }
    if (Object.hasOwn(CONSTS, t)) { const c = CONSTS[t]!; return () => c; }
    return fail(`unknown name "${t}" (variables: ${names.join(", ") || "none"}; functions: ${Object.keys(FUNCS).join(", ")})`);
  }
  const f = sum();
  if (i < toks.length) fail(`unexpected "${toks[i]}"`);
  return f;
}
