# Sources, resources, and browser preview

These PNGs use synthetic chat and draft data in the browser preview. Temporary CSS adds a subtle source-search border, tinted upload and browser empty states, and modest spacing in resource options. The resource chat also inherits the approved teaching-text guide. No controls or workflows are removed.

- `creation-preview-sources.png`: sources and a synthetic resource chat with an unsent draft.
- `creation-preview-resources.png`: resource creation options and the same chat.
- `creation-preview-browser.png`: the browser's empty state and the same chat.
- `creation-preview-compact.png`: the resource view at an emulated 720 × 520 viewport.

The user approved the direction. The styling was applied to `LessonPanel.svelte` and `BrowserPane.svelte`. `bun run check` passed with zero errors and warnings; the focused browser and lesson-panel tests passed (4 tests). Impeccable returned `[]`. The browser preview retained a synthetic unsent draft while switching Sources → Browser → Resources. This does not verify real provider-backed resource creation or draft persistence across sessions. Task 3.4 remains open for that check.
