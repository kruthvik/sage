import "./styles/tokens.css";
import "./styles/app.css";
import "katex/dist/katex.min.css";
import { mount } from "svelte";
import App from "./App.svelte";
import { store } from "./lib/store.svelte.ts";
import { applyLayout, applyTheme } from "./lib/themes.ts";

applyTheme(store.prefs.theme);
applyLayout(store.prefs);
document.documentElement.toggleAttribute("data-reduced-motion", store.prefs.reducedMotion);
mount(App, { target: document.getElementById("app")! });
void store.start();
if (import.meta.env.DEV) Object.assign(window, { __sage: store });
