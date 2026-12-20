# Windows alpha release checklist

Run **Actions → Desktop alpha installers** on `main` or the release commit. The Windows job tests the source, builds the NSIS installer, and smoke-tests the installed tutor. The macOS (arm64, x64) and Linux (AppImage, deb) jobs build their bundles. Each job uploads its installers with SHA-256 checksums. The workflow does not publish a release. macOS builds are ad-hoc signed, not notarized: users allow Sage once in **System Settings → Privacy & Security**.

For a manual build, use a clean checkout on Windows x64. Do not use an environment with personal files, provider credentials, or Pi sessions.

## Check the source

From the repository root:

```sh
bun install --frozen-lockfile
bun run check:publication --tree HEAD
bun run typecheck
bun test
cd apps/desktop
bun run check
bun run test
cargo check --manifest-path src-tauri/Cargo.toml --locked
```

Run `bun run check:publication` from the root to check staged changes before a commit. The check detects known patterns. It does not verify Git author metadata, older commits, images, arbitrary secrets, or binaries.

Review all files in the candidate snapshot. Review the names, email addresses, and contents of any commits that the push would expose. Do not publish local prompts, sessions, credentials, logs, or development artifacts. Existing public branches and tags stay public even if the next release uses a clean branch.

## Build and test the installer

From `apps/desktop`:

```sh
bun run tauri build --ci --no-sign --bundles nsis -- --locked
```

Find the installer under `apps/desktop/src-tauri/target/release/bundle/nsis/`. The sidecar build copies only the tutor files listed in `apps/desktop/scripts/sidecar.ts`. It installs from `apps/desktop/scripts/tutor.bun.lock` in a temporary folder. When tutor dependencies change, regenerate that lockfile with `bun install --lockfile-only` beside a standalone copy of `apps/sage/package.json`.

Inspect the bundled files before upload. Install on a fresh Windows x64 machine without Bun or Pi. Verify that Sage opens, starts the tutor, and creates an empty session list. Test sign-in, one tutoring exchange, restart, and uninstall with a disposable account. Disclose any signing or SmartScreen limits.

## Publish

Create a draft GitHub Release from the vetted commit. Use an alpha tag such as `v0.4.0-alpha.1`. Attach only the installers the workflow built and their SHA-256 checksums. Mark the release as a pre-release. In the release notes, state the supported platform and known limits.

After publication, open **Releases** without signing in. Check that the installer is visible under **Assets**. Download it and compare its SHA-256 checksum with the published checksum.
