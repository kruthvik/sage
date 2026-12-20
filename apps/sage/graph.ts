// The lesson as a concept graph: its topics (the plan's nodes) and their ideas (subtopics), with "needs" and "related"
// links, and a mastery estimate per topic and idea that lets one answer inform the ideas it depends on.
// Research (2026-12-07, ~/.feynman/runs/20261207-145524-graph): prerequisite links from a model are uncertain (LLM
// extraction F1 ≈ .3, AlRabah 2026 arXiv:2602.17111), so they are soft factors, never locks; a small exact joint
// distribution avoids counting one answer twice (Käser 2014, Bayesian networks for skill topologies); "ready" follows the
// outer fringe of Knowledge Space Theory (Doignon & Falmagne, arXiv:1511.06757). The rules-based mastery in mastery.ts
// still decides progress: this estimate only informs the map and what to check next. Pure functions: no I/O.
import { level, PASS, type Attempt, type Node } from "./mastery.ts";

export type LinkKind = "needs" | "related";
/** A link between two topics ("2") or ideas ("2.1"): from → to; "needs" = `to` builds on `from`. */
export type Link = { from: string; to: string; kind: LinkKind };

// ENGINEERING_DEFAULT (research placeholders, not calibrated): a known idea is answered right 90% of the time, an unknown
// one 20% (guessing, partial credit); knowing an idea without what it needs is 70% less likely than with it.
const SLIP = .1, GUESS = .2, PENALTY = .7;
/** Answers older than the last few on a variable are left out: the learner has learnt since (no forgetting model). */
const RECENT = 4;
/** Exact inference is 2^n: larger groups are split (a lesson has 3-7 topics, a topic 2-6 ideas). */
export const MAX_VARS = 12;

export type Evidence = { vars: number[]; correct: boolean };
/** P(mastered) per variable: an exact joint over 2^n states with a soft factor per "needs" edge [from, to] and one
 *  likelihood per answer (an answer on several variables needs all of them). */
export function marginals(n: number, needs: [number, number][], evidence: Evidence[]): number[] {
  const w = weights(n, needs, evidence), total = w.reduce((a, b) => a + b, 0) || 1;
  return Array.from({ length: n }, (_, i) => { let p = 0; w.forEach((x, s) => { if (s >> i & 1) p += x; }); return p / total; });
}
/** The unnormalised weight of each of the 2^n mastery states (bit i = variable i mastered). */
function weights(n: number, needs: [number, number][], evidence: Evidence[]) {
  if (n > MAX_VARS) throw new Error(`at most ${MAX_VARS} variables`);
  const w = new Float64Array(1 << n);
  for (let s = 0; s < w.length; s++) {
    let p = 1;
    for (const [u, v] of needs) if ((s >> v & 1) && !(s >> u & 1)) p *= 1 - PENALTY;
    for (const e of evidence) {
      const known = e.vars.every(i => s >> i & 1);
      p *= e.correct ? (known ? 1 - SLIP : GUESS) : (known ? SLIP : 1 - GUESS);
    }
    w[s] = p;
  }
  return w;
}
/** P(every listed variable mastered at once): how ready the learner is for what needs them (1 if it needs nothing). */
export function allMastered(n: number, needs: [number, number][], evidence: Evidence[], vars: number[]) {
  if (!vars.length) return 1;
  const w = weights(n, needs, evidence); let all = 0, total = 0;
  w.forEach((p, s) => { total += p; if (vars.every(i => s >> i & 1)) all += p; });
  return total ? all / total : 0;
}

