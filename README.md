# Sage: an open-source AI tutor for exam prep and self-study

**Sage is a free, open-source AI tutor for Windows, macOS, and Linux. It turns your notes, slides, and past papers into a lesson plan, teaches each topic, and tests you with a separate grader. Only work you do without help counts toward mastery.**

[Download Sage](https://github.com/kruthvik/sage/releases) · MIT license · Alpha · Updated December 2026

![Sage welcome screen with study modes, an empty session list, and a lesson pane](docs/screenshots/welcome.webp)

## What is Sage?

Sage is a desktop study app that acts as a tutor, not a chat box. You give it a goal, such as "pass my chemistry final on Friday", and your study material. Sage makes a plan, teaches each topic, asks questions, grades your answers against a rubric, and brings old topics back days later. Your files and progress stay on your computer.

Sage is for two kinds of learners:

- **Students with an exam soon.** Cram mode focuses on the real exam's tasks and difficulty.
- **Self-learners.** Learn mode teaches a topic at your pace and schedules reviews so you keep it.

## How does Sage work?

Sage takes each topic through five steps:

1. **Plan.** Sage breaks your goal into ordered topics. You can edit the plan before the lesson starts.
2. **Teach.** Each topic starts with the idea in plain words, the rules, and worked examples. If it does not click, Sage explains it another way.
3. **Practice.** Questions change form and difficulty. Earlier topics come back mixed in.
4. **Test.** Sage writes the rubric before you answer, and a separate model grades your work. Answers you gave after a hint do not count toward mastery.
5. **Review.** Topics return days later. A correct answer at a later review is the evidence that you remember them.

![Sage lesson pane with a sample Moon lesson, four topics, and mastery criteria](docs/screenshots/lesson-plan.webp)

### Why test and space instead of re-reading?

Sage uses two of the study methods with the strongest evidence. In a review of ten common study techniques, Dunlosky et al. (2013) rated only two as "high utility": **practice testing** and **distributed (spaced) practice**. In Roediger and Karpicke (2006), students who tested themselves recalled **61%** of a passage one week later. Students who re-read it recalled **40%**. A meta-analysis of 317 experiments found that spacing study sessions improves long-term retention (Cepeda et al., 2006).

Sources: Dunlosky, J. et al. (2013), *Psychological Science in the Public Interest* 14(1); Roediger, H. L. & Karpicke, J. D. (2006), *Psychological Science* 17(3); Cepeda, N. J. et al. (2006), *Psychological Bulletin* 132(3). More research notes are in [`docs/RESEARCH_MAP.md`](docs/RESEARCH_MAP.md). These studies describe the methods. They are not measurements of Sage.

## Features

**Cram for an exam.** Have a few hours before a test? Cram mode teaches first, then drills the question types you will see.

**Learn from your own material.** Attach notes, slides, PDFs, or past papers. Sage uses their terms, methods, and exam format. Read the source in the side pane next to the lesson.

**Question sets you can review.** Answer one question at a time, check everything on a review screen, and submit once. If you close the app, your draft stays.

**Interactive demos in the chat.** Move a slice through a 3D shape or put steps in order. Expand a demo to see it larger. Use the mouse or the keyboard.

**Make study material on request.** Sage makes 21 kinds of resources from your lesson:

| For the night before | For practice | For understanding |
| --- | --- | --- |
| Cheat sheet (2-3 pages) | Practice test with mark scheme | Study guide |
| One-page sheet | Interactive practice page | Textbook chapter |
| Formula sheet | Worked examples | Concept map and mind map |
| Flashcards, with Anki (.apkg) export | "My mistakes" review | Comparison chart, decision tree, timeline |

**Listen and speak on your own computer.** Sage reads lessons aloud with the Kokoro voice model. You can answer by voice with Whisper speech-to-text. Both models run in the app, so your audio does not leave your computer.

**Ask on the side.** A side chat answers questions about the lesson or a selected passage. The lesson keeps its place.

**Study for longer without burning out.** A focus timer, a 20-20-20 eye-rest reminder, and short break games are built in. The games keep no scores or streaks.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/study-widget.webp" alt="An inline 3D demo in Sage: a slice through a sphere with sliders for slice height, rotation, and tilt, and a readout of the slice radius and area"></td>
<td width="50%"><img src="docs/screenshots/question-review.webp" alt="A Sage question set review screen: two answered questions with confidence, one not answered, Edit buttons, and Submit all"></td>
</tr>
<tr>
<td>Demos run in the chat.</td>
<td>Review every answer before you submit.</td>
</tr>
</table>

## Sage vs. a general AI chatbot vs. flashcard apps

| | Sage | General AI chatbot | Flashcard app |
| --- | --- | --- | --- |
| Who leads the session | Sage, from a lesson plan | You, one prompt at a time | You pick the deck |
| Teaches new material | Yes, before it tests | Yes, if you ask | No |
| Uses your notes and past papers | Yes, for terms and exam format | Per chat, if you paste them | Only cards you write or import |
| Grading | Separate model, rubric written first | The same model that helped you | You grade yourself |
| Hinted answers count as known | No | Not tracked | Not tracked |
| Spaced review | Yes, per topic (learn mode) | Not built in | Yes, per card |
| Keeps progress between sessions | Yes, on your computer | Chat history only | Yes |
| Price | Free (you pay your model provider) | Subscription or free tier | Varies |

## Download and install

| Platform | File | Notes |
| --- | --- | --- |
| Windows 10/11 x64 | `Sage_*_x64-setup.exe` | Unsigned. SmartScreen can warn: select **More info → Run anyway**. |
| macOS, Apple Silicon | `Sage_*_aarch64.dmg` | Not notarized. See the macOS step below. |
| macOS, Intel | `Sage_*_x64.dmg` | Not notarized. See the macOS step below. |
| Linux x64 | `Sage_*_amd64.AppImage` or `.deb` | Built on Ubuntu 22.04. |

All files are on the [latest release](https://github.com/kruthvik/sage/releases), with SHA-256 checksums. The macOS and Linux builds are new in this alpha and less tested than the Windows build.

1. Download the file for your platform and install it.
   - **macOS:** drag Sage to Applications and open it. If macOS blocks it, open **System Settings → Privacy & Security** and select **Open Anyway**.
   - **Linux AppImage:** run `chmod +x Sage_*.AppImage`, then open the file.
   - **Linux deb:** run `sudo apt install ./Sage_*_amd64.deb`.
2. Open Sage. The installer includes Bun and the tutor runtime.
3. Open **Settings → Accounts**. Sign in to a supported model provider, or enter your own API key.
4. Pick a model. Select **Learn a topic**, or try: "Teach me why the Moon has phases."

The screenshots show sample lessons in an isolated profile.

## Privacy and safety

- Sage stores study files and chat history in `~/.sage` by default. Back up that folder before you test upgrades.
- Sage keeps its provider sign-in in `~/.sage/agent/auth.json`. It does not read or need a Pi install, and the installer contains no saved sign-in.
- Local storage does not mean offline inference. Your model provider receives your prompts and the study material you share with the tutor.
- The tutor and installed Pi extensions can run commands and access files as your user. Use only extensions you trust.
- Desktop builds send [usage reporting](docs/TELEMETRY.md) by default: active study time and completed lesson counts only. Turn it off in **Settings → Privacy**.

## FAQ

### Is Sage free?

Yes. Sage is open source under the MIT license, and the app costs nothing. You pay only your model provider, or you use a subscription you already have.

### Which AI models does Sage use?

Sage runs on [Pi](https://www.npmjs.com/package/@earendil-works/pi-coding-agent), an open-source agent runtime, so it works with the model providers that Pi supports. Sign in from **Settings → Accounts** or paste an API key.

### How is Sage different from asking ChatGPT to tutor me?

A chatbot answers what you ask and grades its own help. Sage keeps a lesson plan and decides what to teach next. A separate model grades your answers against a rubric that was written before you answered. Sage also schedules reviews and keeps your progress between sessions.

### Can Sage help me cram the night before an exam?

Yes. Choose **Cram for an exam**, attach the syllabus or past papers, and say how much time you have. Sage teaches the tasks the exam asks for and ends with an exit check. You can also ask for a practice test or a one-page cheat sheet.

### Does Sage work offline?

No. Your files and history stay on your computer, but the tutor needs a model provider over the internet. Read-aloud and speech-to-text run on your computer.

### Does Sage run on Mac and Linux?

Yes. There are builds for macOS (Apple Silicon and Intel) and Linux x64 (AppImage and deb). The terminal tutor also runs anywhere [Bun](https://bun.sh/) runs.

### Can I export flashcards to Anki?

Yes. Ask Sage for flashcards and save the `.apkg` file. Open the file to import the deck into Anki. The cards arrive new and unscheduled, so Anki controls the schedule.

### Is my study material private?

Sage keeps your files, chats, and progress in `~/.sage` on your computer. The material that you share in a lesson goes to the model provider you chose. Usage reporting sends only study time and lesson counts, and you can turn it off.

## Run from source

Install [Bun](https://bun.sh/) and run these commands from the repository root:

```sh
bun install --frozen-lockfile
bun apps/sage/sage.ts
```

For the desktop app, install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform. Then run:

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

`main` is the current source. Release tags mark downloadable builds. Branches under `archive/` keep older versions and are not maintained. See the [release checklist](docs/RELEASING.md) for build and publication checks.

## Contributing

Bug reports and feature requests are welcome in [Issues](https://github.com/kruthvik/sage/issues). Include your operating system, the Sage version from **Settings**, and the steps to reproduce. If Sage helps you study, a star helps other students find it.

## License

[MIT](LICENSE)
