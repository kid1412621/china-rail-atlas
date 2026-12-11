import { bounds } from "./geometry.js";

const doubleTapDelay = 320;
const doubleTapRadius = 28;
const tapMoveTolerance = 4;
const zoomInLimit = 256;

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
  const clampWidth = (w) =>
    Math.max(home.w / zoomInLimit, Math.min(home.w * 2, w));
  function zoom(f, ax = 0.5, ay = 0.5) {
    const w = clampWidth(box.w * f),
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
    tapRoute,
    lastTap,
    tapTimer;
  function clearTap() {
    clearTimeout(tapTimer);
    lastTap = undefined;
  }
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
  function begin(tapZoom = false, time = 0) {
    gesture = fingers.size
      ? {
          start: sample(),
          view: { ...box },
          rect: svg.getBoundingClientRect(),
          tapZoom,
          time,
        }
      : null;
  }
  svg.onpointerdown = (e) => {
    if (e.button !== 0 || fingers.size >= 2) return;
    let tapZoom = false;
    if (!fingers.size) {
      moved = false;
      tapRoute = e.target.closest("[data-route]")?.dataset.route;
      tapZoom =
        e.pointerType === "touch" &&
        Boolean(
          lastTap &&
          e.timeStamp - lastTap.time <= doubleTapDelay &&
          Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) <=
            doubleTapRadius,
        );
    } else {
      moved = true;
      tapRoute = null;
    }
    clearTap();
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    svg.setPointerCapture(e.pointerId);
    begin(tapZoom, e.timeStamp);
  };
  svg.onpointermove = (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = sample();
    const { start, view, rect, tapZoom } = gesture;
    if (!moved && Math.hypot(p.x - start.x, p.y - start.y) < tapMoveTolerance)
      return;
    moved = true;
    const w = tapZoom
      ? clampWidth(view.w * Math.exp((p.y - start.y) / 150))
      : start.span
        ? clampWidth((view.w * start.span) / p.span)
        : view.w;
    const h = (w * view.h) / view.w;
    // During a double-tap drag, keep the map point under the second tap fixed.
    const anchor = tapZoom ? start : p;
    box = {
      x:
        view.x +
        ((start.x - rect.left) * view.w - (anchor.x - rect.left) * w) /
          rect.width,
      y:
        view.y +
        ((start.y - rect.top) * view.h - (anchor.y - rect.top) * h) /
          rect.height,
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
    const firstTouchTap =
      e.pointerType === "touch" &&
      !gesture.tapZoom &&
      e.timeStamp - gesture.time <= doubleTapDelay;
    if (e.type !== "pointerup") {
      moved = true;
      clearTap();
    }
    if (pendingFrame) {
      cancelAnimationFrame(pendingFrame);
      pendingFrame = 0;
    }
    begin();
    if (!fingers.size && !moved) {
      const route = tapRoute;
      if (firstTouchTap) {
        lastTap = { x: e.clientX, y: e.clientY, time: e.timeStamp };
        tapTimer = setTimeout(() => {
          clearTap();
          if (route != null) onPick(Number(route));
        }, doubleTapDelay);
      } else if (route != null) {
        onPick(Number(route));
        return;
      }
    }
    draw();
  }
  svg.onpointerup = svg.onpointercancel = svg.onlostpointercapture = end;

  new ResizeObserver(resize).observe(svg);
  resize();
  return {
    zoom,
    reset() {
      clearTap();
      box = { ...home };
    },
    focus(points, padding) {
      clearTap();
      const target = fit(bounds(points, padding));
      const w = Math.max(target.w, home.w / zoomInLimit);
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
