# Design

## Context

See `proposal.md` for motivation. `App.svelte` coordinates compact pane visibility, settings focus, and persisted widths. `WorkspaceNav.svelte` exposes session and study controls, with a compact More menu. Existing workspace tests cover session switching and focus. `tokens.css` provides light and dark roles and theme overrides.

The selected `apps/desktop/sage_design_system.md` describes an obsidian studio, ice-blue active accents, dot-grid structure, and Instrument typography. Its front matter says cream and ink, while its body specifies obsidian as the default. Follow its detailed palette and preserve the user's saved theme rather than resetting it. The current dark tokens differ from the document's exact values; assess contrast and existing themes before changing them.

## Goals / Non-Goals

**Goals:**
- Give each existing surface a consistent hierarchy and clear states.
- Make improvements traceable to observed issues and reviewed previews.
- Protect study state, keyboard access, and supported themes.

**Non-Goals:**
- Replace the navigation state model or rewrite the tutor.
- Change storage, telemetry, native title bar, or assessment rules.

## Decisions

1. **Audit before editing.** Inventory actual controls and states across home, sessions, chat, lesson, plan, sources, resources, browser, activities, assessments, and settings. Reproduce issues with evidence and rank by impact. Avoid speculative redesign. A token-only pass is faster but misses flow issues.
2. **Shape and review in stages.** Use Impeccable shape first, then its applicable critique, normalize, polish, and accessibility guidance. Produce PNG previews for the shell and each surface group. Obtain user approval and iterate before rollout of each group. A single full-app rewrite delays feedback and raises regression risk.
3. **Evolve existing components and tokens.** Reuse Svelte state and existing theme mechanisms. Keep the system's typography, spacing, dot language, and semantic color roles, adapting density to the actual desktop window. Do not mechanically impose reference layouts or replace user themes. Check the design system's component references for availability before relying on them.
4. **Verify behavior at boundaries.** Test navigation, state retention, focus, failures, and compact layout using existing focused tests and realistic desktop checks. Capture empty, loading, populated, error, and disabled states where applicable. Preserve current submission and provider flows. Browser preview alone cannot establish native Tauri parity.
5. **Use modern platform guidance during implementation.** Retrieve relevant Modern Web Guidance for each changed UI primitive. Run `npx impeccable detect` and resolve actionable findings, recording any tool limitations.

## Risks / Trade-offs

- [Existing uncommitted edits are extensive] → Treat the current tree as the baseline; inspect diffs and preserve unrelated work.
- [Visual changes obscure actions or erase drafts] → Inventory controls and exercise round trips before and after each stage.
- [Design-system labels conflict with existing workflows] → Keep established product semantics and controls; do not rename concepts in ways that change their meaning.
- [Contrast or layout varies by theme and window size] → Check light, dark, custom themes, keyboard focus, and the configured minimum window size.
- [UI analysis does not prove all runtime paths] → Report untested states and verify representative native desktop workflows.

## Migration Plan

No data migration is planned. Roll out approved surface groups incrementally. Revert only the affected presentation changes if a regression appears, preserving user data and preferences.
