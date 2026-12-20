// Bold / italic toggles in the live editor: a second press removes what the first added, and bold and italic nest.
import { expect, test } from "vitest";
import { EditorSelection } from "@codemirror/state";
import { liveEditor, toggleMark } from "./lib/livemd.ts";

test("Ctrl+B / Ctrl+I toggle on and off, and nest as ***bold italic***", () => {
  const v = liveEditor(document.createElement("div"), "say word now", { label: "t", onchange: () => {} });
  v.dispatch({ selection: EditorSelection.range(4, 8) }); // "word"
  toggleMark(v, "**"); expect(v.state.doc.toString()).toBe("say **word** now");
  toggleMark(v, "*"); expect(v.state.doc.toString()).toBe("say ***word*** now");
  toggleMark(v, "**"); expect(v.state.doc.toString()).toBe("say *word* now");
  toggleMark(v, "*"); expect(v.state.doc.toString()).toBe("say word now");
  v.dispatch({ selection: EditorSelection.cursor(3) });
  toggleMark(v, "**"); toggleMark(v, "**"); expect(v.state.doc.toString()).toBe("say word now"); // empty: in and out
  v.destroy();
});
