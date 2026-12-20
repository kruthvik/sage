import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-sans/latin-400.css";
import "@fontsource/instrument-sans/latin-500.css";
import "@fontsource/instrument-sans/latin-600.css";
import "@fontsource/spline-sans-mono/latin-400.css";
import "@fontsource/spline-sans-mono/latin-500.css";
import "./styles/tokens.css";
import "./styles/app.css";
import "katex/dist/katex.min.css";
import { mount } from "svelte";
import App from "./App.svelte";
import { store } from "./lib/store.svelte.ts";
import { applyLayout, applyTheme } from "./lib/themes.ts";
import { syncAppIcon } from "./lib/appIcon.ts";

applyTheme(store.prefs.theme);
applyLayout(store.prefs);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncAppIcon); // the default theme follows the system
document.documentElement.toggleAttribute("data-reduced-motion", store.prefs.reducedMotion);
mount(App, { target: document.getElementById("app")! });
void store.start();
if (import.meta.env.DEV) Object.assign(window, { __sage: store });
