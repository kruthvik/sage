# Cram eval

## Adaptive reruns after the limit reset (2026-11-10)

The same setup as the 2026-11-09 run below. Each unit was run on its own, with a usage-limit check before each. These rows replace the aid, esp and resp adaptive rows below: aid and esp were cut by the limit, and resp hit the top-up overflow that has since been fixed.

| unit | domain | arm | budget min | plan estimate min | nodes passed in budget | minutes to pass each node | end-of-session mixed check | cost per session-hour | model calls | progress | wall | end state |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| aid | first aid (non-academic) | adaptive | 120 | 107 | 1/3 | 82, 149, — | not reached | $0.26 | 289 | 120 graded (104 independent), mean 81, 193 min used, reached 3 nodes | 2409 s | feedback |
| esp | language | adaptive | 90 | 90 | 0/3 | —, —, — | not reached | $0.18 | 186 | 85 graded (70 independent), mean 51, 144 min used, reached 1 nodes | 3467 s | feedback; 1 errors: tutor_failed |
| resp | biology | adaptive | 90 | 82 | 3/3 | 21, 43, 63 | not reached | $0.30 | 115 | 43 graded (29 independent), mean 89, 63 min used, reached 3 nodes | 1900 s | ended; 3 errors: role_failed, tutor_fallback |

- resp: no overflow, and all 3 nodes passed within budget. The 2 `role_failed` errors were OpenAI "servers are currently overloaded", each retried. The third error was a tutor fallback.
- aid: no errors. The plan estimate (107 min) fit the budget, but the first two nodes took 82 and 149 minutes, much longer than the plan allowed. This is the same written-answer load gap as in `GATE_LOAD.md`, and it's evidence for ED-30.
- esp: no limit errors this time, so this is a real result. Mean 51 across 70 independent answers means the simulated learner was mostly failing. It never passed node 1 in 144 minutes. 1 `tutor_failed` error (in the adapt phase).

### Why units stall: ledger analysis (2026-11-11, no model calls)

- **Bug: unreadable rubrics (fixed in 370b59a).** The generator sometimes returned rubric criteria as objects, and the parser stored each one as `"[object Object]"`. The grader couldn't read those criteria, so it scored each 0 with a blocking flaw.
  - Grades scored against an unreadable rubric: ww1 (2026-11-09) 71 of 135 model grades, the aid rerun above 26 of 113, one resp run 12 of 63.
  - The aid row above and every ww1 row before this section are understated because of it.
- **esp: the simulated learner, not Sage.** Both node-1 subskills passed their gates, and the feedback showed the correct form each time. The learner kept writing "sabió", "querió" and "hacó", and the node check (46 items, 18 at 100) rightly didn't pass it.
- **ww1 rerun after the fix (adaptive):**

| unit | domain | arm | budget min | plan estimate min | nodes passed in budget | minutes to pass each node | end-of-session mixed check | cost per session-hour | model calls | progress | wall | end state |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ww1 | history | adaptive | 120 | 100 | 0/3 | —, —, — | not reached | $0.26 | 286 | 120 graded (111 independent), mean 78, 193 min used, reached 1 nodes | 2595 s | feedback |

  - No unreadable rubrics this time, and the mean rose from 66 to 78.
  - The node-1 subskill gates passed. Then the node check ran 14 times (65 items) and never passed.
  - The rule (`loop.ts` advanceCheck/buildCheck): every item for this node must score ≥ 80. A retry is a whole new check on the hardest unseen items, and items passed in earlier checks don't carry over.
  - At this learner's ~70% pass rate per item, one 5-item check passes about 17% of the time (0.7⁵).
  - Whether to keep that rule is a pedagogy decision for the owner (see PROGRESS).

### After ED-34: retest failed subskills only (2026-11-11, one run each, adaptive)

