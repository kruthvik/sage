// The tutor often takes several steps (tool calls) before it says anything; each is its own message. A wordless step
// joins the reply after it, so the chat shows one reply with one row of steps instead of a stack of one-line rows.
type Msg = Record<string, any>;
const hasText = (m: Msg) => Array.isArray(m.content) && m.content.some((b: Msg) => b?.type === "text" && String(b.text ?? "").trim());

export function joinSteps<T extends Msg>(rows: T[]): T[] {
  const out: T[] = [];
  for (const m of rows) {
    const prev = out.at(-1);
    if (prev?.role === "assistant" && m.role === "assistant" && !hasText(prev) && prev.stopReason !== "error" && prev.stopReason !== "aborted")
      out[out.length - 1] = { ...m, content: [...(prev.content ?? []), ...(m.content ?? [])] };
    else out.push(m);
  }
  return out;
}
