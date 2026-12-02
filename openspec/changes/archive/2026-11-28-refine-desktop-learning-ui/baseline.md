# Desktop UI baseline

The browser preview used disposable accounting lesson data. It did not use personal sessions, credentials, a model provider, or Tauri. Browser evidence: `sage-desktop-baseline` (audited).

| State | Size | Decision | Evidence |
| --- | --- | --- | --- |
| First-run workspace | 1280×840 | Keep | Welcome text, Learn and Cram starters, and the empty Lesson pane give clear ways to start. Step 2. |
| Learn and resumed session | 1280×840 | Keep the reading style and progress placement. Improve the active-session announcement. | Clicking a saved session opened the lesson. A border and bold text mark that session. The selected button had no current-state attribute. Step 4. |
| Cram and current topic | 1280×840 | Keep | The exam target, selected topic, and what is still needed appear together. Step 6. |
| Held question and keyboard focus | 1280×840 | Keep | The answer was held behind Start. Start was visually distinct from the composer. Shift+Tab then Tab showed the focus ring. Step 6. |
| Lesson and page tabs with default width behavior | 720×520 | Improve after resolving the compact layout | The panel is in the DOM but has zero visible width. The existing compact rule hides it. Step 8. |
| Crowded page tabs with per-tab sizing enabled | 720×520 | Improve | The pane is visible, but 1,840 px of tab controls are clipped in a 406 px strip. Seventeen buttons extend past the edge. Step 10. |
| Native integrations and live tutor behavior | Not checked | Unverified | The preview demonstrates presentation and local interactions only. |

The desktop baseline passed 21 tests. Svelte reported zero errors and zero warnings.

## Compact layout decision

At 1,000 px and below, the current shell hides the Lesson pane. When an active page uses its own width, the shell shows that pane and hides the sidebar instead. The owner chose a compact layout that gives chat and Lesson and pages priority. The session sidebar remains reachable through the existing pane control. The revised spec no longer requires both side panes to be visible at once.

## After the change

The disposable browser review is recorded as `sage-desktop-after`. At 720×520, the Lesson pane and chat stay open together. The pane toggle exposes sessions. At 1280×840 all three panes remain visible. The 240 px saved pane in Sage green also fit at 1080×700.

| Theme | Ink on paper | Muted on surface | Accent on surface |
| --- | ---: | ---: | ---: |
| Bauhaus light | 15.01:1 | 6.47:1 | 7.38:1 |
| Bauhaus dark | 14.67:1 | 6.40:1 | 7.68:1 |
| Sage green | 13.32:1 | 5.71:1 | 7.26:1 |

The browser fixture verified the Start and answer paths, local table scrolling, session selection, the current plan step, and crowded tab access. It did not verify Tauri or the model provider.

Impeccable scanned the Git-changed frontend and reported eight warnings. All point to unchanged styles in ContextMenu, Dock, Settings, Sidebar, Verdict, or shared CSS. The warnings concern existing accents and related visual rules. They remain outside this targeted refinement.

## Native verification

The Rust debug build passed. The Tauri app launched with a disposable Sage home and Pi configuration. Windows accessibility inspection confirmed that the main window exposed Learn, Cram, Lesson and pages, and Settings. The app displayed its sign-in requirement. Completing live Learn and Cram, grading, and the remaining native smoke checks requires an authorized test provider or an approved test strategy. No accounts were accessed or changed.

After fixing the desktop bundle and sharing the parent model registry with the judge, Antigravity Gemini Flash completed one live Learn check and one live Cram check in Tauri. Each undisrupted question accepted an answer and returned independent feedback. The question and draft survived visiting Settings. The final Tauri smoke test exercised the native drop-event handler, local activity submission, embedded page switching, the Settings shortcut, Whiteboard view, Read aloud controls, and the Pi settings section. A disposable Gogo extension appeared in Settings → Accounts and completed fixture sign-in and sign-out. No real account was added or removed.

The frontend build, all 21 desktop tests, all 43 tutor tests, Svelte checks, and strict OpenSpec validation passed. Nothing was staged or committed.