| unit | domain | arm | budget min | plan estimate min | nodes passed in budget | minutes to pass each node | end-of-session mixed check | cost per session-hour | model calls | progress | wall | end state |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| esp | language | adaptive | 90 | 89 | 1/3 | 54, 130, — | not reached | $0.27 | 241 | 83 graded (63 independent), mean 70, 144 min used, reached 3 nodes | 1726 s | feedback |
| ww1 | history | adaptive | 120 | 95 | 1/3 | 68, —, — | not reached | $0.35 | 360 | 116 graded (97 independent), mean 88, 193 min used, reached 2 nodes | 2743 s | feedback |

**Node-check pass rates:**

| unit | checks run (full + retry) | checks passed | check items passed | nodes passed by a check |
|---|---|---|---|---|
| ww1 before ED-34 | 14 full | 0 | ~70% of 65 | 0 |
| ww1 after | 4 (1 + 3) | 1 | 4/7 (57%) | 1 (n1, at the third retry) |
| esp before ED-34 | ~10 full | 0 | 18/46 at 100 | 0 |
| esp after | 6 (2 + 4) | 2 | 6/12 (50%) | 2 (n1 and n2; n2 at 130 min, past budget) |

- Retries now cost 1–2 items instead of a full 4–6-item check, and both units passed nodes that never passed before.
- The per-item pass rate went down. That's expected: retries test exactly the weak subskill.
- **New stall, fixed after the run:** ww1 n2.s1 had 27 independent passes but its gate wanted one at level 4. The bank's only level-4 practice item had been failed, and the tutor's own items were all level 2–3, so the gate could never pass (25 `check_level_unobserved` moves). esp n3 stopped the same way at level 5. The engine now asks the generator for practice items at the missing level, once per gap. Not yet rerun.

## All 5 units on the default models with the scope-first planner (2026-11-09)

Roles: planner gpt-6.1-terra, tutor gpt-6.1-terra, grader gpt-6.1-terra, generator gemini-3.8-flash, feynman gemini-3.8-flash, summarizer gemini-3.8-flash, researcher gemini-3.8-flash, checker gemini-3.8-flash, transcriber gemini-3.8-flash. Simulated learner: gemini-3.8-flash with a fixed knowledge profile per unit. Baseline = same real roles, deterministic non-adaptive tutor (first candidate, first unused item, one-line chunks).
Clock is virtual (learner think and read time only); model latency is in the wall column. Learners never use hints, so assisted paths are not exercised here.

| unit | domain | arm | budget min | plan estimate min | nodes passed in budget | minutes to pass each node | end-of-session mixed check | cost per session-hour | model calls | progress | wall | end state |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| aid | first aid (non-academic) | adaptive | 120 | 111 | 0/3 | —, —, — | not reached | $0.63 | 18 | 3 graded (2 independent), mean 82, 7 min used, reached 1 nodes | 119 s | grading; 4 errors: tutor_fallback, role_failed |
| aid | first aid (non-academic) | baseline | 120 | 108 | 0/3 | —, —, — | not reached | $0.02 | 180 | 127 graded (34 independent), mean 56, 193 min used, reached 1 nodes | 456 s | feedback |
| calc | math | adaptive | 90 | 86 | 2/3 | 31, 63, 95 | not reached | $0.28 | 150 | 63 graded (56 independent), mean 79, 96 min used, reached 3 nodes | 1248 s | ended; 1 errors: tutor_failed |
| calc | math | baseline | 90 | 78 | 0/2 | —, — | not reached | $0.01 | 140 | 95 graded (24 independent), mean 48, 145 min used, reached 1 nodes | 366 s | feedback |
| esp | language | adaptive | 90 | 86 | 0/3 | —, —, — | not reached | $0.22 | 157 | 73 graded (66 independent), mean 52, 126 min used, reached 1 nodes | 1370 s | grading; 4 errors: tutor_fallback, role_failed |
| esp | language | baseline | 90 | 90 | 0/3 | —, —, — | not reached | $0.13 | 126 | 7 graded (2 independent), mean 43, 145 min used, reached 1 nodes | 969 s | feedback |
| resp | biology | adaptive | 90 | 78 | 0/3 | —, —, — | not reached | $0.23 | 181 | 93 graded (87 independent), mean 70, 133 min used, reached 1 nodes | 1620 s | node_check; 3 errors: role_failed |
| resp | biology | baseline | 90 | 82 | 0/3 | —, —, — | not reached | $0.02 | 142 | 96 graded (26 independent), mean 55, 145 min used, reached 1 nodes | 353 s | feedback |
| ww1 | history | adaptive | 120 | 96 | 0/3 | —, —, — | not reached | $0.26 | 254 | 60 graded (53 independent), mean 66, 193 min used, reached 1 nodes | 2132 s | check |
| ww1 | history | baseline | 120 | 96 | 0/3 | —, —, — | not reached | $0.03 | 187 | 121 graded (31 independent), mean 44, 193 min used, reached 1 nodes | 613 s | feedback |

