# Design

## Context

See [proposal.md](proposal.md#why). `BrowserPane` routes local PDFs to a general iframe. `NativePage` overlays a child WebView without feeding navigated URLs or titles back to the app. Existing activity templates already take structured input, but generate HTML. `studio.ts` creates a separate resource conversation. The current multi-question form already owns recoverable drafts and submission confirmation.

## Goals / Non-Goals

**Goals:** Keep teaching, activity authoring, and answers in the lesson. Give reading and browsing their own workspace. Make the initial widget set useful even with no model calls during interaction.

**Non-goals:** No generic browser engine, arbitrary script execution in chat, general-purpose 3D editor, or replacement for the existing assessment protocol.

## Decisions

1. **Isolate the source WebView before adding navigation.** Next to the main app WebView, Tauri hosts child WebViews in the same native window. Scope capabilities to the main WebView label, not the window label. Declare all Sage commands in the application ACL and grant them only to the main WebView. Verify that loading a local origin in a child does not grant desktop permissions. Keep native source commands narrow and target only source WebViews.

2. **Use different renderers for web references, PDFs, and teaching.** Create unprivileged source WebViews in the Rust host. Register Tauri’s new-window callback before navigation. Deny embedded popups and offer their HTTP or HTTPS destination through the main view for an explicit external-browser handoff. Have the host own tab navigation and emit tab-scoped location, title, loading, and failure updates. Use native navigation commands for history rather than reconstructing it from address field edits. Preserve native isolation in expanded view. Keep the intended external URL accessible without waiting for navigation; use the OS browser for unsupported login and popup flows. Use a dedicated local PDF viewer based on PDF.js, loaded on demand, with a worker, selectable text, page navigation, and zoom. Restrict the viewer to explicitly attached or generated files; do not broaden asset access for the entire disk. An iframe cannot reliably expose either PDF controls or web navigation state.
3. **Make the source reader a separate working area, not another lesson window.** Keep it reachable within the existing workspace. Use a readable tab strip, one navigation row, and distinct empty, loading, failed, PDF, and expanded states. At compact widths, an expanded reader gets the space it needs; returning restores the lesson, selected source, reading location, and focus. Do not overlay active chat or dialogs with a remote WebView.
4. **Use a small A2UI-inspired catalog.** Define a versioned discriminated union with stable widget IDs and bounded, validated parameters. Persist widget definitions with lesson messages, rather than rebuilding them from model prose on replay. Render through Sage-owned components. The 2D plot uses built-in function families and bounded controls. The 3D demo uses trusted sphere, cone, or cylinder geometry with rotation and slice controls. These are reusable presets, not generated JavaScript, arbitrary expressions, remote assets, or per-frame RPC. Lazy-load 3D code and pause rendering when hidden. Use a readable numerical or static fallback. Compare representative payload size against the existing HTML route and verify interactions cause zero tutor requests.
5. **Keep one widget state across inline and expanded views.** Bind controls, camera, and selections to the session and widget ID, independent of presentation. Use a dialog for the enlarged widget preview, with Escape, a named close action, and focus return. A descriptor revision has its own identity; do not overwrite a working widget with an invalid revision. Expose Studio creation and revision in the current lesson. Port one structured practice template first and reuse the activity grading path. Keep grading keys on the tutor side. Leave legacy tools and saved artifacts reachable through their current viewing path. Studio creation uses Generate → Activity, which asks the tutor in the same chat. The ported `order` template renders inline from the saved tool arguments. **Ask for a change** answers the waiting activity with a change request that is never graded. The earlier version stays in the chat and can still be arranged; only the newest waiting version can submit.
6. **Keep the existing assessment state and change the interaction.** Present clear question text and a dominant answer action; reveal scratch work, attachments, and formatting only where supported. Use native radio buttons and checkboxes with clear labels. For a set, show a numbered navigator with text states, one active question, and a review screen. Count required gaps individually before marking an item answered. Reuse the attempt-scoped draft and confirmation flow, including help without cancellation and no early grading. Give the assessment enough vertical space at 720 × 520; keep the composer secondary and test real focus and overflow rather than relying on viewport width alone.

## Risks / Trade-offs

- **Embedded sites still differ from a full browser** → Test redirects, ordinary links, popup handoff, TLS/load failures, and history in Windows WebView2. Do not weaken browser protections to make a site work.
- **Renderer workload grows in a long lesson** → Bound input size, render only needed PDF pages, and suspend off-screen 3D work.
- **Model output is unsupported or incorrect** → Reject unsupported data, use deterministic demo math, and preserve the teaching text. No on-the-fly code runs in the main WebView.
- **Concurrent OpenSpec changes touch the same UI** → Build on `preserve-assessment-work` and preserve compact pane and Settings behavior. Test rather than reimplement those contracts.

## Migration Plan

Keep existing saved resources and activity pages readable. New widgets use a versioned record that older builds can ignore while retaining lesson text. Do not migrate drafts, rewrite old sessions, or require a new model provider.

## References

- [Google A2UI catalog guide](https://a2ui.org/guides/defining-a-catalog/)
- [Google AI Mode learning tools](https://blog.google/products-and-platforms/products/search/back-to-school-study-tools/)
- [ChatGPT Intelligent UI](https://help.openai.com/en/articles/20001598-intelligent-ui-in-chatgpt)
