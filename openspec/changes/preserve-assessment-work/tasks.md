# Tasks

## 1. Assessment identity and draft recovery

- [x] 1.1 Carry the original assessment identity through the initial form and replay. Test that replays keep the same identity and that the payload excludes answer keys.
- [x] 1.2 Scope desktop drafts to the session, attempt, and compatible form revision. Test identical questions across sessions and attempts, restored confidence, and unavailable storage.
- [x] 1.3 Use cancellable RPC input for desktop forms. Make replay session-owned and cancel its request on departure. Test two switch-away-and-return cycles, duplicate refresh, and reopening after restart.
- [x] 1.4 Separate cancellation from leaving and from asking for help. Test a chat message without `?` and verify a canceled form does not return or grade.

## 2. Submission confirmation

- [x] 2.1 Record accepted submissions in their owning session before confirmation. Test duplicate submission, restart before confirmation, and session switching while grading is pending.
- [x] 2.2 Keep the draft until confirmation and reconcile lost confirmation on return. If the tutor cannot write the receipt, reopen the same attempt with a fresh input request. Test failed send, failed receipt write, and retry.
- [x] 2.3 Keep result application tied to the recorded submission. Test delayed completion after switching sessions, recovery after interruption, and clear status if grading cannot finish.

## 3. Compact pane navigation

- [x] 3.1 Make Sessions and Lesson and pages reachable in both directions. Test pointer and keyboard use at 720 × 520 with the sidebar preference on and off.
- [x] 3.2 Preserve the active page and assessment across the switch. In a browser fixture, verify unsubmitted inputs, selected tab, and visible focus on return.
- [x] 3.3 Propagate effective visibility to the native child WebView. In Windows Tauri, verify it hides behind Sessions, restores focus appropriately, and keeps active page input.

## 4. Integrated verification

- [x] 4.1 In a disposable Windows Tauri profile, combine a partly answered assessment, compact pane switching, and repeated session switches. Verify no draft, submission, or grade crosses sessions.
- [x] 4.2 Run root `bun run typecheck` and `bun test`. Run desktop `bun run check`, `bun run test`, `bun run build`, and `npx impeccable detect src/`. Report unrelated blockers separately. If Rust changes, run the locked Cargo check for the desktop manifest.

If implementation reveals a better approach that changes the plan, pause and reconcile the OpenSpec artifacts via `/opsx-update` before continuing.