**Read these rows with the failures in mind:**
- **aid and esp (adaptive): stopped by the owner's ChatGPT usage limit** ("Subscription Sharing usage limit") partway through. Grades failed from then on, so these rows are not learning results. aid stopped after 3 grades (7 min used).
- **resp (adaptive): a real bug, now fixed.** The node-check top-up sent every stem ever generated for the node as `avoidStems`. After about 90 items that overflowed the 32k role input cap, and the session stalled in `node_check`. The list is now capped to the newest stems (about 8k chars), with a regression test in `packages/agent/test/host.test.ts`.
- **calc (adaptive):** one `tutor_failed` was retried. 2/3 nodes in budget again (31 and 63 min; the third at 95).
- **ww1 (adaptive):** ended in `check` with 0/3 nodes, so long-form history is still the slowest domain.
- Every adaptive plan fit its budget at approval (estimates 78–111 min against 90–120). This run started before the ED-31 family rule, which can't change these results (see PROGRESS).
- Rerun aid, esp and resp after the limit resets: `bun packages/eval/src/cram-eval.ts aid,esp,resp --adaptive-only`.

## calc on the default models with the planner budget hint (2026-11-09, before the scope step)

Roles: planner gpt-6.1-terra, tutor gpt-6.1-terra, grader gpt-6.1-terra, generator gemini-3.8-flash, feynman gemini-3.8-flash, summarizer gemini-3.8-flash, researcher gemini-3.8-flash, checker gemini-3.8-flash, transcriber gemini-3.8-flash. Simulated learner: gemini-3.8-flash with a fixed knowledge profile per unit. Baseline = same real roles, deterministic non-adaptive tutor (first candidate, first unused item, one-line chunks).
Clock is virtual (learner think and read time only); model latency is in the wall column. Learners never use hints, so assisted paths are not exercised here.

| unit | domain | arm | budget min | plan estimate min | nodes passed in budget | minutes to pass each node | end-of-session mixed check | cost per session-hour | model calls | progress | wall | end state |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| calc | math | adaptive | 90 | 90 | 2/3 | 26, 44, 121 | not reached | $0.24 | 173 | 78 graded (57 independent), mean 78, 122 min used, reached 3 nodes | 1503 s | ended |
| calc | math | baseline | 90 | 89 | 0/3 | —, —, — | not reached | $0.02 | 138 | 95 graded (26 independent), mean 49, 145 min used, reached 1 nodes | 441 s | feedback |


The plan now fits the budget (estimate 90 of 90 min; terra planned ~2x the budget before the hint). The third adaptive node passed at 121 min, after the budget. The baseline kept running past the budget (145 min used) and passed nothing.

## Earlier runs

### Cram eval (M3, all roles on gemini-3.8-flash): 2026-11-07

Roles: planner, tutor, grader, generator, feynman, summarizer, researcher and checker all on antigravity/gemini-3.8-flash (owner: Sol quota out; flash must work). Simulated learner: gemini-3.8-flash with a fixed knowledge profile per unit. Baseline = same real roles, deterministic non-adaptive tutor (first candidate, first unused item, one-line chunks).
Clock is virtual (learner think and read time only); model latency is in the wall column. Learners never use hints, so assisted paths are not exercised. Budgets 90–120 min (owner). Plan estimate = gate-based estimate (ED-30) at plan approval.

Sources: adaptive rows from the main run; the calc adaptive row is the rerun after the grader-retry fix (the main-run calc stalled at 26 min on rejected grades: 1/4, 19 min). Baseline rows are reruns after the baseline-tutor stall fix (main-run baselines stopped after 0–10 grades).

