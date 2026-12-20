// Live-preview markdown editing, as in Obsidian: the text shows formatted and is always editable. The marks (**, #, `, [](…))
// stay hidden until the cursor is inside the part they format, then they show so you can change them.
import { Annotation, EditorSelection, EditorState, type Range } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, type KeyBinding, keymap, placeholder as cmPlaceholder, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { syntaxTree } from "@codemirror/language";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";

class Bullet extends WidgetType {
  eq() { return true; }
  toDOM() { const s = document.createElement("span"); s.className = "cm-md-bullet"; s.textContent = "•"; return s; }
}
const hide = Decoration.replace({}), bullet = Decoration.replace({ widget: new Bullet() });
const mark = (cls: string) => Decoration.mark({ class: cls }), line = (cls: string) => Decoration.line({ class: cls });
const STYLE: Record<string, string> = { StrongEmphasis: "cm-md-strong", Emphasis: "cm-md-em", Strikethrough: "cm-md-strike", InlineCode: "cm-md-code", Link: "cm-md-link" };
// Marks that hide unless the cursor is in the element they belong to (their parent node).
const MARKS = new Set(["EmphasisMark", "StrikethroughMark", "LinkMark"]);

function build(view: EditorView): DecorationSet {
  const { state } = view, out: Range<Decoration>[] = [], focus = view.hasFocus;
  const near = (from: number, to: number) => focus && state.selection.ranges.some(r => r.from <= to && r.to >= from);
  const onLine = (pos: number) => { const l = state.doc.lineAt(pos); return near(l.from, l.to); };
  const lines = (from: number, to: number, cls: string) => {
    for (let p = from; p <= to;) { const l = state.doc.lineAt(p); out.push(line(cls).range(l.from)); p = l.to + 1; }
  };
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({ from, to, enter: n => {
      const name = n.name, parent = n.node.parent;
      const h = /^ATXHeading(\d)$/.exec(name);
      if (h) { out.push(line(`cm-md-h cm-md-h${h[1]}`).range(state.doc.lineAt(n.from).from)); return; }
      if (STYLE[name] && n.to > n.from) out.push(mark(STYLE[name]).range(n.from, n.to));
      if (name === "Blockquote") lines(n.from, n.to, "cm-md-quote");
      else if (name === "FencedCode") { lines(n.from, n.to, "cm-md-fence"); return false; }
      else if (name === "HorizontalRule") { if (!onLine(n.from)) { out.push(line("cm-md-hr").range(state.doc.lineAt(n.from).from)); out.push(hide.range(n.from, n.to)); } }
      else if (name === "HeaderMark") {
        if (!onLine(n.from)) out.push(hide.range(n.from, Math.min(n.to + (state.doc.sliceString(n.to, n.to + 1) === " " ? 1 : 0), state.doc.lineAt(n.from).to)));
      } else if (name === "QuoteMark") {
        if (!onLine(n.from)) out.push(hide.range(n.from, n.to + (state.doc.sliceString(n.to, n.to + 1) === " " ? 1 : 0)));
      } else if (name === "ListMark" && parent?.parent?.name === "BulletList") {
        if (!onLine(n.from)) out.push(bullet.range(n.from, n.to));
      } else if (name === "CodeMark" && parent?.name === "InlineCode") {
        if (!near(parent.from, parent.to)) out.push(hide.range(n.from, n.to));
      } else if (name === "URL" && parent?.name === "Link") {
        if (!near(parent.from, parent.to)) out.push(hide.range(n.from, n.to));
      } else if (MARKS.has(name) && parent) {
        if (!near(parent.from, parent.to)) out.push(hide.range(n.from, n.to));
      }
    } });
  }
  return Decoration.set(out, true);
}

const live = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = build(view); }
  update(u: ViewUpdate) {
    if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = build(u.view);
  }
}, { decorations: v => v.decorations });

export interface LiveOptions { label: string; placeholder?: string; onchange: () => void; onblur?: () => void; onsave?: () => void; keys?: KeyBinding[]; onpaste?: (e: ClipboardEvent) => void }

/** How many of the same mark character sit right before `at` (dir -1) or after it (dir 1), up to 3. */
function run(doc: string, at: number, ch: string, dir: -1 | 1) {
  let n = 0;
  while (n < 3 && doc[dir < 0 ? at - 1 - n : at + n] === ch) n++;
  return n;
}
/** Bold (**) or italic (*) on and off, as in Obsidian: a second Ctrl+B removes what the first added. Undo (Ctrl+Z)
 *  reverses it too. With no selection it puts the cursor between the marks. */
export function toggleMark(view: EditorView, mark: "**" | "*" | "==") {
  const doc = view.state.doc.toString(), ch = mark[0]!, len = mark.length;
  // Bold (and ==highlight==) counts 2 or 3 marks (*** is bold italic); italic counts 1 or 3.
  const has = (n: number) => (len === 2 ? n >= 2 : n === 1 || n === 3);
  view.dispatch(view.state.changeByRange(r => {
    const text = doc.slice(r.from, r.to);
    if (has(run(doc, r.from, ch, -1)) && has(run(doc, r.to, ch, 1)))
      return { changes: [{ from: r.from - len, to: r.from }, { from: r.to, to: r.to + len }], range: EditorSelection.range(r.from - len, r.to - len) };
    if (text.length >= 2 * len && text.startsWith(mark) && text.endsWith(mark))
      return { changes: { from: r.from, to: r.to, insert: text.slice(len, -len) }, range: EditorSelection.range(r.from, r.to - 2 * len) };
    return { changes: [{ from: r.from, insert: mark }, { from: r.to, insert: mark }], range: EditorSelection.range(r.from + len, r.to + len) };
  }), { userEvent: "input.format" });
  view.focus();
  return true;
}
/** Start a bulleted line at the cursor. */
export function bulletLine(view: EditorView) {
  const pos = view.state.selection.main.head, l = view.state.doc.lineAt(pos);
  if (l.text.startsWith("- ")) view.dispatch({ changes: { from: l.from, to: l.from + 2 } });
  else view.dispatch({ changes: { from: l.from, insert: "- " }, selection: { anchor: pos + 2 } });
  view.focus();
  return true;
}

const external = Annotation.define<boolean>();

export function liveEditor(parent: HTMLElement, doc: string, o: LiveOptions): EditorView {
  return new EditorView({ parent, state: EditorState.create({ doc, extensions: [
    history(),
    keymap.of([...(o.keys ?? []), { key: "Mod-s", preventDefault: true, run: () => { o.onsave?.(); return true; } },
      { key: "Mod-b", preventDefault: true, run: v => toggleMark(v, "**") }, { key: "Mod-i", preventDefault: true, run: v => toggleMark(v, "*") },
      indentWithTab, ...defaultKeymap, ...historyKeymap]),
    markdown({ base: markdownLanguage }),
    EditorView.lineWrapping,
    live,
    cmPlaceholder(o.placeholder ?? ""),
    EditorView.contentAttributes.of({ "aria-label": o.label, spellcheck: "true" }),
    EditorView.updateListener.of(u => { if (u.docChanged && !u.transactions.some(t => t.annotation(external))) o.onchange(); }),
    EditorView.domEventHandlers({ blur: () => { o.onblur?.(); }, paste: e => { o.onpaste?.(e); return e.defaultPrevented; } }),
  ] }) });
}

/** Replace the whole text from outside (fresh text from Sage) without counting it as your edit. */
export function setText(view: EditorView, text: string) {
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, annotations: external.of(true) });
}
