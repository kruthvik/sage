# Sage

**A tutor that teaches, not a chat box that waits.**

Give Sage a goal and your notes. Sage makes a lesson plan, teaches each topic, and checks that you understand it. A separate grader marks your answers. Only work that you do without help counts toward mastery. Reviews come back later, so you keep what you learned.

**[Download Sage for Windows x64](https://github.com/kruthvik/sage/releases)** · Alpha · Local-first

![Sage welcome screen with study modes, an empty session list, and a lesson pane](docs/screenshots/welcome.webp)

## What Sage does

- **Teaches first.** Each topic starts with a real lesson: the idea in plain words, the rules, and worked examples. If you do not understand, Sage explains it another way.
- **Uses your material.** Attach notes, slides, PDFs, or past papers. Sage uses their terms, methods, and exam format. Read them in the side pane next to the lesson.
- **Crams for an exam.** Have only a few hours? **Cram for an exam** focuses on the tasks and difficulty of the real exam.
- **Lets you try it.** Move a slice through a 3D shape or put steps in order, in the chat. Expand a demo to see it larger. Ask Sage to change an activity if it does not fit.
- **Tests you fairly.** Sage writes the rubric before you answer. You answer a question set one question at a time, check your answers on a review screen, and submit once. Your draft stays if you close the app.
- **Tells you the truth.** Sage reports what you did without help. It does not predict exam scores.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/study-widget.webp" alt="An inline 3D demo: a slice through a sphere with sliders for slice height, rotation, and tilt, and a text readout of the slice radius and area"></td>
<td width="50%"><img src="docs/screenshots/question-review.webp" alt="A question set review screen: two answered questions with confidence, one not answered, Edit buttons, and Submit all"></td>
</tr>
<tr>
<td>Demos run in the chat. Use the mouse or the keyboard.</td>
<td>Review every answer before you submit.</td>
</tr>
</table>

## Run Sage

1. Open [Releases](https://github.com/kruthvik/sage/releases). Under **Assets** on the newest alpha, download the Windows x64 `*-setup.exe`.
2. Run the installer. Open **Sage** from the Start menu. The installer includes Bun and the tutor runtime.
3. Open **Settings → Accounts** and sign in to a supported model provider, or enter your own API key.
4. Pick a model. Select **Learn a topic**, or try: “Teach me why the Moon has phases.”

![Sage lesson pane with a sample Moon lesson, four topics, and mastery criteria](docs/screenshots/lesson-plan.webp)

The screenshots show sample lessons in an isolated profile.

## Before you install

- This alpha targets Windows x64. The installer is unsigned and can show a Windows SmartScreen warning. Keep a backup of your study material.
- Sage stores study files and chat history in `~/.sage` by default. Back up that folder before testing upgrades.
- Sage keeps its own provider sign-in in `~/.sage/agent/auth.json`. It does not read or need a Pi install, and the installer includes no saved sign-in.
- Local storage does not mean offline inference. Your provider can receive prompts and the study material you share with the tutor.
- The tutor and installed Pi extensions can run commands and access files as your user. Use only extensions you trust.
- Desktop builds with [usage reporting](docs/TELEMETRY.md) share active study time and completed lesson counts by default. Turn it off in **Settings → Privacy**.

## Run from source

Install [Bun](https://bun.sh/) and run these commands from the repository root:

```sh
bun install --frozen-lockfile
bun apps/sage/sage.ts
```

For the Windows desktop app, install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for Windows. Then run:

```sh
cd apps/desktop
bun run tauri dev
```

## Repository map

| Path | Contents |
| --- | --- |
| `apps/desktop` | Svelte interface and Tauri shell |
| `apps/sage` | Tutor runtime used by the desktop app and terminal |
| `apps/telemetry` | Cloudflare Worker and schema for aggregate usage totals |
| `apps/cli`, `apps/server`, `packages` | Earlier engine, API, and supporting libraries. The desktop app does not start this server. |
| `docs`, `eval`, `outputs` | Design notes, evaluations, and research. Not installer inputs. |

`main` is the current source. Release tags identify downloadable builds. Branches under `archive/` preserve older versions and are not maintained.

See the [release checklist](docs/RELEASING.md) for build and publication checks.