| unit | domain | arm | budget min | plan estimate min | nodes passed in budget | minutes to pass each node | end-of-session mixed check | cost per session-hour | model calls | progress | wall | end state |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| aid | first aid (non-academic) | adaptive | 120 | 174 (over) | 1/5 | 59, —, —, —, — | not reached | $0.10 | 155 | 63 graded (54 independent), mean 92, 103 min used, reached 2 nodes | 2472 s | repair; 3 errors: learner_action_rejected |
| aid | first aid (non-academic) | baseline | 120 | 138 (over) | 0/5 | —, —, —, —, — | not reached | $0.01 | 185 | 126 graded (35 independent), mean 52, 193 min used, reached 1 nodes | 449 s | check |
| calc | math | adaptive | 90 | 108 (over) | 2/4 | 21, 36, —, — | not reached | $0.17 | 94 | 37 graded (29 independent), mean 86, 53 min used, reached 3 nodes | 1728 s | grading; 4 errors: tutor_failed, role_failed |
| calc | math | baseline | 90 | 116 (over) | 0/4 | —, —, —, — | not reached | $0.01 | 136 | 95 graded (26 independent), mean 53, 144 min used, reached 1 nodes | 330 s | check |
| esp | language | adaptive | 90 | 112 (over) | 1/4 | 66, 114, —, — | not reached | $0.07 | 188 | 110 graded (92 independent), mean 79, 144 min used, reached 3 nodes | 2503 s | node_check; 1 errors: role_failed |
| esp | language | baseline | 90 | 108 (over) | 0/4 | —, —, —, — | not reached | $0.01 | 139 | 95 graded (25 independent), mean 57, 144 min used, reached 1 nodes | 417 s | feedback |
| resp | biology | adaptive | 90 | 130 (over) | 2/5 | 63, 82, 116, —, — | not reached | $0.12 | 222 | 94 graded (73 independent), mean 88, 144 min used, reached 4 nodes | 3416 s | feedback; 4 errors: tutor_failed, role_failed |
| resp | biology | baseline | 90 | 118 (over) | 0/4 | —, —, —, — | not reached | $0.01 | 145 | 94 graded (26 independent), mean 49, 145 min used, reached 1 nodes | 346 s | feedback |
| ww1 | history | adaptive | 120 | 104 | 0/4 | —, —, —, — | not reached | $0.04 | 220 | 32 graded (30 independent), mean 63, 192 min used, reached 1 nodes | 2194 s | check |
| ww1 | history | baseline | 120 | 130 (over) | 0/5 | —, —, —, —, — | not reached | $0.01 | 183 | 121 graded (32 independent), mean 39, 192 min used, reached 1 nodes | 529 s | feedback |

## Reading it

- Adaptive beats baseline on every unit that passed anything: 7 nodes passed in budget across the 5 units (aid 1, calc 2, esp 1, resp 2, ww1 0) vs 0 for the baseline. Baseline answers more items but few count as independent evidence, and its mean stays 39–57.
- No unit reached the end-of-session mixed check. Gate-based plan estimates were over budget in 4 of 5 units (ww1 fit), so in a real session the learner would see extend / merge / Speed-up at approval; the eval doesn't pick one.
- ww1 (history, long-form answers) passed nothing in 192 min: flash grades its written answers low (mean 63) and the gate needs changed-application evidence it rarely awards.
- Remaining flash failures: grader replies with no parseable JSON (3× in the calc rerun; LaTeX escapes are now repaired, other causes not yet seen), occasional tutor_failed, and network errors (ENOTFOUND daily-cloudcode-pa.googleapis.com) in aid. Failed grades park the session in "grading" until retried.
- Cost: $0.04–0.17 per session-hour adaptive, about $0.01 baseline.

## Rerun after flash grading changes (2026-11-08, all flash, adaptive only)

Grader answers through the forced `submit_grade` tool; per-criterion decision order in the prompt. Hypothesis fix below was not in this run.

