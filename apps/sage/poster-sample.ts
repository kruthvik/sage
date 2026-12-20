// One complete, good poster spec: the example the maker copies the shape of (resource-prompts.ts POSTER_GUIDE), and the
// fixture the poster tests draw. Content from an APES Unit 5 cheat sheet that came out as one long text column (2026-12-09).
import type { Poster } from "./poster.ts";

export const SAMPLE_POSTER: Poster = {
  title: "APES Unit 5: land and water use",
  subtitle: "How we get food, wood and minerals, what it costs the environment, and how to manage it, for the Unit 5 exam",
  sections: [
    { title: "The big picture", icon: "globe", blocks: [
      { type: "flow", steps: [{ label: "Demand", text: "food, wood, minerals" }, { label: "Use the land", text: "farm, log, mine, build" }, { label: "Benefit + cost", text: "yield vs. damage" }, { label: "Manage it", text: "rules, better methods" }] },
      { type: "callout", tone: "rule", text: "Answer at the **scale the question asks**: this field or the whole region, now or long-term, total or ==per person==." },
    ] },
    { title: "Tragedy of the commons", icon: "fish", blocks: [
      { type: "points", items: [{ term: "Commons", text: "a shared resource no one owns, such as an ocean fishery" }, { term: "The tragedy", text: "each user gains by taking more, so together they use it up" }] },
      { type: "terms", items: [{ term: "Bycatch", meaning: "animals caught by accident" }, { term: "Bottom trawl", meaning: "net dragged on the sea floor: wrecks habitat" }, { term: "CITES", meaning: "treaty on trade in endangered species, not a catch limit" }] },
      { type: "callout", tone: "tip", text: "Fixes: **quotas**, permits, closed seasons, marine reserves." },
    ] },
    { title: "Ways to harvest a forest", icon: "trees", wide: true, blocks: [
      { type: "compare", items: [
        { name: "Clear-cutting", icon: "mountain", points: ["Takes: nearly every tree", "Cost: lowest", "Soil: erodes, warms", "Habitat: lost"] },
        { name: "Selective cutting", icon: "tree-deciduous", points: ["Takes: chosen trees", "Cost: higher", "Soil: mostly kept", "Habitat: mostly kept"] },
        { name: "Shelterwood", icon: "sprout", points: ["Takes: all but seed trees", "Cost: medium", "Soil: partly kept", "Habitat: regrows"] },
      ], differs: "How many trees stay standing." },
    ] },
    { title: "After a clear-cut", icon: "droplets", blocks: [
      { type: "flow", steps: [{ label: "Trees gone" }, { label: "Less shade, less transpiration" }, { label: "More runoff and erosion" }, { label: "Silt and nitrates in streams" }] },
      { type: "callout", tone: "mistake", text: "Cutting **and burning** releases stored carbon; cutting alone still loses the carbon sink." },
    ] },
    { title: "Irrigation methods", icon: "droplet", blocks: [
      { type: "table", headers: ["Method", "Water lost", "Note"], rows: [["Drip", "~5%", "most efficient, costly"], ["Spray", "~25%", "uses energy to pump"], ["Flood", "~20%", "waterlogging risk"], ["Furrow", "~33%", "cheap, most loss"]] },
      { type: "terms", items: [{ term: "Waterlogging", meaning: "soaked roots get no oxygen" }, { term: "Salinization", meaning: "salt builds up as water evaporates" }] },
    ] },
    { title: "Which pest control?", icon: "bug", blocks: [
      { type: "tree", question: "Is the pest still below the damage threshold?", branches: [
        { answer: "Yes", result: "monitor, do nothing yet" },
        { answer: "No", then: { question: "Is a natural predator available?", branches: [{ answer: "Yes", result: "biological control" }, { answer: "No", result: "targeted pesticide, last" }] } },
      ] },
      { type: "callout", tone: "remember", text: "**IPM** combines biological, physical and chemical control, chemical last." },
    ] },
    { title: "Pesticide resistance", icon: "refresh-cw", blocks: [
      { type: "cycle", steps: [{ label: "Spray pesticide" }, { label: "Resistant pests survive" }, { label: "Survivors breed" }, { label: "Spray more or stronger" }] },
    ] },
    { title: "Numbers to know", icon: "calculator", blocks: [
      { type: "stats", items: [{ value: "70%", label: "of freshwater use is farming" }, { value: "10%", label: "energy passed up each trophic level" }] },
      { type: "example", problem: "A well's withdrawals rise from 2,500 to 3,900 km³ a year. Percent change?", steps: ["Change = 3,900 − 2,500 = 1,400", "Divide by the start: 1,400 ÷ 2,500 = 0.56"], answer: "**56% increase**" },
    ] },
    { title: "Your mistakes", icon: "triangle-alert", blocks: [
      { type: "mistakes", items: [{ wrong: "Shelterwood harms the habitat right after the first harvest.", fix: "Shelterwood leaves mature trees, so habitat right after the first cut is kept best.", mine: true }, { wrong: "A larger total always means more per person.", fix: "Divide by population before you compare." }] },
    ] },
    { title: "Before you answer", icon: "clipboard-check", blocks: [
      { type: "checklist", items: ["Which outcome and time scale is asked?", "Read the axes, units and the start value", "Per person or total?", "Claim, evidence, then limitation"] },
    ] },
    { title: "Rapid recall", icon: "brain", blocks: [
      { type: "quiz", items: [{ q: "Which harvest method keeps the most mature trees?", a: "Selective cutting (shelterwood keeps seed trees)" }, { q: "Why does repeated spraying lead to resistance?", a: "Resistant survivors breed, so the trait spreads" }, { q: "Which irrigation loses the least water?", a: "Drip (~5%)" }, { q: "What does CITES regulate?", a: "International trade in listed species" }] },
    ] },
  ],
};
