# Sage

Sage is a local-first AI tutor. It builds lesson plans, guides practice, and schedules reviews.

**[Download Sage for Windows x64](https://github.com/kruthvik/sage/releases)** · Alpha

![Sage welcome screen with study modes, an empty session list, and a lesson pane](docs/screenshots/welcome.webp)

## Run Sage

1. Open [Releases](https://github.com/kruthvik/sage/releases). Under **Assets** on the newest alpha, download the Windows x64 `*-setup.exe`.
2. Run the installer. Open **Sage** from the Start menu. The installer includes Bun and the tutor runtime.
3. Open **Settings → Accounts** and sign in to a supported model provider, or enter your own API key.
4. Pick a model. Select **Learn a topic**, or try: “Teach me why the Moon has phases.”

![Sage lesson pane with a sample Moon lesson, four topics, and mastery criteria](docs/screenshots/lesson-plan.webp)

The screenshots show the app’s browser preview with an isolated profile and a sample lesson.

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
