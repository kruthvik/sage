# Research proposals (2026-12-05)

Proposals from a pass over `docs/RESEARCH_MAP.md` and `outputs/` (learning-science-final, evidence 02–08, synthesis 15). Row IDs (`RM-xx`, `ED-xx`) point to the research map. All of them are **done**, except the two deletions, which the owner chose to keep.

## How I learn

| Before | Now | Research |
|---|---|---|
| 3 rounds, 3 facets: order, confidence, recall | 4 rounds + practical, 9 facets: order, explaining, telling ideas apart, changed cases, confidence, using feedback, study choices, memory, practical needs | RM-06, 08, 09, 10, 17, 18, 19, 20; RM-02/03/05; R07 |
| "Memory" judged from recall a few minutes later | The trial leaves a check in `how-i-learn-check.md`; the tutor gives it 20 h or more later and updates brain.md | RM-15, ED-19 (retention needs ≥1 day) |
| Trial lines were final | Lines are marked "(from one short test)"; the guide builder lets 2+ contradicting lesson notes overrule them | S15: avoid early over-personalization |
| Observer had 7 note categories | 4 more (`calibration`, `memory`, `transfer`, `strategy`), so lesson evidence confirms or overturns each trial facet | S15: keep uncertainty |

## Additions (done)

1. **Trial vs lessons.** `guide.md` (Settings → Memory → Teaching guide) has a section "How I learn: test vs lessons". Each trial line gets a verdict (confirmed, contradicted, mixed, no lesson evidence yet) and the notes behind it. The guide rebuilds when a new trial result is saved. (`apps/sage/learner.ts`)
2. **Try from memory before re-reading.** When reviews are due and the learner asks to re-read first, the tutor offers a try from memory, with one line on why. The learner still decides. (`tutorPrompt` in `apps/sage/sage.ts`; Karpicke 2009, RM-01)
3. **Profile check (opt-in).** Settings → Teaching → "Check whether my How I learn profile helps". New lessons alternate: with the profile, then without it. Settings shows reviews a day or more later per side, and no verdict below 10 reviews per side. (`profileArm`, `profileComparison`, `withoutProfile` in `apps/sage/learner.ts`; RM-21)

## Deletions (kept, by owner choice)

1. "40 Hz beats" focus sound: no corpus support. Kept.
2. Self-reported "What works for me" line in `brain-template.md`. Kept.

## Improvements (done)

1. **Open tensions closed.** ED-05 and ED-12 are owner-approved as proposed (2026-12-05). ED-30 is approved with the recalibration below.
2. **ED-30 recalibrated.** `RETRY_FACTOR` 1.2 → 1.9: passed nodes took 1.93× the estimate over 17 eval nodes. The desktop tutor uses 25 min per topic until the learner's own pace is measured (the one timed node in the owner's lessons: 23 min, 15 answers). Too little real data exists to split by subject: do that when more lessons are timed.
3. **Report for every mode.** `/report` (and the Report button in the lesson panel) shows practice and final tests as "short term", and reviews a day or more after mastery as "what lasted". The Cram exit report uses the same table. (`lessonReport` in `apps/sage/cram.ts`; RM-13, RM-15)
4. **Pace belongs to the learner.** In any mode, Lesson settings has "Time for this sitting" and "Pace" (slower, steady, faster). The status bar and lesson panel show time used, time left, and the estimate for the rest. When the estimate runs over, the tutor says so once, at a topic boundary, and lists the learner's options. It never changes the pace, cuts teaching or skips by itself. Mastery rules are the same at every pace.

## Not supported by the corpus (do not build)

- Learning-style matching (visual/auditory/kinesthetic).
- One universal spacing interval, mastery threshold, or feedback delay (S15 §4).
- Sleep, stress, or circadian advice: unassessed (U2).
