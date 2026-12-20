# Proposal

## Why

Sage's desktop workspace has many interconnected study surfaces. A broad visual overhaul without a flow audit could hide existing controls or lose learner work.

## What Changes

- Audit the desktop workspace against `apps/desktop/sage_design_system.md`, the existing workspace specification, and real study flows. Record verified issues and their impact before changing the interface.
- Improve hierarchy, navigation, spacing, states, and consistency across the desktop app. Use Impeccable shape and focused critique and polish passes.
- Preserve all existing study, browser, resource, sidebar, settings, theme, and accessibility behavior. Keep the native window title bar unchanged.
- Review PNG previews in stages before rollout. Verify compact and normal windows, keyboard use, and existing workflows.

### Approaches considered

1. **Audit and staged overhaul (recommended):** Review all surfaces, prioritize verified issues, and improve coherent groups after visual approval. This offers broad coverage with controlled regression risk.
2. **Token-only refresh:** Correct colors and typography first. It is smaller, but cannot resolve navigation or state problems.
3. **Full shell replacement:** Rebuild navigation and panels together. It can produce a unified layout, but carries greater risk to existing workflows and work in progress.

### Out of scope

New study methods, tutoring or grading changes, data migrations, telemetry changes, and removal of existing features. Do not replace saved themes or alter native window controls.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-learning-workspace`: Extend workspace consistency, access, and state-preservation requirements across existing desktop surfaces.

## Impact

Desktop Svelte components, shared styles, and focused tests may change. Preserve the existing Tauri and tutor interfaces unless a separately approved change requires them. Existing uncommitted changes must remain intact.
