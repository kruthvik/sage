# Research map

Every pedagogical constant in `packages/engine/src/pedagogy.config.ts` points to a row ID here (`RM-xx`).

**Sources** (all under `outputs/`): **I** = `learning-science-final.md`; **S** = `synthesis/ideal-all-in-one-learning-system.md`; **E1–E3, P1–P3, D1–D4, U1–U3** = finding IDs in `synthesis/15-evidence-gaps.md`; **R02–R08** = `evidence/0N-*.md`.

**Tier** follows S15: Established (bounded) / Plausible / Disputed / Unknown / — (not a research claim).
**Status**: `SUPPORTED` (the mechanism has bounded behavioural support) · `PARTIAL` (supported only in a narrower scope than v4 uses it) · `ENGINEERING_DEFAULT` (no support for the value; owner approval needed) · `CONTRADICTED`.

None of the evidence validates the combined policy. I, "Policy conclusion": *start with a transparent fixed policy.* The fixed-baseline comparison in eval (§18.6) exists because of that.

## Mechanisms

| ID | Mechanism | v4 parameter | Value | Source | Tier | Status |
|---|---|---|---|---|---|---|
| RM-01 | Closed-book retrieval check after teaching | every chunk is followed by a check | always | I *Retrieval* row; E1; R02 | Established | SUPPORTED (delayed recall; weaker for transfer) |
| RM-02 | Corrective feedback after errors | feedback after every graded attempt | always | I *Feedback* row; R06 | Established | SUPPORTED |
| RM-03 | Targeted rationale for conceptual repair | feedback includes "why" when the goal is conceptual | on | I *Explanation* row; R06; S §3 row 2 | Plausible | PARTIAL (some domains) |
| RM-04 | Diminishing cues after a failed retrieval | cue levels after failure | 3 → 2 → 1 → uncued fresh item | E1 (Fiechter & Benjamin 2017) | Established, narrow | PARTIAL (adult word pairs, no-feedback condition) |
| RM-05 | Uncued fresh retry is what clears a gap | only uncued + new-family success counts as independent | rule | S §3 row 2 ("corrected reasoning on an independent item"); I *Keep the goals separate* | Plausible | SUPPORTED as a measurement rule |
| RM-06 | Worked example first for new complex tasks | example-first when no independent evidence | rule | P1; I *Worked example* row; R04 | Plausible | PARTIAL |
| RM-07 | Fade on component-level independent evidence, not a timer | fade trigger | 1 independent success on that subskill | P1; I *Worked example* row | Plausible | ENGINEERING_DEFAULT (trigger value) |
| RM-08 | Productive failure = attempt then instruction | Prime step | see ED-12 | P2; R04 | Plausible | PARTIAL (procedural, 1-week, 6th-grade algebra) |
| RM-09 | Mix only after basics, only when selection is a target; score selection separately | interleaving gate; `selection` is its own dimension | rule | D2; I *Mixed practice* row; S §3 row 5 | Disputed | PARTIAL |
| RM-10 | Transfer must state what changed | variation contract (baseline + changedDimensions + invariant); surface-only can't claim changed_application | rule | D4; S §1 "Transfer dimensions"; R08 | Disputed | SUPPORTED as a measurement rule |
| RM-11 | Hold back assessment items | `assessment` partition, used only in node checks | rule | S §1 | — (design synthesis) | PARTIAL |
| RM-12 | Keep outcomes separate, never pooled | 7 dimensions; 6 outcomes reported separately | rule | I *Keep the goals separate*; S §5 | Established (measurement) | SUPPORTED |
| RM-13 | Practice accuracy ≠ learning; report short horizon separately | Cram end report labels short-horizon results | rule | E3; I *Rapid preparation* row | Established, narrow | SUPPORTED |
| RM-14 | Spacing helps delayed recall; start with a fixed baseline | scheduler | see Q1 | E2; P3; I *Spacing* row | Established (direction) / Plausible (adaptive) | SUPPORTED (direction); interval is ED |
| RM-15 | Retention needs an actual delay | min delay for retention credit | 1 day | I *Keep the goals separate* ("prespecified interval"); v3 | — | ENGINEERING_DEFAULT |
| RM-16 | Repeated failure ⇒ different explanation/representation, not repetition | never repeat an item; after N fails re-examine hypothesis | N = 2 | S §4 | Plausible | PARTIAL (N is ED) |
| RM-17 | Confidence/fluency mislead; learner may override | no confidence-based gating; learner controls | rule | R07; S §3 row 6 | Plausible | SUPPORTED |
| RM-18 | Explanation ≠ procedural accuracy; MCQ alone ≠ understanding | MCQ evidences explanation only with a "why" | rule | I *Keep the goals separate* | Established (measurement) | SUPPORTED |
| RM-19 | Self-explanation/teach-back is conditional | Feynman is an opt-in move, not every node | rule | D3; I *Explanation, examples* | Disputed | PARTIAL |
| RM-20 | Case comparison + named invariant for abstraction | library: contrasting cases | opt-in | D4; R08; I *Transfer* row | Disputed | PARTIAL → `LIBRARY_CANDIDATES.md` |
| RM-21 | Fixed transparent comparison policy | eval baseline | same content/time/feedback | I *Simple baseline*; S §6 | — | SUPPORTED (as evaluation design) |
| RM-22 | No universal mastery threshold | gate is dimensions + K, not a score | rule | S §4 bold; U1 | Unknown | SUPPORTED (as a constraint) |
| RM-23 | Feedback timing has no winner | feedback immediately after each graded attempt (corrects before errors propagate) | immediate | D1; I *Feedback* row ("correct errors promptly when they could propagate") | Disputed | PARTIAL |
| RM-24 | Rapid prep = test-matched practice | level-5 items match the blueprint format; Cram end mini-set matches exam format | rule | I *Rapid preparation* row; S §3 last row | Unknown | PARTIAL (no recipe established) |

