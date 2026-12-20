<script lang="ts">
  // A math answer typed like Desmos: x^2 becomes x², / makes a fraction, sqrt a root, as you type (MathLive).
  // The value stays LaTeX, so grading reads it as before. MathLive loads only when a math question opens.
  import "mathlive/fonts.css"; // bundled fonts: works offline
  import { untrack } from "svelte";
  // No fallback: a new answer binds an empty slot (undefined), which Svelte refuses when the prop has a default.
  let { value = $bindable(), labelledby }: { value?: string; labelledby: string } = $props();
  let host: HTMLDivElement;

  $effect(() => {
    let field: (HTMLElement & { value: string }) | undefined, dead = false;
    void import("mathlive").then(({ MathfieldElement }) => {
      if (dead) return;
      MathfieldElement.fontsDirectory = null; // the fonts come from fonts.css above
      MathfieldElement.soundsDirectory = null;
      const mf = new MathfieldElement();
      mf.setAttribute("aria-labelledby", labelledby);
      mf.setAttribute("math-virtual-keyboard-policy", "manual");
      mf.setAttribute("smart-fence", "");
      host.append(mf); field = mf; // MathLive needs the field on the page before its value or menu are set
      mf.menuItems = [];
      mf.value = untrack(() => value) ?? "";
      mf.addEventListener("input", () => (value = mf.value));
    });
    return () => { dead = true; field?.remove(); };
  });
</script>

<div class="math" bind:this={host}></div>

<style>
  .math { flex: 1; min-width: 12rem; }
  .math :global(math-field) {
    display: block; width: 100%; min-height: 2.6rem; padding: .35rem .7rem; font-size: 1.2rem;
    border: 1px solid var(--line); border-radius: var(--r); background: var(--paper, var(--surface)); color: var(--ink);
    --caret-color: var(--accent); --selection-background-color: var(--accent-soft); --selection-color: var(--ink);
    --contains-highlight-background-color: color-mix(in srgb, var(--accent) 10%, transparent); --placeholder-color: var(--muted);
    transition: border-color .15s, box-shadow .15s;
  }
  .math :global(math-field:focus-within) { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent); }
  .math :global(math-field::part(virtual-keyboard-toggle)), .math :global(math-field::part(menu-toggle)) { display: none; }
</style>
