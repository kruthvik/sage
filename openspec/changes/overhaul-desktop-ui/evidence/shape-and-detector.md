# Shape and detector baseline

## Confirmed brief

- Audience: learners using Sage to study or prepare for exams. Mode: Operate and Read.
- Primary outcome: make the next study action clear and keep lessons, sources, and resources easy to reach.
- Direction: follow `apps/desktop/sage_design_system.md`; reorganize layout where useful without removing workflows or controls.
- Preserve saved themes, drafts, assessment behavior, privacy choices, and the native title bar.
- Review normal and minimum window sizes, keyboard operation, and applicable empty, loading, error, and active states. Present staged PNG previews for approval.
- The user confirmed this brief and selected clear study flow as the first priority.

## Impeccable baseline

- Ran the installed Impeccable context and shape playbook. The context identifies this as an existing desktop-first Svelte/Tauri product and calls for a final changed-file detector scan.
- Ran the installed Impeccable detector against `apps/desktop/src` with JSON output. It reported one advisory: `bounce-easing` in `components/Verdict.svelte:41` (`cubic-bezier(.2, 1.4, .4, 1)`). This is an automated style observation, not a verified usability defect.
- The initial `npx.cmd` launch of Modern Web Guidance failed due to a Windows path quoting issue. `bunx modern-web-guidance@latest` succeeded. The installed Impeccable launcher also ran successfully.
- The detector is a static scan and does not establish visual quality, functional parity, or accessibility. Inspect rendered screens and test workflows separately.
