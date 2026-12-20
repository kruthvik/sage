// What the practice widgets (study-widgets.ts: ledger, tree, recall, steps) do with the learner's work: check it against
// the key, and write it as the readable text the grader marks. The desktop components (Study*.svelte) only draw it.
import { mix } from "./practice.ts";
import type { StudyWidget } from "./study-widgets.ts";

type Kind<K extends string> = Extract<StudyWidget, { kind: K }>;
export type Ledger = Kind<"ledger">;
export type Tree = Kind<"tree">;
export type Recall = Kind<"recall">;
export type Steps = Kind<"steps">;

/** Case, spacing and end punctuation never matter; "$1,200.00" and "1200" are the same amount. */
export function norm(s: string) {
  const t = s.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ").replace(/[.,;:!]+$/, "");
  const n = t.replace(/^[$€£]\s*/, "").replace(/,/g, "");
  return /^-?\d*\.?\d+$/.test(n) ? String(Number(n)) : t;
}
/** Does the learner's cell match the key? "a|b" in the key accepts either. */
export const same = (typed: string, key: string) => !!typed.trim() && key.split("|").some(k => norm(k) === norm(typed));

// ── ledger ─────────────────────────────────────────────────────────────────────
export type Row = { account: string; debit: string; credit: string };
const amount = (s: string) => Number(s.replace(/[$,\s]/g, "")) || 0;
export const blankRow = (): Row => ({ account: "", debit: "", credit: "" });
export const money = (n: number | undefined) => (n ? String(n) : "");
const used = (r: Row) => !!(r.account.trim() || r.debit.trim() || r.credit.trim());

/** Rows against one entry's key, in any order: which rows are right, how many key lines are missing, and whether it balances. */
export function checkEntry(rows: Row[], key: Ledger["entries"][number]) {
  const left = key.lines.map((l, i) => ({ l, i })), right = rows.map(() => false);
  rows.forEach((r, k) => {
    if (!used(r)) return;
    const hit = left.findIndex(({ l }) => same(r.account, l.account) && amount(r.debit) === (l.debit ?? 0) && amount(r.credit) === (l.credit ?? 0));
    if (hit >= 0) { right[k] = true; left.splice(hit, 1); }
  });
  const debits = rows.reduce((t, r) => t + amount(r.debit), 0), credits = rows.reduce((t, r) => t + amount(r.credit), 0);
  return { right, wrong: rows.filter((r, k) => used(r) && !right[k]).length, missing: left.length, debits, credits, balanced: debits > 0 && Math.abs(debits - credits) < 0.005 };
}
/** A T-account's slots as journal rows: the amount's column is its side. */
export const tRows = (t: Record<string, { d: string[]; c: string[] }>): Row[] =>
  Object.entries(t).flatMap(([account, s]) => [...s.d.filter(x => x.trim()).map(debit => ({ account, debit, credit: "" })), ...s.c.filter(x => x.trim()).map(credit => ({ account, debit: "", credit }))]);

/** The entries as a Markdown table each, with the totals: what the grader reads. */
export function ledgerAnswer(w: Ledger, entries: Row[][]) {
  return w.entries.map((e, i) => {
    const rows = (entries[i] ?? []).filter(used), c = checkEntry(rows, e);
    return [e.label ? `**${e.label}**` : "", "| Account | Debit | Credit |", "| --- | --- | --- |", ...rows.map(r => `| ${r.account.trim() || "…"} | ${r.debit.trim()} | ${r.credit.trim()} |`),
      rows.length ? `Total debits ${c.debits}, total credits ${c.credits}: ${c.balanced ? "balanced" : "NOT balanced"}` : "(no lines)"].filter(Boolean).join("\n");
  }).join("\n\n");
}

// ── tree ───────────────────────────────────────────────────────────────────────
export const nodeOf = (w: Tree, id: string) => w.nodes.find(n => n.id === id)!;
/** Ids of the nodes the blank tree hides (the root stays). */
export const hiddenNodes = (w: Tree) => new Set(w.hide?.length ? w.hide : w.nodes.slice(1).map(n => n.id));
/** Walking the case: the nodes visited for the labels picked so far, ending at the node to answer next. */
export function walked(w: Tree, picks: string[]) {
  const seen = [w.nodes[0]!];
  for (const label of picks) {
    const to = seen.at(-1)!.options?.find(o => o.label === label)?.to;
    if (!to) break;
    seen.push(nodeOf(w, to));
  }
  return seen;
}
/** The tree as an indented list. text(id) gives each node's words (the learner's pick for a hidden node). */
export function treeOutline(w: Tree, text: (id: string) => string) {
  const line = (id: string, label: string, depth: number): string[] => [`${"  ".repeat(depth)}- ${label ? `[${label}] ` : ""}${text(id)}`, ...(nodeOf(w, id).options ?? []).flatMap(o => line(o.to, o.label, depth + 1))];
  return line(w.nodes[0]!.id, "", 0).join("\n");
}
export function treeAnswer(w: Tree, picks: string[], slots: Record<string, string>) {
  if (w.mode === "blank") return `Decision tree filled from memory (… = left empty):\n${treeOutline(w, id => hiddenNodes(w).has(id) ? slots[id]?.trim() || "…" : nodeOf(w, id).text)}`;
  const path = walked(w, picks), last = path.at(-1)!;
  return [`Case: ${w.case?.text ?? ""}`, ...path.flatMap((n, i) => [`Asked: ${n.text}`, ...(picks[i] && i < path.length - 1 ? [`Chose: ${picks[i]}`] : [])]),
    last.options ? "(did not reach an outcome)" : `Reached the outcome: ${last.text}`].join("\n");
}

// ── recall ─────────────────────────────────────────────────────────────────────
const SHARE = [0.34, 0.67, 1];
/** The cells ("row,col") hidden at a level. A higher level hides everything a lower level hid and more. */
export function hiddenCells(w: Recall, level: number) {
  const cells = w.rows.flatMap((r, i) => r.map((c, j) => (j > 0 && c.trim() ? `${i},${j}` : "")).filter(Boolean));
  return new Set(mix(w.id, cells).slice(0, Math.ceil(cells.length * SHARE[Math.min(Math.max(level, 1), 3) - 1]!)));
}
export function recallAnswer(w: Recall, hidden: Set<string>, cells: Record<string, string>) {
  const cell = (i: number, j: number, c: string) => (hidden.has(`${i},${j}`) ? cells[`${i},${j}`]?.trim() || "…" : c);
  return ["Table with the cells I filled from memory (… = left empty):", `| ${w.columns.join(" | ")} |`, `|${w.columns.map(() => " --- |").join("")}`,
    ...w.rows.map((r, i) => `| ${r.map((c, j) => cell(i, j, c)).join(" | ")} |`)].join("\n");
}

// ── steps ──────────────────────────────────────────────────────────────────────
export const stepsAnswer = (w: Steps, tries: string[]) => [`Problem: ${w.problem}`, ...w.steps.map((s, i) => `Step ${i + 1} (${s.prompt}): ${tries[i]?.trim() || "(no answer)"}`)].join("\n");
