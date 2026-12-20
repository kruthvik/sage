# Native integration check

The installed Tauri app ran with an isolated `SAGE_HOME` and WebView data folder. An unsent chat draft survived navigation through Sources, Resources, Browser, Plan, and Settings. A browser tab opened, expanded, returned to the lesson, and closed; the draft remained afterward. The automation initially followed the closing child webview and reported a closed-page error; reconnecting to the main window confirmed the draft was intact.

This was an ordinary chat draft, not a provider-backed resource-creation chat. Saved-session switching, live lesson controls, grading, and provider-backed resource creation remain unverified. The test profile has no provider login or saved conversations.

The native Impeccable CDP scan reported eight warnings: six sidebar action hints at 10.56 px, a colored send-button shadow, and an Instrument Sans font advisory. The font is required by the existing design system; the other advisories need visual review. The independent critique agent failed because its provider usage limit was reached, so the formal critique and polish pass is incomplete. No alternative agent was substituted.