| unit | domain | arm | budget min | plan estimate min | nodes passed in budget | minutes to pass each node | end-of-session mixed check | cost per session-hour | model calls | progress | wall | end state |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| calc | math | adaptive | 90 | 116 (over) | 3/4 | 15, 35, 50, — | not reached | $0.18 | 289 | 92 graded (60 independent), mean 92, 144 min used, reached 4 nodes | 4811 s | feedback; 1 errors: tutor_failed |
| ww1 | history | adaptive | 120 | 122 (over) | 0/5 | —, —, —, —, — | not reached | $0.24 | 421 | 209 graded (184 independent), mean 83, 192 min used, reached 1 nodes | 9518 s | feedback; 2 errors: tutor_failed |

- calc: 3/4 in budget (was 1/4, then 2/4); 0 grader errors in 92 grades (earlier runs stalled on unparseable grades).
- ww1: 0/5 again, but not a grading problem: the flash tutor proposed 4 hypotheses on node 1's first subskill (two high-confidence, which block the gate) and never resolved them, then chose `probe_hypothesis` 123 times. Only the first (medium) hypothesis was ever offered as a probe target. Fixed in the engine afterwards: graded probes now resolve a hypothesis in code (2 independent passes) or mark it uncertain after 3 probes, and high-confidence hypotheses are probed first.

ww1 rerun with the hypothesis fix (d90cd18):

| unit | domain | arm | budget min | plan estimate min | nodes passed in budget | minutes to pass each node | end-of-session mixed check | cost per session-hour | model calls | progress | wall | end state |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ww1 | history | adaptive | 120 | 104 | 1/4 | 60, 127, —, — | not reached | $0.09 | 284 | 82 graded (54 independent), mean 76, 192 min used, reached 3 nodes | 3743 s | check |

- 1/4 in budget (was 0/5); the second node passed at 127 min, just over. The planner made 4 nodes this time (5 before), so plans differ run to run.
- The tutor proposed no hypotheses in this run, so the probe fix wasn't exercised live; it is covered by engine tests only.

## Terra defaults (2026-11-08: planner, tutor, grader on openai/gpt-6.1-terra; generator, checker, summarizer, researcher and simulated learner on flash; adaptive only)

| unit | domain | arm | budget min | plan estimate min | nodes passed in budget | minutes to pass each node | end-of-session mixed check | cost per session-hour | model calls | progress | wall | end state |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| calc | math | adaptive | 90 | 192 (over) | 3/6 | 18, 40, 73, 98, —, — | not reached | $0.26 | 242 | 96 graded (79 independent), mean 85, 145 min used, reached 5 nodes | 1765 s | feedback |
| calc | math | adaptive | 90 | 173 (over) | 3/5 | 32, 51, 88, 126, — | not reached | $0.27 | 249 | 96 graded (78 independent), mean 83, 143 min used, reached 5 nodes | 1925 s | check; 4 errors: tutor_fallback, tutor_failed |
| calc | math | adaptive | 90 | 89 | 3/3 | 22, 41, 88 | not reached | $0.24 | 141 | 56 graded (40 independent), mean 69, 88 min used, reached 3 nodes | 1064 s | ended |

- Run 3 (third row) adds the planner budget hint and the per-phase tutor cache key. The plan fit the budget (3 nodes, 89-min estimate), every node passed inside 90 min, and it took 141 calls instead of about 245. Cost per session-hour fell only from $0.27 to $0.24, so caching still isn't visibly paying off.
- Runs 1–2 used the old planner (no budget hint), so plans were 5–6 nodes against a 90-min budget; see eval/PLANNER_FIT.md for the fix.
- Cost by role, run 1: tutor $0.46 of $0.62 (74%), grader $0.12. Run 2 (with the prompt-cache keys): tutor $0.49, grader $0.12, i.e. no caching discount showed up in the eval although a direct probe (no reasoning setting) cached 1,152 of 1,253 grader tokens. Not yet explained; the reasoning-low path could not be probed because the owner's usage limit was reached.
- Run 2's 3 tutor_failed errors near the end are probably that usage limit ("Subscription Sharing usage limit").
