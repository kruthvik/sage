# Tasks

## 1. Access and source integrity

- [x] 1.1 Restrict the Vite bridge and preview file access. Test authorized use, rejected commands, and private or escaped preview paths with an isolated profile.
- [x] 1.2 Bind guide writes and redraws to their originating course. Test a course switch before the guide completes.
- [x] 1.3 Preserve same-named attachments. Test that each retained file has its own preview and guide.
- [x] 1.4 Split long legacy excerpts without losing text. Test the final words and source locator after import.

## 2. Answer and grade integrity

- [x] 2.1 Match activity frames to their own pending prompts. Test current and stale activity submissions.
- [x] 2.2 Share machine-score key validation between question sets and test-out. Test repeated keys, duplicate labels, and invalid indexes.
- [x] 2.3 Recover accepted but ungraded assessments from their saved inputs. Test stops before and after result commit, repeated and overlapping recovery, a wrong active session, and missing original inputs.

## 3. Runtime and release

- [x] 3.1 Bound tutor pipe writes and separate them from process control. Test restart with a blocked child and verify old writes do not reach the new child.
- [x] 3.2 Cache titles for unchanged histories. Test refresh after edit, rename, and deletion.
- [x] 3.3 Lock staged tutor dependencies and detect changes to the shipped resolution. Test identical staging inputs and upgrades using both clean and locally updated profiles.
- [x] 3.4 Remove the unused JavaScript updater package. Verify the frozen workspace install and existing Pi update entry point.

## 4. Integration

- [x] 4.1 Run root TypeScript and Bun checks, desktop Svelte and Vitest checks, and `cargo check --locked --manifest-path apps/desktop/src-tauri/Cargo.toml`.
- [x] 4.2 Build the Windows installer with `bun run tauri build` from `apps/desktop`. Install the generated app and verify startup with an isolated profile. Report the installer path and any blocker.
- [x] 4.3 Review the final diff and run diagnostics for changed files. Fix blocking findings before reporting completion.
