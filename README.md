# Sage: the open-source AI tutor built for students and exam prep

**Sage is a free, open-source AI tutor for Windows, macOS, and Linux. It researches your exam, turns your notes, slides, and past papers into dedicated lesson plans and activities, and uses an advanced mastery system built on learning research to make sure you understand. Only work you do without help counts toward mastery.**

[Download for Windows, macOS, and Linux](https://github.com/kruthvik/sage/releases) · MIT license · Alpha · Updated December 2026

![A real Sage cram session for an AP Chemistry kinetics test: the student describes the exam, Sage reads the official course framework and drafts a plan, asks about scope, teaches with graphs and a common-mistake callout, asks an exam-style question, and a separate grader marks the answer](docs/screenshots/demo.gif)

*A real, unedited AP Chemistry cram session, sped up. Only the waiting is cut.*

## What is Sage?

Sage is a desktop study app built for students. It works like a private tutor who knows your exam. Tell it what the test covers and attach your notes or past papers. Sage researches the exam, builds a plan around what the exam makes you do, teaches each topic, and tests you until you can do it alone. Your files and progress stay on your computer.

Sage is for two kinds of students:

- **Students with an exam soon.** Cram mode studies the real exam's tasks and difficulty, then ends with a mock exit check.
- **Students learning for the long term.** Learn mode teaches at your pace and brings topics back days later so you keep them.

## What makes Sage different

Most AI study tools are a chatbot or a flashcard deck. Sage is a full teaching system. Every part below exists to answer one question honestly: *can you do this on the exam, without help?*

### 1. It studies your exam before it teaches you

Sage reads what the exam tests before it plans. It uses official course frameworks, released exam questions, your syllabus, and your past papers. Each topic in the plan comes from a task the exam asks you to do. Sage marks which topics came from your materials and which it inferred. When the scope is unclear, it asks you instead of guessing. You review and edit the plan before any teaching starts.

![The plan Sage drafted for an AP Chemistry kinetics test: it cites the College Board course framework and two released free-response questions, and the side panel shows the topics, the exam clock, and what strict mastery needs](docs/screenshots/exam-plan.webp)

### 2. It teaches first, then tests

Each topic starts with a real lesson: the idea in plain words, the rule, a worked example, and the common mistake students make. Visuals appear in the chat: live graphs, 3D shapes you can slice, and a narrated whiteboard. If you miss twice, Sage changes its approach instead of repeating the same explanation.

### 3. Grading you can trust

A chatbot that helps you and then grades you is marking its own work. Sage splits these jobs:

- **The rubric comes first.** Sage commits to what a full-mark answer needs *before* you answer.
- **A separate grader marks your work.** It runs in its own session and never sees the lesson chat.
- **A checker solves every question first.** It confirms there is exactly one right option or a correct key, so you never get a broken question.
- **Multiple-choice is scored by code**, not by a model.
- **Help does not count.** An answer you gave after a hint or a shown answer helps you learn, but it never counts toward mastery.

### 4. Mastery means something

You choose how strict mastery is. On **Strict**, the setting for exams, a topic counts as mastered only after all of these:

- 5 independent correct answers, each scoring 90 or more
- 3 different kinds of question
- one question that asks you to tell look-alike ideas apart
- your last 2 answers right
- a 4-question final test, all 4 right

![The last step of Cram setup: choose Strict, Normal, or Lenient mastery, with what each one requires](docs/screenshots/cram-setup.webp)

### 5. It catches overconfidence

Rate how sure you are on every answer. In Cram, answers you were sure of but got wrong come back later, because confident errors tend to come back on the exam (Butler, Fazio & Marsh, 2011). Answers you got right but guessed also come back, so a lucky guess does not count as knowledge.

### 6. A mock exam before the real one

Cram ends with an **exit check**: 5 to 12 questions you have never seen, in the real exam's format and difficulty. It allows only the aids the exam allows, and it gives no hints until you finish. You get a report, plus a fresh question on each item you missed.

### 7. Answer the way the exam makes you answer

Each part of a question has its own answer field:

- numbers with units
- math typed as LaTeX with a live preview
- coordinates and tables
- short and long written answers
- a handwriting pad with pen pressure, which the grader reads as an image

A "show work" box sends your working to the grader too, so method marks count.

### 8. Reviews that make it stick

In Learn mode, topics come back on a schedule: after 1, 3, 7, 14, 30, and 60 days, or with FSRS for long courses. A topic reaches long-term mastery only after 2 delayed reviews pass, the last one at least 6 days after you first mastered it. Cram skips reviews, so no review falls after your exam.

## Study modes

| Mode | What it does |
| --- | --- |
| **Learn** | Lessons topic by topic, at your pace, with reviews later |
| **Cram** | Only what the exam tests, against a time budget, ending with an exit check |
| **Pretest** | A short preread, a test first, then study only the gaps and test again |
| **Drill** | Rounds of mixed questions, then your mistakes explained |
| **Self-paced** | You read your own material; Sage asks targeted questions on each section and teaches only what you miss |
| **Practice** | Mixed questions on what you studied |
| **Build** | No teaching: Sage makes extensions, skills, commands, and themes for the app |

## How does Sage work?

Sage takes each topic through five steps:

1. **Plan.** Sage breaks your goal into ordered topics. You can edit the plan before the lesson starts.
2. **Teach.** Each topic starts with the idea in plain words, the rules, and worked examples. If it does not click, Sage explains it another way.
3. **Practice.** Questions change form and difficulty. Earlier topics come back mixed in.
4. **Test.** Sage writes the rubric before you answer, and a separate model grades your work. Answers you gave after a hint do not count toward mastery.
5. **Review.** Topics return days later. A correct answer at a later review is the evidence that you remember them.

![Sage lesson pane with a sample Moon lesson, four topics, and mastery criteria](docs/screenshots/lesson-plan.webp)

## More features

**Learn from your own material.** Attach PDFs, Word documents, PowerPoint slides, images, caption files, or plain notes, up to 50 MB each. Sage uses their terms, methods, and exam format. It cites the exact page or passage, and the source opens at that page in the side pane. On Windows, Sage reads scanned pages and photos of notes with OCR. Paste a YouTube transcript and each citation links to that moment in the video.

**A cram clock that never cuts you off.** Give Cram a time budget. Sage paces the plan and shows time used and time left, but it never cuts a lesson short.

**Question sets you can review.** Answer one question at a time, check everything on a review screen, and submit once. If you close the app, your draft stays.

**Practice you can touch.** Activities run inside the question card. Drag sliders on a graph, rotate a 3D surface, fill in a journal entry or T-account, walk a decision tree, put steps in order, match pairs, or sort look-alike ideas side by side.

**See the whole topic.** A concept map shows every topic and idea with a mastery estimate, so you can see your weak spots.

**Make study material on request.** Sage makes 21 kinds of resources from your lesson:

| For the night before | For practice | For understanding |
| --- | --- | --- |
| Cheat sheet (2-3 pages) | Practice test with mark scheme | Study guide |
| One-page sheet | Interactive practice page | Textbook chapter |
| Formula sheet | Worked examples | Concept map and mind map |
| Flashcards, with Anki (.apkg) export | "My mistakes" review | Comparison chart, decision tree, timeline |

**Listen and speak on your own computer.** Sage reads lessons aloud with the Kokoro voice model. You can answer by voice with Whisper speech-to-text. Both models run in the app, so your audio does not leave your computer. A listening recap reads the topic to you and pauses for you to answer.

**Ask on the side.** A side chat answers questions about the lesson or a selected passage. The lesson keeps its place.

**Study for longer without burning out.** A focus timer (25/5, 50/10, or 90/20), a 20-20-20 eye-rest reminder, and short break games are built in. The games keep no scores or streaks, so a break stays a break.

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
| Plans from what the exam tests | Yes: frameworks, released questions, your past papers | Only if you ask | No |
| Teaches new material | Yes, before it tests | Yes, if you ask | No |
| Uses your notes and past papers | Yes, with page citations | Per chat, if you paste them | Only cards you write or import |
| Grading | Separate grader, rubric written first | The same model that helped you | You grade yourself |
| Questions checked before you see them | Yes, solved by a checker | No | Not applicable |
| Hinted answers count as known | No | Not tracked | Not tracked |
| Tracks confidence and re-tests confident errors | Yes | No | No |
| Answer formats | Units, LaTeX math, tables, handwriting, show work | Text and images | Flip and self-rate |
| Mock exam at the end | Yes, unseen questions in the exam format | No | No |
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

### What subjects does Sage work for?

Any subject your model knows, from AP and IB courses to university classes. Sage has extra tools for subjects with special answer formats: LaTeX math and units for math and science, journal entries and T-accounts for accounting, and read-aloud in other languages for language classes.

### Will Sage do my homework for me?

No. For work you will hand in or be graded on, Sage does not write the answer. It teaches with a parallel problem, explains what the question asks, and helps you find your own mistake. If your teacher allows AI help, tell Sage how, and it follows that rule.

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
