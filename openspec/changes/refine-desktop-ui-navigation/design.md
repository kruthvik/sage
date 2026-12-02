# Design

## Context

See [proposal.md](proposal.md#why) for the motivation. The baseline is the current working tree, not the last release. `Settings.svelte` has a sidebar search that scans rendered section text and writes `hidden` to the DOM. It has separate provider search and a new Models section. `LessonPanel.svelte` has a new multi-option generator with Tutor and Helper choices and a result list.

`App.svelte` keeps chat and pages mounted behind Settings. It also has a global Escape action that can stop the tutor. The archived desktop review records earlier compact and native checks, but predates the current Settings and generator changes. `docs/DESIGN.md` describes the earlier engine, not the current interface. The interface tokens and components are the visual reference.

## Goals / Non-Goals

- **Goals:** Keep the existing visual identity. Give search and navigation a consistent focus model. Make the current action and recovery path clear without changing the action itself.
- **Non-goals:** No new design system, router, search library, or global command index. No changes to learning rules, model selection semantics, or telemetry.

## Decisions

1. **Settings search belongs to the content, not the navigation.** Put a single search field below the Settings title. Keep the section list alongside the content on wide layouts. At compact widths, use a labeled section picker in the content header instead of wrapping every section link across rows. Use the Settings container width, not the whole window width, because the session sidebar can stay open.

   ```text
   Wide                                  Compact
   Sections      Settings                Settings
   Accounts      [Search settings]       [Search settings]
   Privacy       Accounts ...            [Jump to section ▾]
   Models        Privacy ...             Section content ...
   ```

2. **Search stable metadata, not rendered text.** Extend the existing section definitions with searchable labels, control descriptions, and synonyms. Derive visible sections and navigation from the same matches, in section order. Keep mounted controls and hide unmatched sections from keyboard and assistive technology. This replaces DOM text scans and avoids matching local paths, model lists, or transient state. Keep provider and package search independent.
3. **Make focus follow intent.** Opening Settings moves focus to its title, with Search next in the tab order. Selecting a section or pressing Enter in search focuses its heading. Clearing keeps focus in the field and restores all sections. Handle consumed Escape before the shell's stop shortcut. Returning to chat restores focus without rerunning lesson actions or changing the mounted state. Do not add a global search shortcut.
4. **Polish shared patterns, then fix local defects.** Use Impeccable's Operate and Polish guidance. Reuse current tokens and native controls. Make the next study action prominent and keep advanced controls secondary. Apply shared fixes only when the same defect recurs across multiple surfaces. Leave existing content, settings values, generator defaults, keyboard shortcuts, and command routes intact.
5. **Separate preview evidence from native evidence.** Use a disposable fixture for screenshots and regressions. Test 1280×840, 1000×700, and 720×520 across the shell, including saved sidebars and wide content. Check light and dark, a custom theme, zoom, keyboard focus, and reduced motion. Verify external or native affordances in Windows Tauri rather than inferring from the preview.

## Risks / Trade-offs

- [Search metadata can drift from visible labels] → Keep it beside section definitions and test common queries, including model roles and privacy.
- [Search excludes dynamic provider names] → Keep the dedicated provider and package search, with distinct labels.
- [Focus restoration or compact reflow can interrupt a question or hide controls] → Keep the workspace mounted and test crowded tabs, held questions, and draft preservation.
- [A broad visual pass could override recent user changes] → Preserve the new Models, source, and Generate behavior. Limit edits to reproduced usability defects. Leave packaging changes alone.
- [Fixtures cannot prove real provider operations] → Use synthetic state and offline checks first. Report any native, provider, or package operation not exercised.

## Migration Plan

No persisted data changes. Roll back by reverting only the presentation changes. Do not restore older tutor code or reset user preferences.