Nothing in the corpus contradicts a spec mechanism outright. The two tensions are in the parameter values (ED-12, ED-05/06 below).

## Engineering defaults (owner-approved 2026-11-07)

None of these numbers has support in the corpus (S §4: *"No exact success threshold, spacing formula, guidance-fading trigger, or combined policy is established"*). The value is the spec's, unless marked **changed**.

| ID | Parameter | Proposed | Note |
|---|---|---|---|
| ED-01 | Pass mark for a dimension observation | 80 / 100 | |
| ED-02 | K independent checks per subskill: Cram / Learn / Accelerate | 2 / 3 / 2 | Learn's 3 matches v3's gate |
| ED-03 | K under Speed up | 1 | |
| ED-04 | Min distinct exposure families per subskill | 2 | |
| ED-05 | **Tension:** with K=1 (Speed up), "K checks across ≥2 families" can't be satisfied | **changed:** families ≥ min(K, 2) | With K=1 the gate is still several observations, because required dimensions are claimed on different items. Owner approved 2026-12-05. |
| ED-06 | Required dimensions per mode | SPEC §10 table | |
| ED-07 | Chunk word cap: Cram / Learn | 150 / 120 | |
| ED-08 | Lexical-overlap cap, check vs chunk | ≤ 0.35 of the check's content-word 4-grams appear in the chunk | **new value**; spec gives no number |
| ED-09 | Diagnostic cap: Cram / Accelerate | ≤6 items or ≤8 min / ≤12 min | |
| ED-10 | Node check size: Cram / Learn / Accelerate / Speed up | 4–6 / 6–8 / 4 / 3 | |
| ED-11 | Node check split this node / earlier | 60 / 40 | |
| ED-12 | **Tension:** Prime "on" for Cram & Learn, but P2's benefit was procedural only, and Cram is time-boxed | **changed:** Prime only for procedural subskills (execution-type) in Cram/Learn; off otherwise | Research-aligned narrowing. Owner approved 2026-12-05. |
| ED-13 | Repair micro-loop cap | 5 min | |
| ED-14 | Pace-notice threshold | projected > budget × 1.10 | |
| ED-15 | Idle gap excluded from time on task | > 3 min | |
| ED-16 | Pace notice frequency | ≤1 per node unless projection worsens | |
| ED-17 | Struggle signal (may *offer* a hint) | 2 failed attempts on the subskill, or latency > 3× the node median (min 90 s) | **new value** for latency |
| ED-18 | Item bank size at node start | 12 (range 10–15) | |
| ED-19 | Retention min delay | 1 day | v3 |
| ED-20 | Review interval (if v3 baseline wins Q1) | 2 days, ×2 on delayed success, reset on failure, capped by horizon | v3 |
| ED-21 | Open + high-confidence hypothesis blocks the gate | yes | |
| ED-22 | Node digest | ≤120 tokens | |
| ED-23 | Tutor packet cap | 12,000 chars | v3 was 16,000 |
| ED-24 | Grader feedback cap | 60 words | |
| ED-25 | Precision / polish deductions | precision −7 (5–10), polish −1 (0–2, total ≤4); only on met criteria | owner reply 2 |
| ED-28 | Researcher limits | ≤6 searches, ≤6 fetches, ≤4,096 output tokens per run | owner reply 2 |
| ED-29 | Grader calibration | every repeat on all 30: MAE ≤8; mean signed ≤ +3 on all 30, on A1–A10 and on targets ≤70; no item > +20; no target ≤85 scores ≥95 | §18.4 + owner reply 2 + owner 2026-11-08 (strict gate) |
| ED-26 | Repeated-failure escalation N | 2 | RM-16 |
| ED-27 | Max cue levels in a diminishing-cue sequence | 3 | RM-04 |
| ED-31 | Hypothesis resolution (`HYPOTHESIS_RESOLVE_AFTER`, `MAX_PROBES`) | resolved after independent passes on its probes from **2 different families**; "uncertain" after 3 graded probes: it stops blocking the gate but stays in coverage debt and shows as unresolved in session.md (Now) and the node cheat sheet | owner 2026-11-09 (conditions tested in `packages/engine/test/keydispute.test.ts`); engine fix d90cd18 |
| ED-32 | What each activity type can evidence (`ACTIVITY_EVIDENCE`) | the SPEC §7.2 table; ordering/matching acquisition only; contrasting cases selection/explanation | SPEC §7.2 + owner 2026-11-08 (library activities); owner approved 2026-11-09 |
| ED-33 | Values for modes the approved rows don't name | Drill K = 1 (ED-02); chunk cap Drill / Accelerate 150 words (ED-07); Learn diagnostic ≤6 items / ≤8 min and Accelerate ≤12 items (ED-09); Drill node check 4 (ED-10) | found by the 2026-11-09 audit; owner approved 2026-11-09 |
| ED-34 | Node-check retry and check level (rule, no new value) | A failed node check retests only the failed subskills; passed ones stay passed for that node. (a) A failed subskill needs a fresh independent practice pass before it's checked again. (b) Retry items come from families the subskill was never shown; cosmetic twins are aliased at intake. (c) Checks draw at the subskill's check level, the top practice difficulty (5 = exam blueprint demand, SPEC §9 / RM-24), and the gate needs one independent pass at that level. | owner 2026-11-11, after the ww1 eval (14 failed whole-node rechecks); tests in `packages/eval/test/nodecheck.test.ts` |

| ED-30 | Plan-fit minutes (`pedagogy.config.ts`: `ITEM_MIN`, `CHUNK_MIN`, `CHECK_ITEM_MIN`, `RETRY_FACTOR`; desktop tutor `apps/sage/cram.ts` `NODE_MIN_PRIOR`) | per independent item: recall/acquisition/selection/retention 1, explanation/execution 2, changed application 2.5; chunk 1.5; node-check item 1.5; retries **changed:** ×1.9 (was ×1.2); desktop tutor: 25 min per topic until the learner's own pace is measured | Owner approved 2026-12-05. Only drives time estimates, never the gate. ×1.9 = actual/estimate over 17 eval nodes (`eval/GATE_LOAD.md`); the one timed node in the owner's lessons took 23 min / 15 answers. Math ran 0.8–1.6×, written answers 2.5–4×: split by domain when more real lessons are timed. Pace is the learner's choice: estimates are shown, never acted on. |

## Not in the corpus

Sleep, stress, fatigue, circadian timing (U2), and age/culture transportability (U3) are unassessed. v4 doesn't model them. Session-length advice for a 3–4 h Cram has no source; the pace notice is engineering, not pedagogy.
