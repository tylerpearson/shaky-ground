// The drawer at the foot of the stage: one frame for the block panel and the building
// card. This module is only the mechanics (which view, open or closed, reachable or
// inert); app.css draws the frame and the slide, block.js supplies what goes inside.
// While it is open, body[data-drawer] names the view, for the phone layout in app.css.
const phone = matchMedia("(max-width: 820px)");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

// frame: the map's frame. On the phone, opening scrolls it to the top of the viewport, so
// the map and the drawer under it are seen together.
export function createDrawer(el, { frame = null } = {}) {
  // The same number as covers, as --drawer-covers on the stage, so app.css can keep
  // MapLibre's bottom-right controls (the credits) above the open drawer.
  const publish = () => el.parentElement.style.setProperty("--drawer-covers", `${drawer.covers}px`);
  const drawer = {
    el,
    get isOpen() {
      return "open" in el.dataset;
    },
    // The stage pixels the open drawer covers at the bottom (none on the phone, where it is
    // a block in the page flow). The drawer is as tall as its content (app.css caps it), so
    // this is measured at the call: ask after the content is in.
    get covers() {
      return this.isOpen && !phone.matches ? el.offsetHeight : 0;
    },
    // view: "block" or "card". Replaces whatever the drawer held, from its top.
    open(view, content, { label } = {}) {
      el.dataset.view = view;
      el.replaceChildren(content);
      el.scrollTop = 0;
      if (label) el.setAttribute("aria-label", label);
      el.inert = false;
      el.dataset.open = "";
      document.body.dataset.drawer = view;
      publish();
      if (phone.matches && frame) frame.scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth", block: "start" });
    },
    // The content stays in place while the frame slides away.
    close() {
      delete el.dataset.open;
      delete document.body.dataset.drawer;
      el.inert = true;
      publish();
    },
  };
  // Its height follows its content and the window.
  new ResizeObserver(publish).observe(el);
  phone.addEventListener("change", publish);
  return drawer;
}
