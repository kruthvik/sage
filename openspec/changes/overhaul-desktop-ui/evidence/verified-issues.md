# Verified issues

## Pane resizing is unavailable from the keyboard

- Severity: 7/10 for learners who cannot use a pointer.
- Evidence: in the 1280 × 840 browser preview, both `Resize the sidebar` and `Resize the side panel` separators have `tabIndex = -1`. `App.svelte` binds resize to pointer drag and double-click only. No keyboard handler is present on either separator.
- Impact: keyboard-only learners cannot use these resize handles to adjust the reading and navigation space. Pane toggles remain keyboard reachable; this finding does not claim otherwise.
- Proposed direction: add a keyboard-operable resize interaction with an accessible name, current value, bounds, visible focus, and an equivalent reset. Preserve the existing pointer behavior and saved widths. Check the existing compact layout separately, where resize handles are hidden.
- Verification needed: test both handles at normal window sizes with keyboard and pointer; confirm widths persist and remain clamped. Check the chosen interaction against Modern Web Guidance and applicable webview support.

## Observations not classified as defects

- Impeccable flags the verdict's bounce easing as advisory. User impact has not been established.
- At the minimum size, the sign-in action wraps its label. This is a polish opportunity, not a verified high-impact defect.
- The 720 × 520 synthetic activity view had no full-document horizontal overflow. This does not prove all content and states are accessible.
