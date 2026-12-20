# Settings preview

The PNGs show temporary browser CSS, not implemented Settings changes. The proposed treatment gives the active section a slim accent edge and gives the settings search field a subtle surface and border. The existing section layout, theme controls, and privacy controls remain unchanged.

- `settings-preview-accounts-dark.png`: account and model sections with the proposed search and navigation treatment.
- `settings-preview-theme-dark.png`: theme section, including a synthetic custom theme.
- `settings-preview-privacy-light.png`: privacy section in light mode. The browser preview has usage reporting unavailable; this does not represent a supported desktop build's consent state.
- `settings-preview-compact.png`: the same layout at an emulated 720 × 520 viewport.

The user approved the direction. The two presentation changes were applied to `Settings.svelte`. The complete desktop test suite passed (75 tests); Svelte check reported zero errors and warnings. Impeccable returned `[]`. The installed Tauri app was tested with an isolated `SAGE_HOME` and WebView data folder. A custom theme and a usage-reporting opt-out were both restored after a full app restart. The opt-out also survived a WebView reload.

After one WebView reload, the custom theme's colors remained applied but its Settings radio was absent, even after 30 seconds. A full app restart restored the radio and selected state. An extension-hub package-list fetch also failed during that reload; no alert was present after restart. This was a diagnostic WebView reload, not a normal app restart. The cause is unconfirmed and should not be treated as resolved.

A fresh installer was built and silently installed to `%LOCALAPPDATA%\\Sage`. Vite reported the existing ineffective dynamic-import warning for `src/lib/os.ts`.
