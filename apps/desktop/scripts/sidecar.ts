// Builds what the installer ships beside Sage.exe (run by `bun run tauri build` through beforeBuildCommand):
// - src-tauri/binaries/bun-<target>.exe: this Bun. Tauri installs it as bun.exe.
// - src-tauri/sidecar/tutor.tgz: the tutor's source (apps/sage) with its own bun.lock and node_modules (Pi and the rest),
//   and stamp.txt beside it.
// On start, the app unpacks tutor.tgz to ~/.sage/runtime and runs it there with bun.exe (lib.rs). That copy is writable, so
// `sage update` updates Pi in place (bun add, start check, rollback), the same as in the repo.
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const desktop = join(import.meta.dir, "..");
const tauri = join(desktop, "src-tauri");
const sage = join(desktop, "../sage");
const fail = (msg: string): never => { throw new Error(`sidecar: ${msg}`); };
const sh = (cmd: string[], cwd: string, env: Record<string, string> = {}) => {
  const r = Bun.spawnSync(cmd, { cwd, env: { ...process.env, ...env } });
  return { ok: r.exitCode === 0, out: `${r.stdout}${r.stderr}` };
};

/** Deletes files Bun never runs from the shipped packages: source maps, type files, @types, other packages' docs and
 *  Pi's doc screenshots. Pi's own types and docs stay, for /build. The smoke runs below run on the pruned tree.
 *  Returns the MB removed. */
function prune(modules: string) {
  let bytes = 0;
  for (const rel of new Bun.Glob("**/*.{map,d.ts,d.mts,d.cts,md,markdown,png,scss}").scanSync({ cwd: modules, dot: true })) {
    const path = rel.replace(/\\/g, "/");
    // Pi keeps its types and docs (for /build) and the images its TUI loads from dist/.
    if (path.startsWith("@earendil-works/") && (/\.(d\.[mc]?ts|md)$/.test(path) || path.includes("/dist/"))) continue;
    if (/(^|\/)(licen[cs]e|copying|notice)[^/]*$/i.test(path)) continue; // licenses ship with the code
    const file = join(modules, rel);
    bytes += Bun.file(file).size; rmSync(file);
  }
  const types = join(modules, "@types");
  if (existsSync(types)) {
    for (const rel of new Bun.Glob("**/*").scanSync({ cwd: types, dot: true })) bytes += Bun.file(join(types, rel)).size;
    rmSync(types, { recursive: true, force: true });
  }
  return Math.round(bytes / 1048576);
}

const target = Bun.spawnSync(["rustc", "-vV"]).stdout.toString().match(/host: (\S+)/)?.[1] ?? fail("rustc not found: install Rust to build the app");
const bunOut = join(tauri, "binaries", `bun-${target}${process.platform === "win32" ? ".exe" : ""}`);
mkdirSync(dirname(bunOut), { recursive: true });
cpSync(process.execPath, bunOut);

// Install outside the repo, so Bun does not treat the folder as part of this workspace.
const stage = mkdtempSync(join(tmpdir(), "sage-tutor-"));
try {
  // Copy only release inputs. A local .json or .md file must not enter the installer.
  const source = [
    "accounts.ts", "activities.ts", "answer-fields.ts", "board.ts", "brain-template.md", "builder.ts", "bundle.ts", "context.ts", "cram.ts", "expr.ts", "forms.ts", "graph.ts", "resource-kinds.ts", "poster.ts", "poster-sample.ts", "resource-prompts.ts",
    "anki.ts", "host-packages.ts", "images.ts", "learner.ts", "lesson.ts", "mastery.ts", "package.json", "page-kit.ts", "prompts.ts", "resources.ts", "sage.ts", "sources.ts",
    "side-chat.ts", "practice.ts", "studio.ts", "study-widgets.ts", "widget-practice.ts", "board-icons.ts", "templates.ts", "title.ts", "tools.ts", "tutor.md",
  ];
  for (const f of source) cpSync(join(sage, f), join(stage, f));
  cpSync(join(import.meta.dir, "tutor.bun.lock"), join(stage, "bun.lock"));
  console.log("sidecar: installing the tutor's locked packages");
  const install = sh([process.execPath, "install", "--frozen-lockfile"], stage);
  if (!install.ok || !existsSync(join(stage, "node_modules/@earendil-works/pi-coding-agent"))) fail(`bun install failed:\n${install.out}`);
  console.log(`sidecar: removed ${prune(join(stage, "node_modules"))} MB of source maps and type files`);

  const smokeHome = join(stage, ".smoke-home");
  const smokeEnv = { SAGE_HOME: smokeHome, PI_OFFLINE: "1", PI_CODING_AGENT_DIR: join(smokeHome, "agent") };
  for (const [label, cmd] of [["source", ["sage.ts"]], ["bundle", ["sage.min.js"]]] as const) {
    if (label === "bundle") {
      const bundled = sh([process.execPath, "bundle.ts"], stage);
      if (!bundled.ok) fail(`bundle.ts failed:\n${bundled.out}`);
    }
    const r = sh([process.execPath, ...cmd, "--smoke"], stage, smokeEnv);
    if (!r.ok || !r.out.startsWith("ok")) fail(`the tutor (${label}) did not start:\n${r.out}`);
  }
  for (const f of [".smoke-home", "sage.min.js", "worker.js"]) rmSync(join(stage, f), { recursive: true, force: true });
  writeFileSync(join(stage, "stamp.txt"), String(Date.now())); // a new build: the app refreshes ~/.sage/runtime

  // One archive, not 7000 small files: the installer is smaller and faster, and the app unpacks it once into
  // ~/.sage/runtime (lib.rs sync_runtime), so the install folder holds no second copy of the packages.
  const out = join(tauri, "sidecar");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  // Windows' own tar (bsdtar), the one the app unpacks with; Git's GNU tar misreads "C:\" paths.
  const tarExe = process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
  const tar = sh([tarExe, "-czf", join(out, "tutor.tgz"), "-C", stage, "."], stage);
  if (!tar.ok) fail(`tar failed:\n${tar.out}`);
  cpSync(join(stage, "stamp.txt"), join(out, "stamp.txt"));
  console.log(`sidecar: tutor.tgz is ${Math.round(Bun.file(join(out, "tutor.tgz")).size / 1048576)} MB`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
console.log(`sidecar: ok (bun ${Bun.version}, tutor with Pi, smoke runs passed)`);
