# Sage desktop app: the brief (version 2.3, 2026-11-19)

This brief replaces the first GUI prompt. The first prompt put a desktop app on top of the v4 engine: a frozen JSON-RPC API, a host state machine, grader and checker roles, gates, hint ladders, and pace banners. The owner rejected that design because it had too many abstractions and it did not help him learn. Use `prompt.md` and the old version of this file (in git history) only for advice or a second opinion.

## 1. What the owner wants

- **A powerful, fast learning app.** It must look and work like LearnHarness (github.com/amosblomqvist/learnharness): a chat lesson in the center, a sidebar of sessions, a plan with mastery, files you can drag in, inline questions, and a model picker. LearnHarness is AGPL. Borrow its ideas, never its code.
- **A browser inside the app** (owner, 2026-11-18: "similar to the ChatGPT desktop app"). The side pane holds tabs. Sage puts its own interactive activities, visuals and web pages there, and the learner can browse too. The learner's answers in an activity go back to Sage as real, graded attempts (§2.1).
- **A free model, held to the curriculum.** Modern LLMs can run scripts, read files, search the web, start helpers, draw diagrams and build their own activities. Sage lets them. The curriculum limits only what the tools are for: every tool call serves the current node, a due review or a mix-in (`tutor.md`, "Your tools are yours"). The host enforces the parts that matter: plan order, the lesson-before-practice gate, varied kinds, independent grading, and the final test.
- **Pi built in.** Update Pi and packages, install and remove packages, run any `pi` command, see what loaded, and open Pi's own terminal for login and `/settings` (Settings → Pi).
- **A polished app.** Many themes, no top bar (the model and thinking pickers sit in the composer), and the app's own right-click menu everywhere.
- **Teach first.** No pretests, no diagnostic nag, no approval gates, no typed `/continue`. Sage leads; the learner supplies answers and goals (owner, 2026-11-17: "sage-active, not learner-active").
- **Real mastery.** Nodes go in plan order. Each node has a lesson, checks that the learner follows, varied practice, and a final test. Old nodes come back in later practice. Long-term mastery comes from delayed reviews. These rules already exist in `apps/sage/mastery.ts`. Keep them.
- **Cram is the main use:** exam-ready on one topic in about 3 hours. Time is information only, never a hard limit.
- **Pi stays open.** The learner's own Pi extensions, skills and packages load automatically. Pi updates through `sage update`. Never add a tool allowlist or `noExtensions`.
- **One exe in the end** (§5). Keep this in mind; do not build it yet.

## 2. Architecture

```mermaid
flowchart LR
  UI["Svelte 5 webview<br/>apps/desktop/src"] -- "invoke pi_send(line)" --> RS["Tauri shell (Rust)<br/>src-tauri/src/lib.rs"]
  RS -- "event 'pi' (one JSON line)" --> UI
  RS -- "stdin / stdout JSONL" --> SAGE["sage --rpc<br/>apps/sage/sage.ts"]
  SAGE --> PI["Pi agent runtime<br/>(Pi's own RPC mode)"]
  PI --> TOOLS["Pi tools: read, write, edit, bash<br/>+ Sage tools: set_plan, quiz, grade, final_test, visual, delegate …<br/>+ the learner's own extensions"]
  SAGE -- "widgets 'sage-lesson', 'sage-browser'" --> UI
```

- **The tutor** is `apps/sage/`. **v4 is the main version** (owner, 2026-11-18). `sage-v3/apps/simple` is the old copy it was ported from; do not change v3. It is Pi + one prompt (`tutor.md`) + small tools. Files: `sage.ts` (runtime, `--rpc`, `update`, `pi`), `lesson.ts` (nodes, intake, commands), `activities.ts` (activities and grading), `mastery.ts` (rules), `cram.ts`, `tools.ts` (visual, browse, delegate).
- **The protocol** is Pi's own RPC mode (`node_modules/@earendil-works/pi-coding-agent/docs/rpc.md`, `rpc-commands.md`, `rpc-extension-ui.md`, `json.md`). There is no Sage API layer. If the app needs something, use an existing RPC command first. Then add a small extension command in `apps/sage` (for example `/sage-state`).
- **Extension dialogs** (`select`, `confirm`, `input`, `editor`) become the inline question dock. The tutor's quiz options, intake questions and teach-back editors use this path. So do dialogs from the learner's own extensions.
- **Lesson state** reaches the app as one JSON line in the `sage-lesson` widget. `guiState` in `sage.ts` sends it after each tool, at settle, at session start, and on `/sage-state`. The app never computes mastery itself.
- **Pages** reach the app as one JSON line in the `sage-browser` widget: `{ title, file }` or `{ title, url }`. `show()` in `lesson.ts` sends it. In the terminal (TUI), the same call opens the system browser.
- **Rust** does OS work only: it runs the process, pipes lines, lists session files, opens files and folders, and runs `sage update` and `sage pi …`.

