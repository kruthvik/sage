# Design

## Context

See [proposal.md](proposal.md) for motivation and [the delta spec](specs/desktop-learning-workspace/spec.md) for acceptance requirements.

`App.svelte` owns the three-pane shell and pane widths. It keeps Chat and the open side pane mounted when Settings is shown. `Chat.svelte` follows streaming content only when the learner is near the bottom. `Dock.svelte` holds some questions behind Start, while `LessonPanel.svelte` already shows the current node and what it still needs. Preserve these behaviors.

The source shows several candidates for a usability check. The active session uses a visual class without an explicit current-state attribute. The side pane clips horizontal tab overflow. Neither observation measures how often learners encounter a problem. Confirm impact in the rendered app before changing placement or layout.

The planning baseline passed 21 desktop tests across six files. `bun run check` reported no errors or warnings. No rendered baseline was collected during planning.

## Goals / Non-Goals

**Goals:**

- Keep the paper-and-ink identity, reading typography, theme choices, and three panes. Improve the hierarchy within them.
- Keep lesson prose easy to scan, the current topic easy to locate, and the next question action easy to distinguish.
- Make preservation verifiable by comparing the same starting state and actions before and after the changes.

**Non-Goals:**

- No new screens, controls, navigation model, commands, shortcuts, tutor states, or progress calculations.
- No new theme, component library, generic UI framework, or redesign of Settings or native window controls.

## Decisions

1. **Refine the existing interface with Impeccable.** Treat the shell as Operate and the lesson body as Read. Work code-first, as Impeccable directs for these surfaces. Keep the source-defined look in `src/styles/tokens.css`; a replacement visual identity or image comp would put established themes at risk.
2. **Use a keep, improve, or unverified record.** Capture the first-run, resumed lesson, held question, and tab overflow states. Review hierarchy, focus, contrast, and reading flow against the same baseline. Keep working features unless evidence shows a problem. Track unrelated defects separately. A detector report alone cannot justify a change.
3. **Prefer local presentation changes.** Use existing labels, tokens, and state to clarify selected, current, and next-action cues. Consider local spacing, text measure, and tab-strip overflow changes. Keep interactions in the existing components. Do not solve layout friction with changes to tab history, question handling, or pane persistence.
4. **Keep existing event and mount boundaries.** Preserve Svelte keyed blocks, handler bindings, draft focus selectors, drag targets, and sandbox or native webview conditions. Layout and markup can change within a pane, but moving controls must preserve keyboard reach and drop behavior. Reparenting panes would add unnecessary state and focus risks.
5. **Use rendered evidence in both hosts.** Use reproducible local lesson data in the Vite preview for comparable captures. Use the Tauri app for OS integrations the preview cannot establish, including webview stacking and window behavior. Do not infer Tauri parity from browser screenshots or jsdom tests.

## Risks / Trade-offs

- Dense panes at 720×520 → Give chat and Lesson and pages priority in the compact layout. Use the existing pane toggle to make room for sessions. Keep all three panes at normal desktop sizes. Check at 720×520, 1280×840, and with narrow saved pane widths.
- Visual and keyboard order can diverge → Walk the focus order with keyboard only. Check focus visibility and existing shortcuts with the composer and answer editor active.
- Theme regressions can hide selection or feedback → Compare the default theme in light and dark modes plus one alternate theme. Verify that meaning does not depend on color alone.
- Live responses and local data can make comparisons unreliable → Use disposable study data and the same lesson content and window settings for both passes. Do not use personal sessions or credentials in evidence.
- Existing Git changes overlap the presentation files → Record the starting worktree state. Preserve those edits. If a hunk cannot be isolated safely, stop and report the overlap.

## Migration Plan

No storage or configuration migration. Ship as a desktop presentation change. To roll back, revert only the isolated presentation change, not the local work that preceded it.
