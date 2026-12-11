import { project, projection, unproject } from "./geometry.js";

const attribution = "https://www.esri.com/en-us/legal/terms/data-attributions";

export const basemaps = [
  { id: "atlas", label: "简图" },
  {
    id: "terrain",
    label: "地形",
    service: "World_Physical_Map",
    credit: "© Esri, USGS",
    title: "地形底图：Esri、USGS、NOAA",
    href: attribution,
  },
  {
    id: "satellite",
    label: "卫星",
    service: "World_Imagery",
    credit: "© Esri, Maxar",
    title: "卫星影像：Esri、Maxar、Earthstar Geographics",
    href: attribution,
  },
];

export function readBasemap() {
  try {
    const saved = localStorage.getItem("rail-basemap");
    if (basemaps.some((layer) => layer.id === saved)) return saved;
  } catch {}
  return "atlas";
}

export function createBasemap(svg, initialId, onStatus) {
  const image = document.createElementNS("http://www.w3.org/2000/svg", "image");
  image.setAttribute("preserveAspectRatio", "none");
  image.setAttribute("pointer-events", "none");
  image.setAttribute("aria-hidden", "true");
  svg.prepend(image);
  let id = "atlas";
  let token = 0;
  let timer = 0;
  let coverage = null;

  function emit(status) {
    onStatus?.(id, status);
  }

  function set(next) {
    id = basemaps.some((layer) => layer.id === next) ? next : "atlas";
    token++;
    clearTimeout(timer);
    coverage = null;
    svg.dataset.basemap = id;
    svg.closest(".map").dataset.basemap = id;
    delete svg.dataset.basemapStatus;
    if (id === "atlas") image.removeAttribute("href");
    emit(id === "atlas" ? "ready" : "loading");
    return id;
  }

  function misses(box) {
    if (!coverage) return true;
    const marginX = box.w * 0.08;
    const marginY = box.h * 0.08;
    const inside =
      box.x >= coverage.x + marginX &&
      box.y >= coverage.y + marginY &&
      box.x + box.w <= coverage.x + coverage.w - marginX &&
      box.y + box.h <= coverage.y + coverage.h - marginY;
    return !inside || box.w < coverage.viewW * 0.75;
  }

  function sync(box) {
    if (!box || id === "atlas" || !misses(box)) return;
    clearTimeout(timer);
    timer = setTimeout(() => load(box), 160);
  }

  function load(box) {
    const layer = basemaps.find((item) => item.id === id);
    if (!layer?.service || !misses(box)) return;
    const padX = box.w * 0.3;
    const padY = box.h * 0.3;
    const request = {
      x: box.x - padX,
      y: box.y - padY,
      w: box.w + padX * 2,
      h: box.h + padY * 2,
      viewW: box.w,
    };
    let [west, north] = unproject([request.x, request.y]);
    let [east, south] = unproject([
      request.x + request.w,
      request.y + request.h,
    ]);
    west = Math.max(-179.5, west);
    east = Math.min(179.5, east);
    south = Math.max(-85, south);
    north = Math.min(85, north);
    if (east - west < 0.02 || north - south < 0.02) return;
    const spanX = east - west;
    const spanY = north - south;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const targetW = Math.min(
      1600,
      Math.ceil((svg.clientWidth || 800) * dpr * 1.35),
    );
    const targetH = Math.min(
      1600,
      Math.ceil((svg.clientHeight || 600) * dpr * 1.35),
    );
    const aspect = spanX / spanY;
    const pixelW =
      aspect >= targetW / targetH
        ? targetW
        : Math.max(2, Math.round(targetH * aspect));
    const pixelH =
      aspect >= targetW / targetH
        ? Math.max(2, Math.round(targetW / aspect))
        : targetH;
    const [x, y] = project([west, north]);
    const placed = {
      ...request,
      x,
      y,
      w: spanX * projection.lonScale,
      h: spanY * projection.latScale,
    };
    const href =
      "https://server.arcgisonline.com/ArcGIS/rest/services/" +
      layer.service +
      "/MapServer/export?bbox=" +
      [west, south, east, north].map((value) => value.toFixed(5)).join("%2C") +
      "&bboxSR=4326&imageSR=4326&size=" +
      pixelW +
      "%2C" +
      pixelH +
      "&format=jpg&f=image";
    const generation = ++token;
    const probe = new Image();
    probe.onload = () => {
      if (generation !== token || id !== layer.id) return;
      image.setAttribute("x", placed.x);
      image.setAttribute("y", placed.y);
      image.setAttribute("width", placed.w);
      image.setAttribute("height", placed.h);
      image.setAttribute("href", href);
      coverage = request;
      svg.dataset.basemapStatus = "ready";
      emit("ready");
    };
    probe.onerror = () => {
      if (generation !== token || id !== layer.id) return;
      coverage = request;
      delete svg.dataset.basemapStatus;
      emit("error");
    };
    probe.src = href;
  }

  set(initialId);
  return { sync, set, get: () => id };
}