type LessonLike = { nodes: Node[]; attempts: Attempt[]; current: number; links?: Link[] };
const topicId = (i: number) => String(i + 1);
const ideaId = (i: number, k: number) => `${i + 1}.${k + 1}`;
/** The ideas' ids that exist in this lesson ("2.1" = topic 2, idea 1), from a tool's list; unknown ones are dropped. */
export function validConcepts(lesson: { nodes: Node[] }, ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const ok = new Set(lesson.nodes.flatMap((n, i) => [topicId(i), ...(n.subtopics ?? []).map((_, k) => ideaId(i, k))]));
  return [...new Set(ids.map(x => String(x).trim()).filter(x => ok.has(x)))].slice(0, 6);
}
/** The tutor's links, kept only where both ends exist; "needs" links that would close a cycle are dropped. */
export function cleanLinks(lesson: { nodes: Node[] }, links: unknown): Link[] {
  if (!Array.isArray(links)) return [];
  const out: Link[] = [];
  for (const l of links) {
    const [from, to] = validConcepts(lesson, [l?.from]).concat(validConcepts(lesson, [l?.to]));
    const kind: LinkKind = l?.kind === "related" ? "related" : "needs";
    if (!from || !to || from === to || l?.from !== from || l?.to !== to || out.some(o => o.from === from && o.to === to)) continue;
    if (kind === "needs" && reaches(out, to, from)) continue; // to already leads to from: a cycle
    out.push({ from, to, kind });
  }
  return out.slice(0, 60);
}
const reaches = (links: Link[], a: string, b: string): boolean => {
  const seen = new Set<string>(), stack = [a];
  while (stack.length) { const x = stack.pop()!; if (x === b) return true; if (seen.has(x)) continue; seen.add(x); stack.push(...links.filter(l => l.kind === "needs" && l.from === x).map(l => l.to)); }
  return false;
};

/** What a topic needs: its plan `needs` (default: the topic before), plus "needs" links between topics or their ideas. */
export function topicNeeds(lesson: LessonLike): [number, number][] {
  const pairs = new Set<string>();
  lesson.nodes.forEach((n, i) => { for (const d of n.needs ?? (i ? [i] : [])) if (d >= 1 && d <= lesson.nodes.length && d - 1 !== i) pairs.add(`${d - 1}>${i}`); });
  for (const l of lesson.links ?? []) if (l.kind === "needs") {
    const a = Number.parseInt(l.from) - 1, b = Number.parseInt(l.to) - 1;
    if (a !== b && lesson.nodes[a] && lesson.nodes[b] && !pairs.has(`${b}>${a}`)) pairs.add(`${a}>${b}`);
  }
  return [...pairs].map(p => p.split(">").map(Number) as [number, number]);
}

/** Graded, unaided answers that count as evidence (no hints, no exit check), newest last. */
const evidenceOf = (attempts: Attempt[]) => attempts.filter(a => a.score !== undefined && !a.supported && !a.exit);
const recent = <T>(xs: T[]) => xs.slice(-RECENT);

/** P(mastered) per topic, and P(everything it needs is mastered) = how ready it is. */
export function topicEstimates(lesson: LessonLike) {
  const n = Math.min(lesson.nodes.length, MAX_VARS), needs = topicNeeds(lesson).filter(([a, b]) => a < n && b < n);
  const graded = evidenceOf(lesson.attempts);
  const evidence = Array.from({ length: n }, (_, i) => recent(graded.filter(a => a.node === i))).flat()
    .map(a => ({ vars: [a.node], correct: a.score! >= PASS }));
  const p = marginals(n, needs, evidence);
  const ready = Array.from({ length: n }, (_, i) => allMastered(n, needs, evidence, needs.filter(([, b]) => b === i).map(([a]) => a)));
  return { p, ready, needs, answers: Array.from({ length: n }, (_, i) => graded.filter(a => a.node === i).length) };
}

