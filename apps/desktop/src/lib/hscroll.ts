/** A strip that scrolls sideways with no scroll bar (page tabs, side-chat tabs): a mouse wheel turns into sideways
 *  scrolling. 2026-12-14: the strips' Windows scroll bar came and went as tabs opened, and the strip jumped in height. */
export function wheelSideways(e: WheelEvent) {
  const el = e.currentTarget as HTMLElement;
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
  el.scrollLeft += e.deltaY;
  e.preventDefault();
}
