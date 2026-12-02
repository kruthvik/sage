# Design

## Context

See [the proposal](proposal.md#why). `QuestionForm` saves answers under a key derived from the dialog title and partial payload. `store.answer` sends an unacknowledged Pi editor response. The current `/sage-resume` path reconstructs a question from the session branch, but runs it without the original turn's cancellation signal. Compact navigation uses `browser.visible` to mount and unmount the pane.

## Goals / Non-Goals

- Use Pi session history to identify an assessment and Sage's local profile to recover its state. Keep the renderer responsible for editing, not grading.
- Separate attempt identity, the lifetime of a displayed form, and confirmation of submission. Do not extend the generic Pi editor protocol for unrelated dialogs.
- Separate pane visibility from page lifetime. Keep the existing live tab limit and the wide layout.

## Decisions

1. **Carry stable assessment identity in a Sage-owned form payload.** Qualify the original tool call ID with the tutor session ID. Carry the original ID through resume; keep the current RPC input request ID only for addressing that live request. Include a form version or question revision so stale positional answers cannot attach to a changed form. Save responses and confidence under the stable identity. Keep the client payload free of rubrics and answer keys. A content hash alone cannot distinguish two intentional attempts.
2. **Give each active assessment one session-owned lifecycle.** Keep one active or opening form per attempt. Coalesce duplicate restore requests. Use Pi’s cancellable RPC input request with the form payload in its placeholder field. Route only Sage-marked assessment requests to the assessment form. Abort the pending input when its session leaves; do not treat that as explicit cancellation. Capture the originating session and lesson identity for any late host work rather than looking up the current session at completion. Resume the already-issued question without another model check. Route chat to the side-answer path while the form waits, irrespective of punctuation. Give the assessment's cancel action a distinct label from the tutor's general Stop control. Record explicit cancellation before retiring the draft.
3. **Confirm at the tutor, not at the pipe.** Use a narrow Sage-owned submission request/status exchange that includes attempt identity. Persist the accepted answer payload and submission status in the originating profile before acknowledging it. Deduplicate by attempt; a retry after an uncertain result queries or returns the recorded status rather than launching grading again. Until status is known, keep the local draft and show that confirmation is pending. Reconcile unconfirmed drafts when their session reopens. If the receipt write fails after Pi consumes the input response, request a new input for the same assessment identity and restore the retained answers. Retry with the new request ID, never the consumed one. Use the existing graders and mastery logic. Tie grading progress and result application to the accepted submission so a restart or late completion cannot append attempts twice. Clearly distinguish a recorded submission from an unavailable grading result. Do not promise a grade merely because the submission was recorded.
4. **Hide the active pane without destroying it during a compact switch.** Keep Chat and the active page mounted. Reuse the pane action with a visible label that identifies the destination, and keep it reachable when the sidebar preference is off. Preserve that preference outside the compact switch. Pass effective visibility to the native page and hide the child WebView explicitly. Keep focus on the switch or move it to a visible control when its prior target becomes hidden. Retain the existing limits for other live tabs. A drawer adds an overlay and native stacking concerns without improving this path.

```text
[Pending draft] --> [Submit / confirm] --> [Recorded] --> [Existing grading]
       |                    |
       |                    +--> [Rejected / uncertain: retain draft]
       +-----------------------> [Explicit cancel: retire attempt]

Switch session: detach the form, not the attempt.
Switch compact panes: hide the page, do not reload it.
```

## Risks / Trade-offs

- **Late completion or lost confirmation** → Check against the owning session and reconcile recorded status before offering retry. Test with an interrupted transport and a delayed grader.
- **Saved draft storage is unavailable** → Keep edits in memory while the form is open and disclose that restart recovery is unavailable. Never substitute a draft from another attempt.
- **Hidden native content can cover the shell** → Verify hide, show, focus, and input retention in Windows WebView2. A browser fixture only proves the iframe path.

## Migration Plan

Use a new draft key namespace. Do not migrate old text-keyed drafts automatically: their owner cannot be established. Do not delete those entries as part of this change. Ship the desktop and sidecar contract together. On rollback, leave new local records untouched; do not reinterpret them as legacy drafts or regrade recorded submissions.
