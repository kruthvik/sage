# Tasks

## 1. Baseline and audit

- [x] 1.1 Run Impeccable shape and `npx impeccable detect`; record results and tool limitations in audit evidence.
- [x] 1.2 Inventory existing actions and states across sessions, chat, plan, sources, resources, browser, activities, assessments, and settings; capture baseline PNGs at normal and minimum sizes.
- [x] 1.3 Reproduce and rank UI issues against the design system and existing workspace spec; record evidence, impact, and proposed fixes without treating assumptions as bugs.
- [x] 1.4 Retrieve Modern Web Guidance for the affected UI primitives and document applicable accessibility and compatibility constraints.

## 2. Shell and shared visual language

- [x] 2.1 Prepare shell and shared-token PNG previews in light and dark modes; obtain user approval and iterate before rollout.
- [x] 2.2 Implement approved shell and shared-style improvements without changing native title controls or saved themes; pass workspace navigation and theme tests.
- [ ] 2.3 Verify compact pane switching, keyboard focus, session controls, and custom themes in the desktop app; record results and fix regressions.

## 3. Study and creation surfaces

- [x] 3.1 Prepare and obtain approval for PNG previews of chat, lesson, plan, questions, and activities, including applicable empty and error states.
- [x] 3.2 Implement approved study-surface fixes; run focused lesson, question, and study-widget tests and verify held-question and submission behavior.
- [x] 3.3 Prepare and obtain approval for PNG previews of sources, resources, resource creation chat, and browser surfaces.
- [ ] 3.4 Implement approved source, resource, and browser fixes; run focused browser tests and verify a resource creation draft survives navigation.

## 4. Settings and integration

- [x] 4.1 Prepare and obtain approval for Settings PNG previews; implement approved improvements and verify saved themes and privacy opt-outs remain intact.
- [x] 4.2 Run desktop `bun run check` and `bun run test`; investigate failures and document any pre-existing blockers.
- [ ] 4.3 Run Impeccable critique and polish passes and `npx impeccable detect`; check keyboard access, contrast, reduced motion, and representative states in normal and compact windows.
- [ ] 4.4 Verify representative end-to-end workflows in native Tauri, including draft preservation and existing browser and lesson controls; record any untested paths.
- [x] 4.5 Build with `bun run tauri build` from `apps/desktop`, install the generated app, and record the installer path or an explicit blocker.
