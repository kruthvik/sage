# Proposal

## Why

Learners need to find their current lesson, read it, and answer the next question without hunting through the desktop interface. Improve those paths without changing what Sage teaches, how it grades, or how learners control a session.

## What Changes

- Use Impeccable to review the core journey for both Learn and Cram. Record what to keep, what to improve, and what the evidence does not confirm.
- Improve how learners identify the active session, find the current topic, read lesson content, and distinguish the next action from secondary controls.
- Keep the three-pane layout and the existing visual identity. Move an existing control only within its pane and only when the baseline shows a reason.
- Keep current tabs and actions reachable with long content and at supported desktop window sizes.
- Verify the same workflows before and after the change. Smoke-check adjacent features without redesigning them.

## Capabilities

### New Capabilities

- `desktop-learning-workspace`: Presentation and access requirements for session navigation, lesson reading, answering, and the lesson and pages pane. This records requirements for an existing workspace. It does not add a new workflow.

### Modified Capabilities

None. The OpenSpec inventory has no existing capability for this workspace.

## Impact

The expected changes are limited to presentation in `apps/desktop/src` and focused presentation tests if needed. No changes to tutor behavior, grading, mastery, persisted data, commands, RPC, Tauri permissions, dependencies, or product identity. Settings, Pi controls, whiteboard, and read-aloud are regression checks, not redesign targets.
