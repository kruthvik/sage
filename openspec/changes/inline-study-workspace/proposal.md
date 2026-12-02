# Proposal

## Why

Sage separates explanations, activities, and assessment work across surfaces. The source browser is also unreliable for regular browsing, and local PDFs have no dedicated reader.

## What Changes

- Redesign the browser as an expandable source reader with dependable navigation, readable tabs, local PDF viewing, and recovery when a site cannot work inside Sage.
- Put interactive explanations and Activity Studio in the current lesson chat. Ship an adjustable 2D plot and a rotatable 3D cross-section demo. Expand widgets over the same chat without resetting their controls.
- Redesign single questions and multi-question assessments around one clear answer action, accurate progress, and review before final submission. Preserve assessment recovery and existing grading rules.

**Approaches considered:**

1. Adopt full A2UI. This offers interoperability but adds a general renderer and protocol before Sage needs them. It still requires custom teaching components.
2. Use a small A2UI-inspired Sage catalog and a separate source reader. This keeps model output compact and gives Sage control of interaction quality. **Recommended.**
3. Keep the browser as a simple launchpad to the OS browser and embed existing activity HTML in chat. This is faster, but leaves PDF reading and reliable widget state unsolved.

**Out of scope:** Full browser parity, embedded sign-in guarantees, arbitrary model scripts in the native chat renderer, a 3D authoring engine, A2UI wire compatibility, grading policy changes, and migration of existing resources into widgets.

## Capabilities

### New Capabilities

- `desktop-source-reader`: Read local PDFs and navigate web references with clear recovery paths.
- `inline-study-widgets`: Demonstrate concepts and create activities inside the current lesson conversation.

### Modified Capabilities

- `desktop-learning-workspace`: Update the question interaction and preserve the distinction between learning, answering, and submitting an assessment.

## Impact

Desktop chat, assessment components, source browser and Tauri integration, plus tutor activity authoring and rendering. Build on `preserve-assessment-work` without replacing its attempt or submission contract. Retain existing navigation behavior from `refine-desktop-ui-navigation`. Treat its native verification and the existing root typecheck errors as separate work.
