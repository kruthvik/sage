# Sage: open-source AI tutor for students and exam prep

**Sage is a free, open-source AI tutor for Windows, macOS, and Linux. It researches your exam, turns your notes, slides, and past papers into lesson plans and activities, and tracks mastery with rules based on learning research. Only work you do without help counts.**

[Download for Windows, macOS, and Linux](https://github.com/kruthvik/sage/releases) · MIT license · Alpha · Updated December 2026

![A real Sage cram session for an AP Chemistry kinetics test: the student describes the exam, Sage reads the official course framework and drafts a plan, asks about scope, teaches with graphs and a common-mistake callout, asks an exam-style question, and a separate grader marks the answer](docs/screenshots/demo.gif)

*A real AP Chemistry cram session at 4-6x speed, with the waiting cut out.*

## What is Sage?

Sage is a desktop study app. You tell it what you're studying for, attach your notes or past papers, and it plans the lessons, teaches them, quizzes you, and grades the answers. It has seven study modes, a whiteboard, a built-in browser, focus sounds and a timer, and it makes 21 kinds of study material. Your files and progress stay on your computer.

## Study modes

| Mode | What it does |
| --- | --- |
| Learn | Lessons topic by topic at your pace, with reviews days later |
| Cram | Covers only what the exam tests, paced to the time you have, and ends with a mock exam |
| Pretest | A short preread, a test first, then you study only the gaps and test again |
| Drill | Rounds of mixed questions, then your mistakes explained |
| Self-paced | You read your own material. Sage asks about each section and teaches only what you missed |
| Practice | Mixed questions on topics you've already studied |
| Build | No teaching. Sage writes extensions, skills, commands, and themes for the app |

## Plans built from your exam

Before it teaches anything, Sage looks up what the exam covers. It reads official course frameworks, released exam questions, your syllabus, and your past papers, then makes one topic for each kind of task the exam asks for. Topics are tagged by source: your materials, or Sage's inference. If the scope is unclear, Sage asks. You can edit the plan before teaching starts and at any point after.

Cram setup takes seven questions: the subject, the exam format and allowed aids, how well you know it, difficulty, teaching versus practice, your time budget, and how strict mastery should be. The time budget sets the pace. Sage shows time used and time left but won't cut a lesson short.

![The plan Sage drafted for an AP Chemistry kinetics test. It cites the College Board course framework and two released free-response questions. The side panel shows the topics, the exam clock, and what strict mastery requires.](docs/screenshots/exam-plan.webp)

## Lessons and the whiteboard

Each topic starts with the idea in plain words, the rule, a worked example, and the mistake students usually make. Graphs, 3D shapes you can slice, and tables appear in the chat. If you get something wrong twice, Sage tries a different explanation.

Press **Walk me through it** on any reply and Sage turns it into an animated whiteboard: boxes, arrows, formulas, and pictures drawn step by step while Sage reads it aloud. You can pause after each step or scrub back. Whiteboard view does this for every teaching reply.

## Questions like the real exam

Questions can have several parts, and each part gets the right kind of answer field: a number with units, math typed as LaTeX with a live preview, coordinates, a table, a short or long written answer, or a handwriting pad that takes pen pressure. The grader reads your handwriting as an image. Anything in the **Show work** box goes to the grader with your answer, so method counts.

Some practice happens inside the question card. You can drag sliders on a graph, rotate a 3D surface, fill in a journal entry or T-account, walk a decision tree, order steps, match pairs, or sort look-alike ideas.

You rate how sure you are on every answer. In Cram, a wrong answer you were sure of comes back later, and so does a right answer you guessed. Confident mistakes tend to come back on the exam (Butler, Fazio & Marsh, 2011).

Cram ends with an exit check: 5 to 12 questions you haven't seen, in the exam's format, with only the aids the exam allows and no hints until you finish. Then you get a report and a new question on each one you missed.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/study-widget.webp" alt="An inline 3D demo in Sage: a slice through a sphere with sliders for slice height, rotation, and tilt, and a readout of the slice radius and area"></td>
<td width="50%"><img src="docs/screenshots/question-review.webp" alt="A Sage question set review screen: two answered questions with confidence, one not answered, Edit buttons, and Submit all"></td>
</tr>
<tr>
<td>A 3D cross-section demo in the chat</td>
<td>Review a question set before you submit it</td>
</tr>
</table>

## How grading and mastery work

The model that teaches you doesn't grade you. Before you answer, Sage writes down what a full-mark answer needs. A separate grader session, which never sees the lesson chat, scores your answer against that rubric. Another session solves each question before you see it, to catch broken questions and wrong answer keys. Code scores multiple-choice questions. If you used a hint or saw the answer, the attempt still helps you learn but doesn't count toward mastery.

You pick how strict mastery is. On Strict, which Cram uses by default, a topic is mastered after 5 independent answers scoring 90 or more, across 3 kinds of question, including one where you tell look-alike ideas apart, with your last 2 answers right and a 4-question final test you pass 4 out of 4.

In Learn mode, topics come back for review after 1, 3, 7, 14, 30, and 60 days, or on an FSRS schedule for long courses. A topic counts as learned for the long term after you pass 2 delayed reviews, the last one at least 6 days after you first mastered it. Cram skips reviews, since the exam is the deadline.

![The last step of Cram setup: Strict, Normal, or Lenient mastery, and what each one requires](docs/screenshots/cram-setup.webp)

## You stay in control

You can change difficulty and the balance of teaching and practice in Lesson settings at any time. You can skip a topic, test out of one, or tell Sage to go back. **Tell Sage how you learn** is three short forms that shape every lesson. In Settings you can set the level of detail, tone, and kind of examples. Sage also keeps notes on how you learn and the mistakes you make, and builds a teaching guide from them that you can read and edit. Select any text in the chat to ask about it, or open a side chat for a separate question without interrupting the lesson.

## A browser beside the lesson

The side pane is a full browser with tabs, an address bar, search, back and forward, find in page, zoom, bookmarks, history, and a reader view. Your PDFs, Sage's visuals, and activities open there as tabs too. When Sage cites a source, the link opens your file at that page.

Sources can be PDFs, Word documents, PowerPoint files, images, caption files, or plain notes, up to 50 MB each. On Windows, Sage reads scanned pages and photos of notes with OCR. If you paste a YouTube transcript with timestamps, each citation links to that moment in the video.

## Study material on request

Ask for any of these and Sage builds it from your lesson:

| Last-minute review | Practice | Understanding |
| --- | --- | --- |
| Cheat sheet (2-3 pages) | Practice test with mark scheme | Study guide |
| One-page sheet | Interactive practice page | Textbook chapter |
| Formula sheet | Worked examples | Concept map and mind map |
| Flashcards, with Anki (.apkg) export | "My mistakes" review | Comparison chart, decision tree, timeline |
| Summary | Recall drill and brain dump | Slides, FAQ, glossary |

A listening recap reads the topic aloud and pauses for you to answer. You can also save it as audio or video.

## Focus tools

The sidebar has a focus timer with 25/5, 50/10, and 90/20 cycles, and a focus sound player. The sounds are generated in the app, so nothing downloads: brown, pink, and white noise, rain, ocean waves, wind, a fireplace, a thunderstorm, a stream, night crickets, a fan, an airplane cabin, and 40, 10, and 6 Hz binaural beats for headphones. Every 20 minutes an eye-rest card reminds you to look about 20 feet away for 20 seconds. During breaks you can play a few small games. They keep no scores.

## Voice

Sage reads replies aloud with the Kokoro voice model and takes spoken answers with Whisper. Both models download once and then run inside the app, so audio stays on your computer.

## Extending Sage

Sage runs on [Pi](https://www.npmjs.com/package/@earendil-works/pi-coding-agent), so Pi extensions, skills, and packages work in it. You can install packages from the gallery in Settings, or use Build mode and describe what you want.

## Sage vs. a chatbot vs. a flashcard app

| | Sage | General AI chatbot | Flashcard app |
| --- | --- | --- | --- |
| Who runs the session | Sage, from a lesson plan | You, one prompt at a time | You pick the deck |
| Plans from what the exam tests | Yes | If you ask | No |
| Teaches new material | Yes, before testing | If you ask | No |
| Uses your notes and past papers | Yes, with page citations | If you paste them in | Cards you write or import |
| Who grades | A separate grader, against a rubric written first | The model that helped you | You |
| Questions checked before you see them | Yes | No | n/a |
| Hinted answers count as known | No | Not tracked | Not tracked |
| Re-tests confident mistakes | Yes | No | No |
| Answer formats | Units, LaTeX, tables, handwriting, shown work | Text and images | Flip and self-rate |
| Mock exam at the end | Yes | No | No |
| Spaced review | Per topic | No | Per card |
| Price | Free; you pay your model provider | Subscription or free tier | Varies |

## Download and install

| Platform | File | Notes |
| --- | --- | --- |
| Windows 10/11 x64 | `Sage_*_x64-setup.exe` | Unsigned. If SmartScreen warns, select **More info → Run anyway**. |
| macOS, Apple Silicon | `Sage_*_aarch64.dmg` | Not notarized. See the macOS step below. |
| macOS, Intel | `Sage_*_x64.dmg` | Not notarized. See the macOS step below. |
| Linux x64 | `Sage_*_amd64.AppImage` or `.deb` | Built on Ubuntu 22.04. |

Get the files from [Releases](https://github.com/kruthvik/sage/releases). Each release lists SHA-256 checksums. The macOS and Linux builds are new in this alpha and have had less testing than Windows.

1. Download the file for your platform and install it.
   - macOS: drag Sage to Applications and open it. If macOS blocks it, go to **System Settings → Privacy & Security** and select **Open Anyway**.
   - Linux AppImage: run `chmod +x Sage_*.AppImage`, then open the file.
   - Linux deb: run `sudo apt install ./Sage_*_amd64.deb`.
2. Open Sage. Bun and the tutor runtime come with the installer.
3. In **Settings → Accounts**, sign in to a model provider or paste an API key.
4. Pick a model, then choose a mode or type a topic, for example "Teach me why the Moon has phases."

## Privacy and safety

- Study files and chat history live in `~/.sage`. Back up that folder before you test upgrades.
- Provider sign-in is stored in `~/.sage/agent/auth.json`. Sage doesn't read or need a separate Pi install, and the installer ships with no saved sign-in.
- Your model provider receives your prompts and any study material you share in a lesson. Files stay local, but the tutor needs the internet.
- The tutor and any Pi extensions you install can run commands and read files as your user. Install only extensions you trust.
- Desktop builds send [usage reporting](docs/TELEMETRY.md) by default: active study time and the number of completed lessons. Turn it off in **Settings → Privacy**.

## FAQ

### Is Sage free?

Yes. Sage is MIT-licensed and costs nothing. You pay your model provider, or use a subscription you already have.

### Which AI models does Sage use?

Any provider that [Pi](https://www.npmjs.com/package/@earendil-works/pi-coding-agent) supports. Sign in from **Settings → Accounts** or paste an API key.

### How is Sage different from asking ChatGPT to tutor me?

ChatGPT answers what you ask, and the same model that helped you judges your answer. Sage follows a lesson plan, decides what to teach next, has a separate grader mark your answers against a rubric written beforehand, schedules reviews, and keeps your progress between sessions.

### Can Sage help me cram the night before an exam?

Yes. Pick **Cram**, attach the syllabus or past papers, and say how much time you have. Sage teaches what the exam tests and finishes with a mock exam. You can also ask for a practice test or a one-page cheat sheet.

### What subjects does Sage work for?

Anything your model knows, from AP and IB courses to university classes. Math and science get LaTeX input and units, accounting gets journal entries and T-accounts, and language classes get read-aloud in other languages.

### Will Sage do my homework for me?

No. For anything you'll hand in or be graded on, Sage won't write the answer. It works a similar problem with you, explains what the question is asking, and helps you find your own mistakes. If your teacher allows some AI help, tell Sage the rule and it will follow it.

### Does Sage work offline?

No. Your files and history are stored locally, but the tutor calls a model provider online. Focus sounds work offline, and so do read-aloud and speech-to-text once their models have downloaded.

### Does Sage run on Mac and Linux?

Yes. There are builds for macOS (Apple Silicon and Intel) and Linux x64 (AppImage and deb). The terminal version runs anywhere [Bun](https://bun.sh/) runs.

### Can I export flashcards to Anki?

Yes. Ask for flashcards and save the `.apkg` file, then open it to import the deck. The cards arrive new and unscheduled, so Anki handles the schedule.

## Run from source

Install [Bun](https://bun.sh/), then run from the repository root:

```sh
bun install --frozen-lockfile
bun apps/sage/sage.ts
```

For the desktop app, install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform, then:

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
| `apps/cli`, `apps/server`, `packages` | Earlier engine, API, and supporting libraries. The desktop app doesn't start this server. |
| `docs`, `eval`, `outputs` | Design notes, evaluations, and research. Not part of the installer. |

`main` is the current source, and release tags mark downloadable builds. Branches under `archive/` hold older versions and aren't maintained. The [release checklist](docs/RELEASING.md) covers build and publication checks.

## Contributing

Report bugs and request features in [Issues](https://github.com/kruthvik/sage/issues). Include your OS, the Sage version from **Settings**, and steps to reproduce. If Sage helps you study, a star helps other students find it.

## License

[MIT](LICENSE)
