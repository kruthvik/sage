# Sage: an open-source AI tutor for exam prep and self-study

**Sage is a free, local-first AI tutor for Windows. It turns your notes, slides, and past papers into a lesson plan, teaches each topic, and tests you with a separate grader. Only work you do without help counts toward mastery.**

[Download for Windows x64](https://github.com/kruthvik/sage/releases) · MIT license · Alpha

![Sage welcome screen with study modes, an empty session list, and a lesson pane](docs/screenshots/welcome.webp)

Most AI chat apps wait for you to ask the next question. Sage leads. You give it a goal, such as "pass my chemistry final on Friday", and it makes a plan, teaches, asks, grades, and brings old topics back later so you keep them.

## Features

**Cram for an exam.** Have a few hours before a test? Cram mode studies the real exam's tasks and difficulty. It teaches first, then drills the question types you will see.

**Learn from your own material.** Attach notes, slides, PDFs, or past papers. Sage uses their terms, methods, and exam format, not generic examples. Read the source in the side pane next to the lesson.

**Honest grading.** Sage writes the rubric before you answer. A separate grader marks your work. Answers you give with hints help you learn, but they do not count as mastery. Sage does not predict exam scores.

**Question sets you can review.** Answer one question at a time, check everything on a review screen, and submit once. If you close the app, your draft stays.

**Interactive demos in the chat.** Move a slice through a 3D shape or put steps in order. Expand a demo to see it larger. Use the mouse or the keyboard.

**Make study material on request.** Sage makes 21 kinds of resources from your lesson, including:

| For the night before | For practice | For understanding |
| --- | --- | --- |
| Cheat sheet (2-3 pages) | Practice test with mark scheme | Study guide |
| One-page sheet | Interactive practice page | Textbook chapter |
| Formula sheet | Worked examples | Concept map and mind map |
| Flashcards, with Anki (.apkg) export | "My mistakes" review | Comparison chart, decision tree, timeline |

**Listen and speak, on your computer.** Sage can read lessons aloud with the Kokoro voice model. You can answer by voice with Whisper speech-to-text. Both models run in the app, so your audio does not leave your computer.

**Ask on the side.** A side chat answers questions about the lesson or a selected passage, and the lesson keeps its place.

**Study for longer without burning out.** A focus timer, a 20-20-20 eye-rest reminder, and short break games are built in. The break games do not keep scores or streaks.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/study-widget.webp" alt="An inline 3D demo: a slice through a sphere with sliders for slice height, rotation, and tilt, and a text readout of the slice radius and area"></td>
<td width="50%"><img src="docs/screenshots/question-review.webp" alt="A question set review screen: two answered questions with confidence, one not answered, Edit buttons, and Submit all"></td>
</tr>
<tr>
<td>Demos run in the chat.</td>
<td>Review every answer before you submit.</td>
</tr>
</table>

## How Sage teaches

1. **Plan.** Sage breaks your goal into ordered topics. You can edit the plan before the lesson starts.
2. **Teach.** Each topic starts with the idea in plain words, the rules, and worked examples. If it does not click, Sage explains it another way.
3. **Practice.** Questions change form and difficulty. Earlier topics come back mixed in.
4. **Test.** An unaided check decides when you move on.
5. **Review.** Topics return days later. A later review is the evidence that you remember them.

This follows well-studied learning methods: retrieval practice, spaced review, interleaving, and worked examples. The research notes are in [`outputs/`](outputs/) and [`docs/RESEARCH_MAP.md`](docs/RESEARCH_MAP.md). They are background reading, not proof of learner outcomes.

![Sage lesson pane with a sample Moon lesson, four topics, and mastery criteria](docs/screenshots/lesson-plan.webp)

## Install

1. Open [Releases](https://github.com/kruthvik/sage/releases). Under **Assets** on the newest alpha, download the Windows x64 `*-setup.exe`.
2. Run the installer. Open **Sage** from the Start menu. The installer includes Bun and the tutor runtime.
3. Open **Settings → Accounts**. Sign in to a supported model provider, or enter your own API key.
4. Pick a model. Select **Learn a topic**, or try: "Teach me why the Moon has phases."

The screenshots show sample lessons in an isolated profile.

## Before you install

- This alpha targets Windows x64. The installer is unsigned, so Windows SmartScreen can show a warning. Keep a backup of your study material.
- Sage stores study files and chat history in `~/.sage` by default. Back up that folder before you test upgrades.
- Sage keeps its provider sign-in in `~/.sage/agent/auth.json`. It does not read or need a Pi install, and the installer contains no saved sign-in.
- Local storage does not mean offline inference. Your model provider receives your prompts and the study material you share with the tutor.
- The tutor and installed Pi extensions can run commands and access files as your user. Use only extensions you trust.
- Desktop builds send [usage reporting](docs/TELEMETRY.md) by default: active study time and completed lesson counts only. Turn it off in **Settings → Privacy**.

## FAQ

**Is Sage free?**
Yes. Sage is open source under the MIT license. You pay only your model provider, or use a subscription you already have.

**Which AI models does Sage use?**
Sage runs on [Pi](https://www.npmjs.com/package/@earendil-works/pi-coding-agent), so it works with the providers Pi supports. Sign in from **Settings → Accounts** or paste an API key.

**How is Sage different from asking ChatGPT to tutor me?**
A chat model answers what you ask. Sage keeps a plan, decides what to teach next, grades with a separate model against a rubric written in advance, and schedules reviews. It also keeps your progress between sessions.

**Can Sage help me cram the night before an exam?**
Yes. Choose **Cram for an exam**, attach the syllabus or past papers, and give the exam date. Sage focuses on the tasks the exam asks for.

**Does Sage work offline?**
No. Your files and history stay on your computer, but the tutor needs a model provider. Read-aloud and speech-to-text run on your computer.

**Does it run on macOS or Linux?**
The desktop installer is Windows-only for now. The terminal tutor runs anywhere Bun runs (see below).

**Can I export flashcards to Anki?**
Yes. Ask for flashcards and save the `.apkg` file. Open it to import the deck into Anki.

## Run from source

Install [Bun](https://bun.sh/) and run these commands from the repository root:

```sh
bun install --frozen-lockfile
bun apps/sage/sage.ts
```

For the Windows desktop app, install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). Then run:

```sh
cd apps/desktop
bun run tauri dev
```

## Repository map

| Path | Contents |
| --- | --- |
| `apps/desktop` | Svelte interface and Tauri shell |
| `apps/sage` | Tutor runtime used by the desktop app and the terminal |
| `apps/telemetry` | Cloudflare Worker and schema for aggregate usage totals |
| `apps/cli`, `apps/server`, `packages` | Earlier engine, API, and supporting libraries. The desktop app does not start this server. |
| `docs`, `eval`, `outputs` | Design notes, evaluations, and research. Not installer inputs. |

`main` is the current source. Release tags mark downloadable builds. Branches under `archive/` keep older versions and are not maintained.

See the [release checklist](docs/RELEASING.md) for build and publication checks.

## Contributing

Bug reports and feature requests are welcome in [Issues](https://github.com/kruthvik/sage/issues). Include your Windows version, the Sage version from **Settings**, and the steps to reproduce. If Sage helps you study, a star helps other students find it.

## License

[MIT](LICENSE)
