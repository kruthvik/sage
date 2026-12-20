<script lang="ts">
  // Pi's package gallery (pi.dev/packages) lists npm packages with the "pi-package" keyword. This searches the same list
  // on npm and installs with `sage pi install` (the Bun inside the app, so no Node or npm is needed).
  import { onMount } from "svelte";
  import { store } from "../lib/store.svelte.ts";
  import { sageCli } from "../lib/os.ts";
  import { isTauri } from "../lib/pi.ts";

  type Pkg = { name: string; description: string; version: string; weekly: number; link: string };
  let q = $state(""), results = $state<Pkg[]>([]), loading = $state(false), error = $state(""), busy = $state(""), log = $state("");
  let installed = $state<string[]>([]);

  async function search() {
    loading = true; error = "";
    try {
      const text = encodeURIComponent(`keywords:pi-package ${q}`.trim());
      const res = await fetch(`https://registry.npmjs.org/-/v1/search?text=${text}&size=30`, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`npm answered ${res.status}`);
      const body = await res.json() as { objects: { package: { name: string; description?: string; version: string; links?: { npm?: string } }; downloads?: { weekly?: number } }[] };
      results = body.objects.map(o => ({ name: o.package.name, description: o.package.description ?? "", version: o.package.version,
        weekly: o.downloads?.weekly ?? 0, link: o.package.links?.npm ?? `https://www.npmjs.com/package/${o.package.name}` }));
    } catch (e) { error = `Could not reach the package list (${(e as Error).message}).`; }
    loading = false;
  }

  /** Names from `pi list`, e.g. "  npm:pi-web-access@0.44.0" → "pi-web-access". */
  async function refreshInstalled() {
    if (!isTauri()) return;
    const r = await sageCli(["pi", "list"]);
    if (!r) return;
    installed = [...r.output.matchAll(/^\s+npm:(\S+)/gm)].map(m => { const s = m[1]!, at = s.lastIndexOf("@"); return at > 0 ? s.slice(0, at) : s; });
  }

  async function act(kind: "install" | "remove", name: string) {
    if (!confirm(`${kind === "install" ? "Install" : "Remove"} ${name}?${kind === "install" ? " It runs with your permissions." : ""} Sage restarts afterwards${store.busy ? ", which stops the current reply" : ""}.`)) return;
    busy = name; log = "";
    const r = await sageCli(["pi", kind, `npm:${name}`]);
    busy = "";
    if (!r) { log = "Could not run the command. Wait until Sage is ready, then try again."; return; }
    if (!r.ok) { log = r.output.trim() || `Could not ${kind} ${name}.`; return; }
    await refreshInstalled();
    store.toast(`${kind === "install" ? "Installed" : "Removed"} ${name}. Restarting Sage to load the change…`);
    await store.pi.restart();
  }

  const fmt = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n);
  onMount(() => { void search(); void refreshInstalled(); });
</script>

<form class="row" aria-label="Search Pi packages" onsubmit={e => { e.preventDefault(); void search(); }}>
  <input bind:value={q} placeholder="Search Pi packages: web search, MCP, voice, themes…" aria-label="Search Pi packages" style="flex:1" />
  <button disabled={loading}>Search packages</button>
</form>
<p class="tiny muted">From <a href="https://pi.dev/packages" target="_blank" rel="noreferrer">Pi's package gallery</a>, most used first. Packages run with your user's permissions: open a package's page to check it before you install it.</p>
{#if !isTauri()}<p class="tiny muted">Open the desktop app to install packages.</p>{/if}
{#if loading}<p class="small muted" role="status">Searching packages…</p>{/if}
{#if error}<p class="small err" role="alert">{error}</p>{/if}
{#if log}<pre class="tiny log">{log}</pre>{/if}
<ul class="hub" aria-busy={loading}>
  {#each results as p (p.name)}
    {@const has = installed.includes(p.name)}
    <li>
      <div class="meta">
        <a class="name" href={p.link} target="_blank" rel="noreferrer">{p.name}</a>
        <span class="tiny muted">v{p.version} · {fmt(p.weekly)}/week</span>
        {#if has}<span class="tag">Installed</span>{/if}
        <p class="small muted desc">{p.description || "No description."}</p>
      </div>
      {#if has}
        <button class="small danger" disabled={!!busy} onclick={() => act("remove", p.name)}>{busy === p.name ? "Removing…" : "Remove"}</button>
      {:else}
        <button class="small" disabled={!!busy || !isTauri()} title={isTauri() ? "" : "Installing needs the desktop app"} onclick={() => act("install", p.name)}>{busy === p.name ? "Installing…" : "Install"}</button>
      {/if}
    </li>
  {:else}
    {#if !loading && !error}<li class="small muted">No packages found.</li>{/if}
  {/each}
</ul>

<style>
  .hub { list-style: none; margin: 0; padding: 0; display: grid; gap: .4rem; max-height: 28rem; overflow-y: auto; }
  .hub li { display: flex; align-items: flex-start; gap: .75rem; padding: .6rem .7rem; border: 1px solid var(--line); border-radius: var(--r); background: var(--surface); }
  .meta { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: .2rem .6rem; }
  .name { font-weight: 600; color: var(--ink); overflow-wrap: anywhere; }
  form input { min-width: 0; }
  .desc { flex-basis: 100%; margin: 0; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
  .err { color: var(--block); }
  .log { background: var(--paper); border: 1px solid var(--line); border-radius: var(--r); padding: .5rem; max-height: 10rem; overflow: auto; white-space: pre-wrap; }
</style>
