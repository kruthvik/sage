// Focus timer (sidebar, FocusTimer.svelte): planned work blocks with short breaks between them. The state lives here,
// not in the component, so hiding the sidebar does not stop the timer. Time is kept as an end moment, so a busy page
// or a sleeping computer does not make it drift.
import { store } from "./store.svelte.ts";

export type Phase = "focus" | "break" | "long";
/** Work and break lengths in minutes. A long break follows every 4th focus block. */
// Evidence (in "about"): planned breaks left students less tired than breaks taken at will, for the same work
// (Biwer et al., 2023, Pomodoro vs self-paced breaks); breaks of up to 10 minutes restore energy, and harder work needs
// longer ones (Albulescu et al., 2022, micro-break meta-analysis); experts practise in sessions of about an hour or
// more with rests between them (Ericsson et al., 1993). A fixed 90-minute body rhythm is less well proven.
export const PLANS = {
  classic: { label: "25 / 5", focus: 25, break: 5, long: 15, about: "Classic Pomodoro. Planned breaks like these leave students less tired than breaks taken at will, for the same work (Biwer et al., 2023). Good default for study and practice." },
  deep: { label: "50 / 10", focus: 50, break: 10, long: 20, about: "Longer blocks for reading and hard problems. Harder work needs longer breaks to restore energy (Albulescu et al., 2022)." },
  starter: { label: "15 / 3", focus: 15, break: 3, long: 10, about: "Short blocks for days when starting is the hard part: a small first block is easier to begin." },
  ultradian: { label: "90 / 20", focus: 90, break: 20, long: 30, about: "Deep work: experts practise in long sessions with real rests between them (Ericsson et al., 1993). The 90-minute body rhythm behind it is less well proven. Use it when you are used to long focus." },
} as const;
export type Plan = keyof typeof PLANS;
// Break ideas that rest attention: movement, distance vision, no new information.
export const BREAK_TIPS = [
  "Stand up and move: walk, stretch, get water.",
  "Look at something far away for 20 seconds to rest your eyes.",
  "Leave your phone: scrolling feeds you new information, so your mind does not rest.",
  "Close your eyes and breathe slowly for a minute.",
  "Recall one thing you just learned, without looking. Then rest.",
];

const KEY = "sage.focus.timer";
type Saved = { plan: Plan; phase: Phase; done: number; endsAt: number; left: number; running: boolean; day: string };
const today = () => new Date().toDateString();

class Focus {
  plan = $state<Plan>("classic");
  phase = $state<Phase>("focus");
  done = $state(0);          // focus blocks finished today
  running = $state(false);
  left = $state(PLANS.classic.focus * 60); // seconds left
  tip = $state(BREAK_TIPS[0]!);
  #endsAt = 0;
  #timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
      if (s && s.plan in PLANS) {
        this.plan = s.plan; this.phase = s.phase; this.done = s.day === today() ? s.done : 0;
        if (s.running && s.endsAt > Date.now()) { this.#endsAt = s.endsAt; this.running = true; this.#tick(); this.#timer = setInterval(() => this.#tick(), 1000); }
        else this.left = s.running ? this.#length() : s.left;
      }
    } catch { /* start fresh */ }
  }
  #length(p = this.phase) { const plan = PLANS[this.plan]; return (p === "focus" ? plan.focus : p === "break" ? plan.break : plan.long) * 60; }
  #save() { try { localStorage.setItem(KEY, JSON.stringify({ plan: this.plan, phase: this.phase, done: this.done, endsAt: this.#endsAt, left: this.left, running: this.running, day: today() } satisfies Saved)); } catch { /* not kept */ } }
  #tick() {
    this.left = Math.max(0, Math.round((this.#endsAt - Date.now()) / 1000));
    if (this.left === 0) this.#finish();
  }
  #finish() {
    const was = this.phase;
    this.pause();
    chime();
    if (was === "focus") {
      this.done++;
      this.phase = this.done % 4 === 0 ? "long" : "break";
      this.tip = BREAK_TIPS[Math.floor(Math.random() * BREAK_TIPS.length)]!;
      this.left = this.#length();
      store.toast(`Focus block done. Take a ${this.left / 60}-minute break. ${this.tip}`);
      this.start(); // the break starts by itself; the next focus block waits for you
    } else {
      this.phase = "focus"; this.left = this.#length();
      store.toast("Break over. Press Start when you are ready to focus.");
      this.#save();
    }
  }
  start() {
    if (this.running) return;
    this.#endsAt = Date.now() + this.left * 1000; this.running = true;
    clearInterval(this.#timer); this.#timer = setInterval(() => this.#tick(), 1000);
    this.#save();
  }
  pause() { clearInterval(this.#timer); this.#timer = undefined; if (this.running) this.left = Math.max(0, Math.round((this.#endsAt - Date.now()) / 1000)); this.running = false; this.#save(); }
  toggle() { if (this.running) this.pause(); else this.start(); }
  /** Back to the start of this phase. */
  reset() { this.pause(); this.left = this.#length(); this.#save(); }
  /** End this phase now and go to the next one. */
  skip() { this.#endsAt = Date.now(); this.running = true; this.#tick(); }
  setPlan(p: Plan) { this.pause(); this.plan = p; this.phase = "focus"; this.left = this.#length(); this.#save(); }
  get total() { return this.#length(); }
}

/** Two soft tones, made with Web Audio (no sound files). */
function chime() {
  try {
    const ac = new AudioContext();
    [660, 880].forEach((hz, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.22;
      o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.15, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.65);
    });
    setTimeout(() => void ac.close(), 1500);
  } catch { /* no audio: the toast still shows */ }
}

export const focus = new Focus();
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
