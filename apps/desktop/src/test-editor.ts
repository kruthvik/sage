// Tests: type into an answer box (a CodeMirror live editor, components/AnswerBox.svelte) and read it back.
import { tick } from "svelte";
import { EditorView } from "@codemirror/view";

const viewOf = (el: Element) => { const v = EditorView.findFromDOM(el as HTMLElement); if (!v) throw new Error("not an answer box"); return v; };
export async function typeAnswer(el: Element, text: string) {
  const v = viewOf(el);
  v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text } });
  await tick();
}
export const answerText = (el: Element) => viewOf(el).state.doc.toString();
