import { bounds } from "./geometry.js";

export function createViewport(svg, points, render, onPick) {
  let box, home;
  const draw = () => render(box, home.w / box.w);
  function fit(b) {
    const aspect = (svg.clientWidth || 1) / (svg.clientHeight || 1),
      w = Math.max(b.w, b.h * aspect),
      h = w / aspect;
    return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h };
  }
  function resize() {
    const wasHome =
      !home ||
      !box ||
      ["x", "y", "w", "h"].every((k) => Math.abs(box[k] - home[k]) < 1e-5);
    const previousHome = home;
    home = fit(bounds(points, 28));
    if (wasHome) {
      box = { ...home };
    } else {
      const ratio = box.w / previousHome.w,
        w = home.w * ratio,
        h = home.h * ratio;
      box = { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
    }
    draw();
  }
  function zoom(f, ax = 0.5, ay = 0.5) {
    const w = Math.max(home.w / 64, Math.min(home.w * 2, box.w * f)),
      h = (w * box.h) / box.w;
    box = { x: box.x + (box.w - w) * ax, y: box.y + (box.h - h) * ay, w, h };
    draw();
  }
  svg.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const b = svg.getBoundingClientRect();
      zoom(
        Math.exp(Math.max(-300, Math.min(300, e.deltaY)) * 0.002),
        (e.clientX - b.left) / b.width,
        (e.clientY - b.top) / b.height,
      );
    },
    { passive: false },
  );
  const fingers = new Map();
  let gesture = null,
    moved = false,
    pendingFrame = 0,
    tapRoute;
  function sample() {
    const [a, b] = [...fingers.values()];
    return b
      ? {
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        }
      : { ...a, span: 0 };
  }
  function begin() {
    gesture = fingers.size
      ? { start: sample(), view: { ...box }, rect: svg.getBoundingClientRect() }
      : null;
  }
  svg.onpointerdown = (e) => {
    if (e.button !== 0 || fingers.size >= 2) return;
    if (!fingers.size) {
      moved = false;
      tapRoute = e.target.closest("[data-route]")?.dataset.route;
    } else {
      moved = true;
      tapRoute = null;
    }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    svg.setPointerCapture(e.pointerId);
    begin();
  };
  svg.onpointermove = (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = sample(),
      { start, view, rect } = gesture;
    if (!moved && Math.hypot(p.x - start.x, p.y - start.y) < 4) return;
    moved = true;
    const w = start.span
        ? Math.max(
            home.w / 64,
            Math.min(home.w * 2, (view.w * start.span) / p.span),
          )
        : view.w,
      h = (w * view.h) / view.w;
    box = {
      x:
        view.x +
        ((start.x - rect.left) * view.w - (p.x - rect.left) * w) / rect.width,
      y:
        view.y +
        ((start.y - rect.top) * view.h - (p.y - rect.top) * h) / rect.height,
      w,
      h,
    };
    if (!pendingFrame)
      pendingFrame = requestAnimationFrame(() => {
        pendingFrame = 0;
        svg.setAttribute("viewBox", [box.x, box.y, box.w, box.h].join(" "));
      });
  };
  function end(e) {
    if (!fingers.delete(e.pointerId)) return;
    if (e.type !== "pointerup") moved = true;
    if (pendingFrame) {
      cancelAnimationFrame(pendingFrame);
      pendingFrame = 0;
    }
    begin();
    if (!fingers.size && !moved && tapRoute != null) onPick(Number(tapRoute));
    else draw();
  }
  svg.onpointerup = svg.onpointercancel = svg.onlostpointercapture = end;

  new ResizeObserver(resize).observe(svg);
  resize();
  return {
    zoom,
    reset() {
      box = { ...home };
    },
    focus(points, padding) {
      const target = fit(bounds(points, padding));
      const w = Math.max(target.w, home.w / 64);
      const h = (w * target.h) / target.w;
      box = {
        x: target.x + (target.w - w) / 2,
        y: target.y + (target.h - h) / 2,
        w,
        h,
      };
    },
    redraw: draw,
  };
}
