// Pan and zoom for an SVG drawing inside a box (the pattern of xyflow controls and Google Maps' "Ctrl + scroll" cover).
// The plain wheel scrolls the page. Ctrl + wheel zooms. After a click inside the box, the wheel zooms until the pointer leaves or Esc.
// Use: `const pz = new PanZoom(); <div use:pz.action> <svg> <g transform={pz.transform}> ...`.
export type View = { k: number; x: number; y: number };
export const MIN_ZOOM = 0.4, MAX_ZOOM = 6, STEP = 1.3;

/** Zoom by `factor` and keep the drawing point (px, py) fixed on screen. */
export function zoomAt(v: View, factor: number, px: number, py: number): View {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.k * factor)), r = k / v.k;
  return { k, x: px - (px - v.x) * r, y: py - (py - v.y) * r };
}

export class PanZoom {
  view = $state<View>({ k: 1, x: 0, y: 0 });
  active = $state(false); // true after a click inside: the wheel now zooms
  hint = $state(false);
  readonly transform = $derived(`translate(${this.view.x} ${this.view.y}) scale(${this.view.k})`);
  #svg: SVGSVGElement | null = null;
  #hintTimer: ReturnType<typeof setTimeout> | undefined;

  zoomIn = () => this.#zoom(STEP);
  zoomOut = () => this.#zoom(1 / STEP);
  fit = () => { this.view = { k: 1, x: 0, y: 0 }; }; // the drawing's own viewBox already fits all of it

  #zoom(f: number, at?: { x: number; y: number }) {
    const vb = this.#svg?.viewBox.baseVal;
    const c = at ?? { x: (vb?.x ?? 0) + (vb?.width ?? 0) / 2, y: (vb?.y ?? 0) + (vb?.height ?? 0) / 2 };
    this.view = zoomAt(this.view, f, c.x, c.y);
  }
  // Pixels per drawing unit, and a pointer's place in drawing units.
  #scale = () => this.#svg?.getScreenCTM?.()?.a || 1;
  #toDrawing(e: { clientX: number; clientY: number }) {
    const m = this.#svg?.getScreenCTM?.();
    return m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()) : { x: 0, y: 0 };
  }

  action = (box: HTMLElement) => {
    this.#svg = box.querySelector("svg");
    let pan: { id: number; x: number; y: number } | null = null;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || this.active) {
        e.preventDefault();
        this.#zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), this.#toDrawing(e));
      } else {
        this.hint = true;
        clearTimeout(this.#hintTimer);
        this.#hintTimer = setTimeout(() => { this.hint = false; }, 1400);
      }
    };
    const down = (e: PointerEvent) => {
      this.active = true;
      const t = e.target as Element;
      if (t.closest(".node, button")) return; // nodes drag themselves; buttons click
      pan = { id: e.pointerId, x: e.clientX, y: e.clientY };
      box.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!pan || e.pointerId !== pan.id) return;
      const s = this.#scale();
      this.view = { ...this.view, x: this.view.x + (e.clientX - pan.x) / s, y: this.view.y + (e.clientY - pan.y) / s };
      pan = { ...pan, x: e.clientX, y: e.clientY };
    };
    const up = () => { pan = null; };
    const leave = () => { if (!pan) this.active = false; };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { if (this.active) { this.active = false; e.stopPropagation(); } return; } // the first Esc only stops wheel zoom
      if (e.key === "+" || e.key === "=") this.zoomIn();
      else if (e.key === "-") this.zoomOut();
      else if (e.key === "0") this.fit();
      else return;
      e.preventDefault();
    };
    box.addEventListener("wheel", wheel, { passive: false });
    box.addEventListener("pointerdown", down);
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerup", up);
    box.addEventListener("pointercancel", up);
    box.addEventListener("pointerleave", leave);
    box.addEventListener("keydown", key);
    return { destroy: () => {
      clearTimeout(this.#hintTimer);
      box.removeEventListener("wheel", wheel); box.removeEventListener("pointerdown", down); box.removeEventListener("pointermove", move);
      box.removeEventListener("pointerup", up); box.removeEventListener("pointercancel", up); box.removeEventListener("pointerleave", leave);
      box.removeEventListener("keydown", key);
    } };
  };
}
