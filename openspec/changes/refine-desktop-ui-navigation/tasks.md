# Tasks

## 1. Settings navigation and search

- [x] 1.1 Move Search settings below the title. Keep the wide section list and add the compact section picker. Verify both at 1280×840 and 720×520 with the session sidebar visible.
- [x] 1.2 Use stable section metadata for search and keep hidden sections out of the tab order. Test case, whitespace, multiple words, synonyms, loading data, and exclusion of private or transient values.
- [x] 1.3 Add an announced no-results state and Clear search action. Verify they restore all sections without changing a preference or losing input focus.
- [x] 1.4 Implement section and workspace focus transitions. Test Enter, Escape, pointer jumps, and Ctrl+, with an active tutor. Verify no accidental stop, submission, or navigation, and preserve the draft, held question, and open pages.

## 2. Primary study paths

- [x] 2.1 Review and refine welcome, sessions, lesson reading, the composer, and question controls. Verify the next action, current session, and current topic using disposable first-run, resumed Learn, and Cram fixtures.
- [x] 2.2 Fix reproduced compact-layout problems in the shell and page tabs. Verify keyboard and pointer access to sessions, Lesson, long tab titles, and tab controls at 720×520. Check wide tables and code blocks scroll within content, not the full workspace.
- [x] 2.3 Refine the current Generate form and result list without changing defaults or commands. Exercise Helper and Tutor paths, unavailable options, in-progress and failed states, retry, and successful output. Verify resize and navigation do not duplicate requests.

## 3. Secondary desktop surfaces

- [x] 3.1 Review Settings Accounts, Models, Privacy, and the Extension hub. Fix confirmed focus, hierarchy, or state defects. Check loading, empty, and disabled states, including long labels and independent provider and package search.
- [x] 3.2 Check the whiteboard, read-aloud, dialogs, and image preview. Fix confirmed label, focus, exit, or overflow defects. Verify playback, keyboard exit, focus return, and reduced motion with synthetic content.
- [x] 3.3 Check embedded pages, native window controls, and source attachment routes in Windows Tauri using a disposable profile. Fix confirmed presentation defects and verify close, restore, focus, tab switching, and the supported ways to attach a source. Record any operation that needs an unavailable provider or permission.

## 4. Integrated verification

- [x] 4.1 Capture before-and-after evidence for Settings, lesson and question flow, and resource generation. Run the integrated check at 1280×840, 1000×700, and 720×520, with light, dark, and one custom theme. Verify contrast, focus, text zoom, and no clipped task controls. Keep credentials, paths, and personal sessions out of captures.
- [x] 4.2 Run the Impeccable detector on the changed UI if no automatic hook is active. Resolve real findings or document exceptions. Run desktop `bun run check`, `bun run test`, and `bun run build`. Confirm the diff contains no tutor, telemetry, or packaging changes.
