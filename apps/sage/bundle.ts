// Build the desktop tutor and Codemode worker. Keep Pi external so its extension loader resolves aliases
// from its installed package, and extensions share the tutor's provider registry.
// Only light minifying: renamed identifiers could break code that checks names.
import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";

const pi = realpathSync(join(dirname(Bun.resolveSync("@earendil-works/pi-coding-agent", import.meta.dir)), ".."));
const minify = { whitespace: true, syntax: true };
for (const [entry, name] of [[join(import.meta.dir, "sage.ts"), "sage.min.js"], [join(pi, "dist/extensions/codemode/worker.js"), "worker.js"]] as const) {
  const external = name === "sage.min.js" ? ["@earendil-works/pi-coding-agent", "@earendil-works/pi-ai", "@earendil-works/pi-ai/*"] : [];
  const r = await Bun.build({ entrypoints: [entry], target: "bun", minify, external, outdir: import.meta.dir, naming: name });
  if (!r.success) { console.error(r.logs.join("\n")); process.exit(1); }
}
