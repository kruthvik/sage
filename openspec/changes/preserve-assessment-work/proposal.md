# Proposal

## Why

Sage can recover an unfinished assessment but can restore another attempt’s answers or lose a draft before the tutor accepts it. At compact sizes, checking Sessions can also reset the open activity, even when the learner does not change sessions.

## What Changes

- Restore answers and confidence only for the same unfinished multi-question assessment. Keep one current assessment through repeated session switches and reopening the saved session.
- Keep work recoverable until Sage records the submission. Report failed or uncertain submissions without counting an answer twice. Let the learner ask for help without silently ending the assessment.
- Treat explicit assessment cancellation as ending the attempt, not pausing it. Do not grade or restore a canceled draft.
- Let the learner switch between Sessions and Lesson and pages at compact sizes without losing work in the active page. Continue to prioritize the reading pane.

**Approaches considered:** A session-scoped draft key is the fastest patch, but it still mixes repeated attempts and cannot prove submission. Keeping assessments open in memory avoids replay during navigation, but does not recover after an app restart. Use an attempt-scoped recovery contract with tutor confirmation, plus a compact pane switch that preserves the active page. This adds a narrow desktop–tutor contract, not a new state framework.

**Out of scope:** General visual polish, persistence for single-question scratch work or attachments, page recovery after app restart or tab eviction, grading policy changes, and a store or router rewrite.

## Capabilities

### New Capabilities

- `desktop-assessment-recovery`: Recover and submit unfinished multi-question assessments without mixing attempts or losing work silently.

### Modified Capabilities

- `desktop-learning-workspace`: Preserve active page input and assessment context when switching compact side panes within a session.

## Impact

Desktop assessment forms, the Pi tutor’s assessment replay and submission handling, and compact pane visibility. The active `refine-desktop-ui-navigation` change retains its existing native verification scope. This follow-up adds recovery checks, not another general navigation pass.
