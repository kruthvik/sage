# Tasks

## 1. Establish and protect the baseline

- [x] 1.1 Record the branch, staged diff, unstaged diff, and untracked files before editing. Identify overlap with the proposed files. Leave unrelated edits untouched; do not stash, reset, stage, commit, or switch branches without approval.
- [x] 1.2 Run `bun run test` and `bun run check` in `apps/desktop`. Record the results and compare them with the planning baseline: 21 tests passed, zero Svelte errors or warnings.
- [x] 1.3 Use Impeccable to review the rendered desktop learning journey with disposable local data. Capture first-run, Learn, Cram, a resumed lesson, a held question, and a crowded tab strip. Record keep, improve, or unverified for each finding, with the state, window size, and evidence. Include both keyboard and pointer checks. Do not infer a problem from a source rule alone.

## 2. Refine the existing panes

- [x] 2.1 Read the Impeccable craft floor before editing. Refine session and lesson progress cues where needed in `Sidebar.svelte` and `LessonPanel.svelte`. Verify active session and current topic identification at normal and minimum sizes. Confirm that new sessions, Learn, Cram, resume, back and forward, and plan controls still work.
- [x] 2.2 Refine the reading and question hierarchy in `Chat.svelte`, `Message.svelte`, and `Dock.svelte` only as evidence warrants. Check long prose, math, tables, code, and the learner scrolling up during streaming. Verify held Start, scratch work, attachments, and distinction from the composer. Run the existing store and dock tests.
- [x] 2.3 Keep existing tabs and toolbar actions reachable at narrow widths in `BrowserPane.svelte`. Adjust shell sizing in `App.svelte` only if needed. Verify keyboard and pointer reach with long tab titles. Check resize, close, reload, Ask Sage, Own window, and return to Lesson. Run the existing browser and navigation tests. Add a focused presentation regression test only where it can reliably assert a changed accessibility or interaction contract.

## 3. Verify integration and Git scope

- [x] 3.1 Repeat the baseline captures at 720×520 and 1280×840. Check the default light and dark modes, one alternate theme, and narrow saved pane widths. Verify focus, contrast, tab reach, and no workspace-wide horizontal scrolling. Run the Impeccable detector once after edits and record the scan scope and finding decisions.
- [x] 3.2 In the Tauri app, run Learn and Cram through starting or resuming, opening a question, submitting, and receiving the feedback appropriate to that workflow. Check that a pending question and draft survive visiting Settings. Verify keyboard shortcuts, file drop, local activity submission, and embedded page switching. Smoke-check whiteboard, read-aloud, and access to Settings and Pi controls without changing accounts or installing packages. Report any Tauri or provider path that cannot be exercised.
- [x] 3.3 Run `bun run test`, `bun run check`, and `bun run build` in `apps/desktop`. Run `git diff --check` and compare staged, unstaged, and untracked state against the initial record. Confirm no unauthorized changes to tutor, storage, RPC, Tauri, or user work. Report verified improvements, preserved behavior, pre-existing failures, and unverified paths separately.
