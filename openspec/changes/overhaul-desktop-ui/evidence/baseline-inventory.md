# Baseline inventory

## Method

Browser preview at `127.0.0.1:5173` used an isolated temporary `SAGE_HOME`; no existing profile was opened. Captures show a new, signed-out session. The Tauri configuration defines 1280 × 840 as the initial size and 720 × 520 as the minimum.

- `baseline-normal.png`: 1280 × 840, empty session, dark theme, Plan visible.
- `baseline-minimum.png`: 720 × 520, empty session, dark theme, Plan visible.
- The browser preview is not evidence of native Tauri behavior.

## Observed controls

- Sidebar: new session, Learn, Cram, Pretest, Drill, Practice, Build, session search, history, Settings, theme toggle, and connection status.
- Workspace: session pane and study pane toggles, session identity, sign-in action, message composer, attachments, handwriting, and suggested actions.
- Study pane: Plan, Sources, Resources, and Browser. The signed-out empty state shows source upload and research actions, resource creation options, and an open-browser-tab action.
- Settings exposes account, learning, appearance, voice, and advanced sections. The section list and its controls were inspected in the isolated browser preview.

## Synthetic study states

- Injected an in-memory example with a session list, a three-topic plan, a lesson reply, a held question, and an ordering activity. The example is not a real saved session and does not verify RPC or grading.
- `lesson-normal.png`, `question-normal.png`, and `question-minimum.png` show the synthetic lesson and question. `activity-normal.png` and `activity-minimum.png` show the activity and answer surface.
- `sources-minimum.png`, `resources-minimum.png`, and `browser-minimum.png` show the corresponding empty surfaces. `settings-normal.png` shows signed-out accounts. `settings-minimum.png` shows a synthetic loading state after the account data was cleared.
- At 720 × 520, the synthetic activity view reported document width 720 px and viewport width 720 px. This is one state, not a complete overflow audit.

## Resource chat and light theme

- `resource-chat-normal.png` and `resource-chat-minimum.png` show a synthetic resource-creation conversation and unsent draft. They do not verify the creation workflow or draft persistence.
- `sources-normal.png`, `resources-normal.png`, and `browser-normal.png` show the study pane at normal size. `activity-light-normal.png` shows a synthetic activity in the light theme.
- Settings sections include Accounts, Models, Privacy, Brain and memory, System prompts, Teaching, Theme, Layout and text, What Sage shows, Read aloud, Voice input, Extension hub, Pi, Your files, and Keys.

- `custom-theme-normal.png` shows an in-memory custom theme. It does not verify saved theme persistence.

## Limits

The captures provide baseline examples, not every possible state. Native Tauri behavior, persistence, live grading, and provider-backed resource creation remain separate integration checks.
