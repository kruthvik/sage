// What Sage can make (the lesson panel's Generate box, /make): the name and the one line shown under it. No Node
// imports: the desktop app reads this file too. resources.ts says how each one is made.
// helper: only the background helper makes it (it needs a fixed data format). lesson: it runs in the lesson chat.
export const KINDS = {
  cheatsheet: { label: "Cheat sheet", about: "Every rule, look-alike and your mistakes on 2-3 printed pages, for the last 10 minutes" },
  onepage: { label: "One-page sheet", about: "The cheat sheet cut to one printed page" },
  recall: { label: "Recall drill", about: "Write what you remember, see what you missed, then fix each gap with a question", helper: true },
  braindump: { label: "Brain dump", about: "In the lesson: write all you know, and Sage asks about each gap it finds", lesson: true },
  guide: { label: "Study guide", about: "The whole topic in lesson order, with a check after each part" },
  textbook: { label: "Textbook chapter", about: "A chapter to read: explanations, figures, worked examples and exercises" },
  slides: { label: "Slides", about: "A short deck to flip through, with a question after every few slides" },
  audio: { label: "Listening recap", about: "A spoken recap Sage reads aloud, with pauses for you to answer" },
  flashcards: { label: "Flashcards", about: "One fact per card, to flip and review; also an Anki file" },
  test: { label: "Practice test", about: "A test in the exam's format, with a mark scheme" },
  practice: { label: "Practice page", about: "Interactive questions that check each answer and show the solution" },
  worked: { label: "Worked examples", about: "Problems solved step by step, then similar ones for you" },
  mistakes: { label: "My mistakes", about: "Each mistake you made, why it is wrong, and a fresh question on it" },
  mindmap: { label: "Mind map", about: "All the ideas on one map, with your weak spots on their own branch" },
  summary: { label: "Summary", about: "The whole topic in a 5-minute read" },
  faq: { label: "FAQ", about: "The questions learners really ask, with short answers" },
  glossary: { label: "Glossary", about: "Every term, A-Z, with an example and its look-alike" },
  timeline: { label: "Timeline", about: "The steps or events in order, and why each leads to the next" },
  compare: { label: "Comparison chart", about: "Look-alike ideas side by side: what differs, how to tell them apart" },
  decision: { label: "Decision tree", about: "Which rule or method to use: a question at each step, leading to the answer" },
  formulas: { label: "Formula sheet", about: "Every formula with its symbols, units, when to use it and a tiny example" },
  conceptmap: { label: "Concept map", about: "A poster of the ideas with each link named (A causes B, A is part of B)" },
  other: { label: "Anything else", about: "Describe it in the box: a worksheet, a checklist…" },
} as const satisfies Record<string, { label: string; about: string; helper?: true; lesson?: true }>;
export type ResourceType = keyof typeof KINDS;
