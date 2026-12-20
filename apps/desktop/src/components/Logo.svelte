<script lang="ts">
  // The app mark takes the theme's accent colour (or your own), like the dot that marks the open session.
  // The colours are set in CSS: an SVG fill="var(…)" attribute does not read CSS variables.
  let { size = 24 }: { size?: number } = $props();
</script>

<svg class="logo" viewBox="0 0 512 512" width={size} height={size} aria-hidden="true">
  <rect class="bg" width="512" height="512" rx="72" />
  <circle class="fg" cx="388" cy="124" r="62" />
  <path class="fg" d="M256 104c-86 40-132 112-132 196 0 50 26 92 68 108 10-78 42-144 96-196-44 58-66 122-70 200 14 4 24 4 38 4 96 0 152-88 128-196-12-54-56-96-128-116z" />
</svg>

<style>
  .logo { flex: none; vertical-align: middle; }
  .bg { fill: var(--accent, #38bdf8); transition: fill .24s ease-out; }
  .fg { fill: var(--on-accent, #fff); transition: fill .24s ease-out; }
</style>
