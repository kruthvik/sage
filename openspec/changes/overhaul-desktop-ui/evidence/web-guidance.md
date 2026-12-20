# Modern Web Guidance

Retrieved `navbar`, `accessibility`, `tabs`, `responsive-design`, `dialog`, `color`, and `motion`. Search for a dedicated keyboard splitter guide returned no matching guide; use the general accessibility guidance and verify the separator's interaction separately.

- Preserve keyboard access, logical focus order, visible focus, semantic names, and state information. A pointer gesture must have a keyboard alternative.
- Keep text contrast at least 4.5:1, and applicable controls and focus indicators at least 3:1. Do not convey state through color alone. Check Windows forced colors, where shadows and gradients may disappear.
- Keep important content and controls reachable at the configured 720 × 520 minimum. Use local overflow for wide content rather than forcing full-page horizontal scrolling.
- Preserve user-selected themes and respect reduced motion. Do not leave content hidden when motion is disabled.
- Existing native dialogs can use `showModal()` and its built-in focus behavior. Newer `closedby`, declarative invoker commands, and popover features have support limits; do not assume a Tauri WebView version without checking it. Keep working fallbacks when a changed interaction needs them.
- Re-run targeted guidance searches when later surface groups identify different primitives. The retrieved guidance does not prove the implementation is accessible.

The first parallel `bunx` retrieval encountered a cache `EBUSY` error. A sequential retry succeeded.