/** P(mastered) per idea of one topic, from answers tagged with its ideas; ideas with no tagged answer get none. */
export function ideaEstimates(lesson: LessonLike, i: number) {
  const ideas = (lesson.nodes[i]?.subtopics ?? []).slice(0, MAX_VARS), ids = ideas.map((_, k) => ideaId(i, k));
  const needs = (lesson.links ?? []).filter(l => l.kind === "needs" && ids.includes(l.from) && ids.includes(l.to)).map(l => [ids.indexOf(l.from), ids.indexOf(l.to)] as [number, number]);
  const tagged = evidenceOf(lesson.attempts).filter(a => a.node === i && a.concepts?.some(c => ids.includes(c)));
  const evidence = ids.flatMap((id, k) => recent(tagged.filter(a => a.concepts!.includes(id))).map(a => ({ a, k })));
  const once = [...new Map(evidence.map(({ a }) => [a.id, a])).values()]
    .map(a => ({ vars: a.concepts!.filter(c => ids.includes(c)).map(c => ids.indexOf(c)), correct: a.score! >= PASS }));
  const answered = ids.map(id => tagged.some(a => a.concepts!.includes(id)));
  return { ids, p: ids.length ? marginals(ids.length, needs, once) : [], answered };
}

export type GraphNode = { id: string; label: string; kind: "topic" | "idea"; topic: number; p: number; ready: number;
  state: "new" | "inferred" | "learning" | "mastered" | "retained"; current: boolean; answers: number };
export type LessonGraph = { nodes: GraphNode[]; links: (Link | { from: string; to: string; kind: "part" })[]; next?: string };

/** Mastery comes from the tutor's rules (mastery.ts level); with none yet, answers make it "learning", and a high
 *  estimate from related answers alone is only "inferred" (shown apart from what was tested directly). */
const stateOf = (p: number, answered: boolean, lv: string): GraphNode["state"] =>
  lv === "long_term" ? "retained" : lv === "short_term" ? "mastered" : answered ? "learning" : p > .6 ? "inferred" : "new";

/** The whole lesson as a graph for the app's map: topics, their ideas (part-of), and every link. `next` = the topic to
 *  study next: the current one, unless something it needs looks shaky (then that, as a quick check, never a lock). */
export function lessonGraph(lesson: LessonLike): LessonGraph {
  const t = topicEstimates(lesson);
  const nodes: GraphNode[] = [], links: LessonGraph["links"] = [];
  lesson.nodes.forEach((node, i) => {
    const lv = level(node, lesson.attempts, i), p = t.p[i] ?? 0;
    nodes.push({ id: topicId(i), label: node.title, kind: "topic", topic: i, p, ready: t.ready[i] ?? 1, state: stateOf(p, !!t.answers[i], lv), current: i === lesson.current, answers: t.answers[i] ?? 0 });
    const ideas = ideaEstimates(lesson, i);
    (node.subtopics ?? []).slice(0, MAX_VARS).forEach((label, k) => {
      // An idea no answer was tagged with takes its topic's estimate.
      const id = ideaId(i, k), seen = ideas.answered[k] ?? false, q = seen ? ideas.p[k]! : p;
      nodes.push({ id, label, kind: "idea", topic: i, p: q, ready: 1, state: stateOf(q, seen, lv), current: false, answers: seen ? 1 : 0 });
      links.push({ from: topicId(i), to: id, kind: "part" });
    });
  });
  for (const [a, b] of t.needs) links.push({ from: topicId(a), to: topicId(b), kind: "needs" });
  for (const l of lesson.links ?? []) if (l.from.includes(".") || l.to.includes(".") || l.kind === "related") links.push(l);
  return { nodes, links, next: weakPrerequisite(lesson, lesson.current) ?? topicId(lesson.current) };
}

/** A topic the given one needs that looks shaky (P < .6) though it was studied: worth one quick check first. */
export function weakPrerequisite(lesson: LessonLike, i: number): string | undefined {
  const t = topicEstimates(lesson);
  const parents = t.needs.filter(([, b]) => b === i).map(([a]) => a).filter(a => lesson.nodes[a]?.shortTermAt || (t.answers[a] ?? 0) > 0);
  const weak = parents.filter(a => (t.p[a] ?? 1) < .6).sort((a, b) => t.p[a]! - t.p[b]!)[0];
  return weak === undefined ? undefined : topicId(weak);
}