### 2.0 The owner's critiques and where each is fixed

| Critique (owner's words, v3 sessions and `update-simplified.md`) | Fix | Where |
|---|---|---|
| "all it does is give me questions, even when I don't know it" | Every node starts with a lesson in sections. Practice stays locked until 2 lesson checks pass, judged by an independent judge. "I don't know" means teach, not quiz. | `tutor.md` rules 1–2; `needsLesson`, `start_practice` |
| "insistent on diagnostics", "DO YOU WANT TO TAKE A DIAGNOSTIC appears 200 times" | No diagnostics or pretests anywhere. | `tutor.md` (Starting) |
| "stop it from asking me speed up every question"; "time shouldn't be a hard limit" | No pace prompts. The clock is information only. | `tutor.md` rule 8, cram rule 5; `cram.ts` |
| "it genuinely just stops" | A safety net makes the tutor continue once after any activity, plan or checkpoint if it ended without giving the learner a task. | `lesson.ts` `MUST_CONTINUE` |
| "it moved on to some random topic" | Nodes go strictly in plan order. The prompt is rebuilt every turn with the current node and what it still needs. | `mastery.ts` `nextNode`; `sage.ts` `tutorPrompt` |
| "it's testing in the same ways all the time" | 14 open kinds, plus MCQ and teach-back. The host refuses a third question of the same kind in a row and lists the unused kinds. Interactive pages from 7 templates or custom HTML. | `mastery.ts` `OPEN_KINDS`; `templates.ts`; `tooSame` |
| "an answer worth 85/100 gets a 100" (the tutor grades itself) | **Fixed 2026-11-19.** The tutor writes the rubric before the answer. A separate grader session, which never saw the chat, scores it. An unclear grade records nothing. | `activities.ts` `GRADE_PROMPT`, `gradeIt` |
| "mastery limit higher in cram"; lenient / normal / strict | Strictness chosen at intake; strict is the cram default. | `mastery.ts` `RULES` |
| "continuously bring up old topics"; "each node should have a final test" | Mix-ins every 4 answers (2 after a miss); each node opens with an earlier-node question; an unaided final test gates mastery. | `lesson.ts` `mixDue`; `startFinal` |
| "it doesn't teach at all in cram mode" | Cram teaches like learn, with longer and exam-focused lessons. | `tutor.md` (Cram) |
| "sage-active, not learner-active"; "why am I not allowed to chat about the lesson plan or go back" | No approval menus; the plan is a conversation (`set_plan` again, `/plan`, **Change plan** in the panel). | `tutor.md`; `LessonPanel.svelte` |
| "too many abstractions"; "it should be able to run scripts, research" | No engine or API layer. Pi's own tools plus your extensions, with a curriculum rule instead of restrictions. | §2 |
| "allow updates to pi, custom extensions … automatically integrated" | Pi discovery on, no allowlist, and a Pi section in Settings. | `sage.ts`; `Settings.svelte` |
| Feedback must lead to the learner's own repair; coached success is not independent | Feedback quotes the answer, the learner fixes the main error, then gets a fresh question. Hinted answers are marked `supported` and never count. | `tutor.md` rules 3–4; `gradeIt` |

### 2.1 Browser pane

```mermaid
sequenceDiagram
  participant T as Tutor (activity tool)
  participant A as App
  participant P as Page (sandboxed iframe)
  participant L as Learner
  T->>A: widget sage-browser {title, file}
  A->>P: open tab (asset protocol)
  T->>A: ui.editor(question)  (answer box)
  L->>P: works in the page, clicks Submit
  P->>A: postMessage {sage:"submit", text}
  A->>A: put text in the answer box
  L->>A: checks and edits it, then sends
  A->>T: extension_ui_response {value}
  T->>T: record the attempt, then grade
```

- **The `activity` tool** (`activities.ts`): the tutor either picks a ready template (`templates.ts`: match, order, sort, cloze, table, plot, code) and sends data, or writes its own HTML page. Templates never hold an answer key. The tool adds `sage.submit(text)` to the page, saves it under `study/activities/`, shows it, and waits in the answer box. It follows the same rules as `ask_question`: taught first, kinds varied, graded independently against the tutor's rubric. Browser-side scores are never evidence. Only the text the learner sends counts.
- **`visual`** and the plan map now open in the pane. **`browse`** shows a web page.
- **Tabs:** Lesson (always first), then one tab for each page. Each tab has reload, an address bar (a URL, a domain, or words to search), **Ask Sage** (puts "I'm looking at …" in the message box), and **Own window** for web pages. Some sites refuse to load in a frame. Own window opens a native window without app permissions.
- **Safety:** pages from Sage run in `sandbox="allow-scripts …"` without `allow-same-origin`. They load through Tauri's asset protocol, limited to `~/.sage/study/**`. Web pages keep their own origin, which is never the app's origin. The app accepts `submit` only from frames it owns. If no answer box is open, the text goes to the message box and is not sent.

## 3. Status

| Area | State | Check |
|---|---|---|
| Tutor in v4 (`apps/sage`) | Done. v3 tests pass. `--rpc` mode added. | `bun test apps/sage`: 18 pass. `tsc --noEmit`: clean. |
| Rust shell | Done: stdio bridge, crash banner and restart, session list, `sage update` and `sage pi`. | `cargo check`: ok |
| Chat | Done: streaming markdown and KaTeX, quiet tool lines (expand for details), thinking (opt-in), errors, stop (Esc), steer while running, slash-command menu. | Real model reply streamed in a browser (`bun run dev`) |
| Question dock | Done: select (1–9, arrows, Enter), confirm, input, editor (Ctrl+Enter), skip (Esc). | `/learn` intake rendered in the dock and cancelled |
| Sidebar | Done: new session, Learn, Cram and Practice, past sessions. | Session list works under Tauri only |
| Lesson panel | Done: nodes with mastery marks, current gaps, reviews due, sources (open folder, add text). | Reducer test |
| Composer | Done: paste images, attach files (paths go in the message), drag files in (Tauri gives paths). | Manual |
| Settings | Done: theme, motion, Enter-sends, tool and thinking visibility, install, list and update Pi packages, folders, keys. | svelte-check: 0 errors |
| Model picker | Done in the top bar: model and thinking level. | Live: 52 models listed |
| Independent grading | Done: `expected` rubric on ask_question, activity and teach_back; separate grader session; the `grade` tool is removed. | Tutor tests: 19 pass (grader stand-in; unclear grade records nothing). The real grader path is the same subagent call that lesson checks already use. |
| Activity kinds and templates | Done: 14 open kinds (recall … solve_step) and 7 templates. | Template test with bad data; order template driven in the app, answer reached the box |
| Themes | Done: 15 themes (light, dark, sepia, solarized, nord, midnight, graphite, forest, rosé, lavender, high contrast ×2) with swatches. | Live switch |
| Right-click menu | Done: changes with the target (selected text: ask, explain simpler, quote, search, copy; text field: cut, copy, paste, select all; link: open in pane, copy; message: copy, quote; always: new session, side panel, settings, stop). Keyboard: arrows, Enter, Esc. | Live: text and field menus |
| Top bar | Removed. Model, thinking and cost are in the composer; the side-panel toggle is there too. | svelte-check: 0 errors |
| Start gate | Done: the first dialog of quiz / ask_question / activity / teach_back / lesson_check waits behind **Start** (LearnHarness "check behind a button"), so the learner reads the lesson first. A page's Submit also opens it. Off in Settings. | vitest; live |
| brain.md | Done: `~/.sage/study/brain.md`, the learner's own file (goals, how to teach me), made once from `apps/sage/brain-template.md`, read into every prompt (4,000 chars). The tutor adds a line only on "remember…". Settings → Memory edits brain.md and progress.md through hidden commands `sage-memory` / `sage-memory-save`. | tutor test; live save |
| Learner memory and guide | Done (2026-11-21): `learner.ts`. The tutor calls `note_learner` to add a dated note on HOW the learner learns to `study/learner.md`. Every 5 notes (or `/guide`), a subagent rebuilds `study/guide.md`. Both files go in every prompt; brain.md wins. Settings → Memory shows and edits all four files. | 2 tutor tests |
| Teaching settings and prompts | Done (2026-11-21): Settings → Teaching (detail, tone, examples, reply language, learning notes on/off) in `study/settings.json`. Settings → System prompts edits every prompt (tutor, grader, judge, side, novice, visual, delegate, guide). An override is `study/prompts/<name>.md`; Restore built-in deletes it. The host still enforces the mastery rules. | tutor test; live in the browser |
| PTASD mode | Done: `/ptasd` (and Sidebar). Per node: preread → `pretest` (silent; answers never count) → assess (host lists misses) → study only the misses (1 check if nothing missed, else 2) → practice + final test as the retest. | 2 tutor tests |
| Skip a node | Done: `/skip [n]` and a Skip button per node. Prove it = a test-out (final-test rules; pass = mastered, moves on; fail = teach it) or just skip (done, not mastered). | tutor test; live |
| Grounding and accuracy | Done (prompt): teach from the learner's sources; check doubts (sources, then bash or research); hidden `<!-- src: file p.N -->` notes the app never shows. Past papers → mimic their style and mark scheme (DeepTutor idea). | md test |
| One idea per message, callouts, maps | Done: tutor.md rule 2; `> [!IMPORTANT]` callouts render as a block; `map` tool (mermaid page in the pane) and `/map` + **Map** button for the plan. | md test |
| Start-up | Fixed: a status race in `pi.ts` could drop the first requests (app stuck, no sessions or commands); refresh now retries 4 times; a message typed during start-up waits for Sage. Spinner while loading, skeleton session rows, themed scrollbars, a better slash menu (contains-match, app commands /new and /settings, Esc). | svelte-check; live |
| Pi section | Done: update Pi and packages, update extensions, version, install, remove, list, any `sage pi` command, folders, restart, what loaded, **Open Pi terminal**. | Live: loaded list shows the owner's extension, Sage's commands and skills. Terminal button not run. |
| Sign-in in the app | Done (2026-11-22): Settings → Accounts, first in Settings. Pi's own login flows (account or API key) run in the tutor (`apps/sage/accounts.ts`: `/sage-auth`, `/sage-login`, `/sage-login-cancel`, `/sage-logout`). Pi's prompts show in Accounts; the sign-in page opens in the system browser. A new chat with no service signed in shows **Sign in**; "use /login" errors point there too. The Pi terminal is optional. Logins are shared with Pi: Sage reads and writes Pi's own `~/.pi/agent/auth.json` (`sage.ts` `piAuth`); logins left in `~/.sage/agent/auth.json` (older Sage, `sage pi login`) move there at start, and Pi's own login for the same service wins. | tutor test; live in the browser: an API key was saved and signed out, Anthropic browser sign-in opened, then Cancel |
| Inline questions | Done (2026-11-22): a tutor question is a card inside the reply that asked it, not a dock. The learner keeps chatting (side answers stay in the chat as messages) and presses Start when ready. An activity's page opens on Start, not before. The full-screen verdict is now off by default (the inline chip stays). | vitest |
| Whiteboard walkthrough | Done (2026-11-22): **Walk me through it** on teaching replies only (long, or with lists, steps, formulas or code). A helper session (`apps/sage/board.ts`, prompt "board") writes a scene script (slots, never coordinates), which is validated, retried once and cached in `study/boards`. `Whiteboard.svelte` draws each step while the learner's TTS voice says it, moves a cursor to the part being discussed, and has pause, step, replay, captions (on by default) and full window. A question box under the board asks a helper (`/sage-board-ask`, prompt "board-ask") about the step on screen; the answer shows under the board, is read aloud, and reaches the tutor with the next message. | tutor test (validation, retry, cache); vitest; rendered in the browser |
| Browser pane | Done: tabs, address bar and search, reload, Ask Sage, own window. `activity` and `browse` tools added. `visual` and the plan map open in the pane. | A page's Submit filled the answer box (browser dev). The real tutor called `browse`, and the tab opened. Tests: tutor 18 pass (activity case added), app 4 pass. |

## 4. Next work (in order)

Each item is small and goes in the existing files. Ask the owner before you add a new package, process or protocol.

1. **Check the pane in the Tauri window.** Asset-protocol loading, the `frame-src` CSP and Own window are configured but not yet tested in `tauri dev`. Done when an activity, a visual and https://example.com each load in a tab.
2. **Ask about a selection.** Select text in a reply, then click **Ask**. This sends `/ask <quote> — <question>`, which already exists in `lesson.ts`. Done when the answer comes back in one to three sentences and the lesson continues.
3. **Web research.** Pi has no built-in web search. The owner's extensions may supply one (`antigravity.search` loaded in the live test). If no search tool is loaded, add one small `web_search` and `fetch_url` tool in `apps/sage/tools.ts`, with sources cited in the reply. Done when "find the 2025 syllabus for X" returns cited links.
4. **Session tools.** Rename (`set_session_name`), search the session list, and fork from a message (`fork`).
5. **Library.** One view of all lessons (`study/lessons/*.json`) with mastery and due reviews, plus `progress.md` and the visuals. Send it through `/sage-state`. Do not add a new reader.
6. **Thinking field on answers.** An optional "how sure are you, and why" box under quiz answers, as v3 has in the TUI. Send it with the answer text.
7. **Packaging and updater (§5).**
8. **End-to-end test** with `tauri-driver`: start, run `/learn`, answer one dock question, and see the lesson panel change. Use a scripted model provider so the test makes no network calls. Check first whether Pi ships one.

## 5. One exe (plan only)

- Build the tutor with `bun build --compile apps/sage/sage.ts`. Embed that binary in the Tauri exe with `include_bytes!`. Write it on first start to `%LOCALAPPDATA%\Sage\<version>\sage.exe`, then run it. The result is one file, and the user installs nothing else.
- Risk: a compiled binary cannot run `bun add`, so `sage update` cannot update Pi in place. In the packaged app, Pi updates come with app updates (Tauri updater, GitHub Releases, as the owner chose on 2026-11-11). The user's extensions still update with `sage pi update --extensions`.
- Risk: the user's extensions are TypeScript loaded at run time. Before you choose this design, confirm that a compiled Bun binary loads one.

## 6. Do not

- Do not bring back the v4 engine flow in the app: plan approval screens, gates, the hint ladder, pace banners, feedback cards with repair gating, a separate grader, or a frozen API.
- Do not make the app compute or store learning state. The tutor owns it in plain files under `~/.sage`.
- Do not show tool calls, raw output or token counts by default. Keep them one click away.
- Do not use timers or countdowns. Do not ask the learner to approve routine steps.
- Do not give a page the app's origin, Tauri APIs or `allow-same-origin`. Do not count a score that a page computed.
- Do not delete `packages/*` or `apps/server` (the v4 engine) without the owner's approval. The app does not use them now.

## 7. Run

- `cd apps/desktop && bun run dev`: runs in a browser. Vite starts `bun ../sage/sage.ts --rpc` and serves it at `/__pi`. This uses the real `~/.sage` (`SAGE_HOME` changes it).
- `bun run tauri build` (in `apps/desktop`): makes the installer `src-tauri/target/release/bundle/nsis/Sage_<version>_x64-setup.exe`. First, `scripts/sidecar.ts` ships `bun.exe` and the tutor's source with its packages (`tutor/`), and smoke-tests both. On start, the app copies `tutor/` to `~/.sage/runtime` (only after a rebuild) and runs it there, so `sage update` updates Pi in place and rolls back if the new Pi fails to start. Nothing else needs to be installed. Everything Sage keeps is in `~/.sage` (Pi login and settings in `agent`, lessons in `study`). It never reads or changes `~/.learn`.
- `bun run tauri dev`: runs the desktop window. Rust starts `bun apps/sage/sage.ts --rpc`. `SAGE_SIDECAR=<exe>` changes the command.
- Checks: `bun run check` and `bunx vitest run` in `apps/desktop`; `bun test apps/sage` and `bunx tsc --noEmit` at the root; `cargo check` in `src-tauri`.
