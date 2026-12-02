# Tasks

## 1. Source reader

- [x] 1.0 Scope Tauri capabilities and app commands to the main WebView. In Windows, verify the main view retains its controls and a reader child has no app permissions, including at a local origin.
- [x] 1.1 Connect native web navigation and tab-scoped state. Verify links, redirects, title changes, history, and reload with a local Windows WebView2 fixture.
- [x] 1.2 Redesign tabs, navigation, and reader expansion. At 720 × 520, verify keyboard and pointer access, visible focus, and return without resetting a lesson draft or reading position.
- [x] 1.3 Create source WebViews in the host to intercept popups before navigation. Add web failure, retry, and default-browser handoff. Verify a failed load and a popup or login handoff without granting a remote page app permissions.
- [x] 1.4 Add the local PDF reader and an external-open fallback. On Windows, verify an attachment, a generated PDF, searchable text, a scanned PDF, zoom, page movement, and a failed preview.

## 2. Inline widgets and Activity Studio

- [x] 2.1 Define the bounded widget catalog, validation, and message persistence. Test valid and invalid descriptors, reload, cross-session isolation, and a readable fallback. Document descriptor examples for tutor authors.
- [x] 2.2 Implement the adjustable 2D plot. Test reference values, keyboard changes, text output, and zero tutor calls during interaction.
- [x] 2.3 Implement the rotatable 3D cross-section demo. Test known cross-sections, keyboard controls, text fallback, lazy loading, and no rendering loop when hidden.
- [x] 2.4 Share state between inline and expanded views. Test Escape, focus return, unchanged chat position, and retained widget controls and camera.
- [x] 2.5 Add Studio creation and revision in the current lesson. Test a successful revision and a failed revision that leaves the prior widget usable. Verify no new tab or session opens.
- [x] 2.6 Port one supported practice template to the catalog. Verify the learner can manipulate it freely and only explicit submission sends one response through existing grading. Compare a representative model-authored payload with the legacy HTML path.

## 3. Assessment experience

- [x] 3.1 Redesign held and open single questions. At 720 × 520 verify keyboard focus, a distinct answer action, scratch work, and attachments.
- [x] 3.2 Add a focused question view, navigator, and review. Test out-of-order answers, partial blanks, confidence, edits from review, and the absence of grading before final submission.
- [x] 3.3 Verify assessment recovery through the new presentation. Test asking for help, two session switches across identical questions, restored confidence, and confirmation without duplicate grading.

## 4. Integrated verification

- [x] 4.1 Run a Windows fixture that reads a PDF, expands a demo, creates and revises a Studio activity, and submits a question set. Verify focus, readable compact layout, no lost input, and unchanged Settings navigation.
- [x] 4.2 Run root `bun run typecheck` and `bun test`; run desktop `bun run check`, `bun run test`, `bun run build`, and the Impeccable detector. Run locked Cargo check for native changes and report unrelated baseline failures separately.

If implementation reveals a better approach that changes the plan, reconcile the OpenSpec artifacts with `/opsx-update` before proceeding.
