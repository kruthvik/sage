import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import Settings from "./components/Settings.svelte";
import { store } from "./lib/store.svelte.ts";

afterEach(() => { cleanup(); store.auth = null; vi.restoreAllMocks(); });

test("Settings search uses stable labels and synonyms, not private or transient text", async () => {
  const { getByRole, queryByRole } = render(Settings);
  const search = getByRole("searchbox", { name: "Search settings" });
  const input = (value: string) => fireEvent.input(search, { target: { value } });
  await input("  GRADER   model ");
  expect(getByRole("heading", { name: "Models" })).toBeTruthy();
  expect(queryByRole("heading", { name: "Accounts" })).toBeNull();
  await input("KEYBOARD shortcuts");
  expect(getByRole("heading", { name: "Keys" })).toBeTruthy();
  await input("usage reporting");
  expect(getByRole("heading", { name: "Privacy" })).toBeTruthy();
  store.auth = { providers: [], busy: "", step: {}, file: "synthetic-private-path.json" };
  await tick();
  expect(getByRole("heading", { name: "Privacy" })).toBeTruthy();
  await input("synthetic-private-path.json");
  expect(queryByRole("heading", { level: 2 })).toBeNull();
});

test("no results announces recovery; Clear restores sections and search focus", async () => {
  const { getByRole, getByText } = render(Settings);
  const search = getByRole("searchbox", { name: "Search settings" });
  const preference = store.prefs.theme;
  await fireEvent.input(search, { target: { value: "synthetic-unmatched" } });
  expect(getByText("No matching settings. Try another word or clear search.").getAttribute("role")).toBe("status");
  await fireEvent.click(getByRole("button", { name: "Clear search" }));
  expect((search as HTMLInputElement).value).toBe("");
  expect(document.activeElement).toBe(search);
  expect(getByRole("heading", { name: "Accounts" })).toBeTruthy();
  expect(store.prefs.theme).toBe(preference);
});

test("Enter focuses a matching heading and Escape is consumed by search", async () => {
  const { getByRole } = render(Settings);
  const search = getByRole("searchbox", { name: "Search settings" });
  const privacy = getByRole("heading", { name: "Privacy" });
  const section = privacy.closest("section")!;
  section.scrollIntoView = vi.fn();
  await fireEvent.input(search, { target: { value: "usage reporting" } });
  await fireEvent.keyDown(search, { key: "Enter" });
  expect(document.activeElement).toBe(privacy);
  expect(section.scrollIntoView).toHaveBeenCalled();
  const globalEscape = vi.fn();
  window.addEventListener("keydown", globalEscape);
  try {
    search.focus();
    await fireEvent.keyDown(search, { key: "Escape", bubbles: true });
    expect(globalEscape).not.toHaveBeenCalled();
    expect((search as HTMLInputElement).value).toBe("");
    expect(document.activeElement).toBe(search);
  } finally { window.removeEventListener("keydown", globalEscape); }
});
