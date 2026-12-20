# Study surface preview

These PNGs are visual proposals, not implemented component changes. They use synthetic study data and temporary CSS in the browser preview. Existing controls, wording, grading, questions, and activities remain unchanged.

- `study-preview-lesson-light.png`: adds a subtle guide beside teaching text, strengthens the active plan outline, and spaces plan actions.
- `study-preview-held-light.png`: shows a held question with the same lesson and plan treatment. The held question itself remains unchanged.
- `study-preview-question-dark.png`: uses a flatter question-card surface while retaining its accent edge and controls.
- `study-preview-activity-dark.png` and `study-preview-activity-compact.png`: apply the same card treatment to an activity at normal and emulated minimum size. The compact card scrolls; this image does not prove every control is reachable.
- `baseline-normal.png` shows the unchanged empty workspace. The user approved the proposed direction and unchanged error states. After implementation, `study-error-unchanged.png` captured a synthetic provider error and its retry action; this was not a live provider failure.

The user approved the visual direction. Svelte check passed with zero errors and warnings. Lesson, study-widget, asked-card, dock, and store tests passed (34 tests); the dock and store tests cover held questions and submission. Impeccable returned `[]` for the changed components. LSP probes timed out, and 14 unused-symbol findings in `QuestionCard.svelte` were marked false positive because Svelte markup uses those symbols. The preview does not establish live grading or native workflow parity.

A new Tauri build produced `apps/desktop/src-tauri/target/release/bundle/nsis/Sage_0.4.0_x64-setup.exe`. The silent installer returned 0 for `%LOCALAPPDATA%\\Sage`. The build reported an ineffective dynamic-import warning for `src/lib/os.ts`.
