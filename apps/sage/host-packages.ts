// Pi aliases its own packages only for an extension's entry file. The extension's dependencies (e.g. a TUI kit that
// imports @earendil-works/pi-tui) resolve by walking up folders, past ~/.sage, to whatever copy sits higher up, such
// as an old one in ~/node_modules ("Export named 'renderFakeCursor' not found"). Link Sage's own copies into
// ~/.sage/agent/node_modules: it is above every place Pi puts extensions (npm/, git/, extensions/), and installs never
// prune it.
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { dirname, join } from "node:path";

const HOST = ["pi-coding-agent", "pi-agent-core", "pi-ai", "pi-tui"];

/** The folder of an installed package: walk up from its entry file to the package.json that names it. */
function packageRoot(name: string, from: string): string | undefined {
  let dir: string;
  try { dir = dirname(Bun.resolveSync(name, from)); } catch { return undefined; }
  for (; dir !== dirname(dir); dir = dirname(dir)) {
    try { if (JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).name === name) return dir; } catch { /* keep walking */ }
  }
}

/** Point agentDir/node_modules/<scope>/<pkg> at the packages Sage runs, under Pi's current and old scope names. */
export function linkHostPackages(agentDir: string, from = import.meta.dir) {
  const coding = packageRoot("@earendil-works/pi-coding-agent", from);
  for (const pkg of HOST) {
    // pi-agent-core is Pi's dependency, not Sage's: resolve it from Pi's folder.
    const target = packageRoot(`@earendil-works/${pkg}`, pkg === "pi-agent-core" && coding ? coding : from);
    if (!target) continue;
    for (const scope of ["@earendil-works", "@mariozechner"]) {
      const link = join(agentDir, "node_modules", scope, pkg);
      try {
        if (existsSync(link) && realpathSync(link) === realpathSync(target)) continue;
        if (lstatSync(link, { throwIfNoEntry: false })) rmSync(link, { recursive: true, force: true }); // a junction: removes the link only
        mkdirSync(dirname(link), { recursive: true });
        symlinkSync(target, link, "junction"); // a junction needs no admin rights on Windows
      } catch { /* leave it: the extension may still load, and Sage itself does not need the link */ }
    }
  }
}
