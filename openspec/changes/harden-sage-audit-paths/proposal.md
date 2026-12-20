# Proposal

## Why

The audit found access-control, data-integrity, recovery, and release defects. Passing tests do not cover the failing cases.

## What Changes

- Restrict the browser development bridge and its preview files (finding 1).
- Keep source guides in their originating course and preserve attachments with identical names (2, 5).
- Bind a page answer to its own activity, recover interrupted assessment grades, and reject invalid question keys (3, 4, 6).
- Preserve long lines in legacy source imports (7).
- Freeze the staged installer dependencies and preserve intentional Pi updates (8).
- Keep restart responsive when the tutor stops reading and reuse unchanged session titles (9, 10).
- Remove the unused JavaScript updater dependency (11).

## Approaches

1. **Recommended: targeted repairs with regression tests.** Keep the existing preview, tutor, and installer workflows. Each fix can be checked against its audit case.
2. **Reduce supported surfaces.** Drop browser-only tutor preview and retire legacy imports. This removes code but also removes workflows that the request does not authorize removing.
3. **Replace the tutor transport and storage pipeline.** This could centralize recovery but would increase migration and release risk without fixing these cases sooner.

## Capabilities

### New Capabilities

- `desktop-assessment-recovery`: Extend the pending assessment recovery work to include accepted submissions with no committed grade.
- `tutor-source-integrity`: Preserve course ownership, attachment contents, and imported text.
- `desktop-runtime-integrity`: Restrict development access and keep packaging, startup, and restart predictable.
- `tutor-answer-integrity`: Route activity answers and validate question keys.

### Modified Capabilities

- None. The current workspace spec still applies without changes to its navigation or presentation rules.

## Impact

Desktop Vite and Tauri, the tutor runtime, the legacy importer, and Windows release CI. Existing redesign work must stay intact.

## Non-goals

No UI redesign, legacy API removal, telemetry change, general storage migration, or release publication. Do not attempt to reconstruct previously overwritten or truncated source content.
