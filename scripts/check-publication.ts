import { Database } from "bun:sqlite";
import { sagePaths } from "../packages/core/src/paths.ts";

// Read-only checks; never print credential values, chats or learner records.
if (process.argv.includes("--inspect-home")) {
  const paths = sagePaths();
  const filename = paths.db;
  if (await Bun.file(filename).exists()) {
    const db = new Database(filename, { readonly: true });
    try {
      const counts = Object.fromEntries(["object_revision", "event", "model_call_log", "blob_manifest", "source_span", "job"].map(table => [table, db.query(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }]));
      console.log(JSON.stringify({ counts }));
    } finally { db.close(); }
  } else console.log("No local learning database exists.");
} else {
  const args = process.argv.slice(2);
  const tree = args[0] === "--tree" ? args[1] : undefined;
  if (args.length && !(args.length === 2 && tree && !tree.startsWith("-"))) {
    throw new Error("Usage: bun run check:publication [--tree <ref> | --inspect-home]");
  }
  const list = tree ? ["ls-tree", "-r", "--name-only", "-z", tree] : ["diff", "--cached", "--name-only", "--diff-filter=ACMRT", "-z"];
  const result = Bun.spawn(["git", ...list], { stdout: "pipe", stderr: "pipe" });
  const filenames = (await new Response(result.stdout).text()).split("\0").filter(Boolean);
  if (await result.exited || !filenames.length) throw new Error("No Git files available to inspect");
  const findings: string[] = [];
  // Runtime dirs are forbidden at the repo root only; `packages/exports` is source code.
  const forbidden = /^(?:data|backups|exports|prompt\.md)(\/|$)|(^|\/)(?:\.learn|\.sage|\.pi|\.claude|\.codex|\.feynman|\.impeccable|\.obsidian|sessions|study-sessions|logs|node_modules)(\/|$)|(^|\/)(?:auth\.json(?:\..*)?|(?:brain|settings|models-store|keybindings)\.(?:json|md))$|\.(?:(?:sqlite3?|db)(?:-wal|-shm)?|jsonl|log|pfx|p12)$|(^|\/)\.env(?:\.(?!example$).*|$)|outputs\/(?:\.plans|\.drafts|start\.md)|docs\/plans\//i;
  const privateContent = /(?:[a-z]:[\\/]+(?:Users|Projects)[\\/]+[\w.-]+|\/(?:Users|home)\/[\w.-]+\/)|(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{24,}|AKIA[A-Z0-9]{16})|(?:-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----)/;
  for (const filename of filenames) {
    // Only the repository-root blank boilerplate is publishable; home copies remain private.
    if (filename !== "brain.md" && forbidden.test(filename)) findings.push(`${filename}: private/runtime path`);
    // Read the candidate Git object, not a local replacement.
    const child = Bun.spawn(["git", "show", `${tree ?? ""}:${filename}`], { stdout: "pipe", stderr: "pipe" });
    const content = await new Response(child.stdout).text();
    if (await child.exited) throw new Error(`Cannot inspect staged file: ${filename}`);
    if (filename === "brain.md" && new Bun.CryptoHasher("sha256").update(content.replace(/\r\n/g, "\n")).digest("hex") !== "7ee37f7ab5aeed08d051ce53849aecaa2c3cfdbc13bc447ec0a4ce772be5d3b1") findings.push("brain.md: modified boilerplate may contain personal preferences; update the reviewed template hash deliberately");
    if (privateContent.test(content)) findings.push(`${filename}: private path or credential-like content`);
  }
  if (findings.length) throw new Error(`Publication blocked:\n${findings.join("\n")}`);
  console.log(`Publication check passed: ${filenames.length} ${tree ? "snapshot" : "staged"} files; no detected private/runtime paths or credential patterns.`);
}
