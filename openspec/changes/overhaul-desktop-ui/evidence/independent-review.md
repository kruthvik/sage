# Independent review

A read-only reviewer flagged two potential regressions. Both were checked against the current code and exercised in the browser preview.

- Compact sidebar splitter: at an emulated 900 × 700 viewport, the splitter was not visible. The `max-width: 1000px` rule hides `.handle`; the fixed compact sidebar therefore does not expose a detached resize control.
- Expanded reader exit: switching an expanded synthetic browser tab to Plan reset `browser.active` to `lesson`, cleared `browser.expanded`, and restored the chat. Closing the last expanded tab did the same. The `active` setter in `browser.svelte.ts` clears expansion when the lesson is selected.

These checks used synthetic browser-preview tabs, not a native webview. A focused regression test now covers both state transitions, and `bun run test src/browser.test.ts` passed all 4 tests. No runtime fix was made for either report.
