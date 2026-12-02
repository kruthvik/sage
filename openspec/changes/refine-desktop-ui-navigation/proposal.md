# Proposal

## Why

Sage has added Settings search, model roles, and resource generation controls. Search sits in the Settings sidebar, and the growing set of controls makes it harder to find the next action in a compact window.

## What Changes

- Move Settings search directly below the Settings title. Keep section browsing, and make search results, empty states, and keyboard navigation clear.
- Refine the whole desktop app in the existing visual style. Prioritize first run, sessions, Settings, lesson reading, questions, and resource generation.
- Review embedded pages, the extension hub, the whiteboard, read-aloud, dialogs, and native window controls. Fix usability defects that the review reproduces.
- Preserve the current study workflow, commands, shortcuts, drafts, tabs, and preferences. Do not change data storage, tutor behavior, telemetry, packaging, or release infrastructure.

## Capabilities

### New Capabilities

- `desktop-settings-navigation`: Find and open Settings sections by browsing or searching, including at compact window sizes.

### Modified Capabilities

- `desktop-learning-workspace`: Keep task context and secondary controls reachable across the desktop app. Make resource generation choices and outcomes clear.

## Impact

- Primary surfaces: `Settings.svelte`, `App.svelte`, and `LessonPanel.svelte` in `apps/desktop/src`.
- Review also covers the sidebar, composer, question dock, page tabs, extension hub, whiteboard, read-aloud, dialogs, and native title bar.
- Reuse existing Svelte components and theme tokens. No new runtime dependency, data migration, or API change is planned.
