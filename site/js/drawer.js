// The drawer at the foot of the stage: one frame for the block panel and the building
// card. This module is only the mechanics (which view, open or closed, reachable or
// inert); app.css draws the frame and the slide, block.js supplies what goes inside.
const phone = matchMedia("(max-width: 820px)");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

export function createDrawer(el) {
  return {
    el,
    get isOpen() {
      return "open" in el.dataset;
    },
    // The stage pixels the open drawer covers at the bottom (none on the phone, where it is
    // a block in the page flow).
    get covers() {
      return this.isOpen && !phone.matches ? el.offsetHeight : 0;
    },
    // view: "block" or "card". Replaces whatever the drawer held.
    open(view, content, { label } = {}) {
      el.dataset.view = view;
      el.replaceChildren(content);
      if (label) el.setAttribute("aria-label", label);
      el.inert = false;
      el.dataset.open = "";
      if (phone.matches) el.scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth", block: "nearest" });
    },
    // The content stays in place while the frame slides away.
    close() {
      delete el.dataset.open;
      el.inert = true;
    },
  };
}
