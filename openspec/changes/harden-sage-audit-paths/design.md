# Design

## Context

The desktop UI and tutor communicate through Pi records. Tauri uses a process pipe. The browser preview uses Vite middleware. The legacy API uses a separate SQLite store.

## Goals / Non-Goals

**Goals:** Keep the current workflows and add a regression check for each audit case.

**Non-goals:** No general transport replacement, new database, or changes to learner data outside the stated bug fixes.

## Decisions

- **Preview boundary:** Keep preview local. Validate the host and browser origin, and require a random per-run token for privileged requests. Apply the boundary to the event stream as well as writes. Resolve file paths against narrow approved roots and an allowed file-type list. Test those rules without using a real profile.
- **Source ownership:** Capture the original source and guide paths before background work. Guard the redraw against session changes. Use unique attachment destinations so an existing guide does not become a guide for different bytes. Split oversized legacy text instead of dropping it.
- **Answer routing:** Match the generated page and its waiting prompt with an attempt identifier. Still verify the frame that sent the event. Apply one form validator to question sets and test-out.
- **Grade recovery:** Use the durable receipt and original tool arguments, not a new tutor question. Commit attempts and result together in the original lesson. Match the session, lesson, and attempt before recording. Recheck completion before commit, and serialize recovery and live grading for the same attempt across supported desktop instances. Keep receipts for missing or invalid inputs and report the failure. Existing grade results remain authoritative.
- **Runtime and release:** Use an ordered, bounded background writer for each tutor generation. Do not hold the process lock during a write. Cache session titles by file metadata and purge deleted entries. Use a committed staged lockfile and a separate shipped resolution identity so updates can distinguish the bundled baseline from local Pi changes.

## Risks / Trade-offs

- A restart can occur before or after the grade save. Test both cases and repeated reopen. An uncommitted model response is not authoritative and can be requested again using the original inputs.
- Existing source folders can contain wrong guides from earlier runs. This patch prevents recurrence; it does not guess which existing guides are wrong.
- A staged lockfile can drift from the workspace. Make CI reject incompatible staged inputs and run the smoke check against staged packages.

## Migration Plan

Read existing source folders and assessment receipts without a bulk migration. Accept older receipts only when the saved questions and originating lesson can be matched. Validate installer upgrades against a disposable profile. Do not publish the installer.
