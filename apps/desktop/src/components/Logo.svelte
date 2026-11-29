<script lang="ts">
  // Sage's leaf (src-tauri/icons/source.svg) as a Bauhaus print mark: an ink tile, a paper leaf and a small sun.
  // It draws in theme tokens, so it follows the theme.
  let { size = 24 }: { size?: number } = $props();
</script>

<svg class="logo" viewBox="0 0 512 512" width={size} height={size} aria-hidden="true">
  <rect width="512" height="512" rx="72" fill="var(--ink)" />
  <circle cx="388" cy="124" r="62" fill="var(--sun)" />
  <path d="M256 104c-86 40-132 112-132 196 0 50 26 92 68 108 10-78 42-144 96-196-44 58-66 122-70 200 14 4 24 4 38 4 96 0 152-88 128-196-12-54-56-96-128-116z" fill="var(--paper)" />
</svg>

<style>
  .logo { flex: none; vertical-align: middle; }
</style>
