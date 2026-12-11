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

const cacheName = "rail-basemap-v1";
const tilePixels = 512;
const maxTiles = 96;
const maxStored = 180;
const pixelH = Math.max(
  2,
  Math.round((tilePixels * projection.lonScale) / projection.latScale),
);

function tileSize(view, screen) {
  const raw = (view.w / Math.max(1, screen)) * tilePixels;
  const exp = Math.round(Math.log2(Math.max(8, raw)));
  return 2 ** Math.min(11, Math.max(3, exp));
}

function grid(view, size, pad) {
  const x0 = Math.floor((view.x - pad) / size);
  const y0 = Math.floor((view.y - pad) / size);
  const x1 = Math.floor((view.x + view.w + pad) / size);
  const y1 = Math.floor((view.y + view.h + pad) / size);
  const tiles = [];
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++)
      tiles.push({ size, x: tx * size, y: ty * size });
  }
  return tiles;
}

function plan(view, screen) {
  let size = tileSize(view, screen);
  let pad = Math.min(size, view.w, view.h) * 0.35;
  let tiles = grid(view, size, pad);
  while (tiles.length > 18 && size < 2048) {
    size *= 2;
    pad = Math.min(size, view.w, view.h) * 0.35;
    tiles = grid(view, size, pad);
  }
  return { size, tiles };
}

function placement(tile) {
  let [west, north] = unproject([tile.x, tile.y]);
  let [east, south] = unproject([tile.x + tile.size, tile.y + tile.size]);
  if (east < -179.5 || west > 179.5 || north < -85 || south > 85) return;
  west = Math.max(-179.5, west);
  east = Math.min(179.5, east);
  south = Math.max(-85, south);
  north = Math.min(85, north);
  if (east - west < 0.02 || north - south < 0.02) return;
  const [x, y] = project([west, north]);
  const [x2, y2] = project([east, south]);
  return { west, south, east, north, x, y, w: x2 - x, h: y2 - y };
}

function exportUrl(service, place) {
  return (
    "https://server.arcgisonline.com/ArcGIS/rest/services/" +
    service +
    "/MapServer/export?bbox=" +
    [place.west, place.south, place.east, place.north]
      .map((value) => value.toFixed(5))
      .join("%2C") +
    "&bboxSR=4326&imageSR=4326&size=" +
    tilePixels +
    "%2C" +
    pixelH +
    "&format=jpg&f=image"
  );
}

const tileKey = (service, tile) =>
  service + "/" + tile.size + "/" + tile.x + "/" + tile.y;

export function createBasemap(svg, initialId, onStatus) {
  const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
  group.setAttribute("id", "g-basemap");
  group.setAttribute("aria-hidden", "true");
  group.setAttribute("pointer-events", "none");
  svg.prepend(group);
  const memory = new Map();
  const primed = new Set();
  const waiting = [];
  let id = "atlas";
  let view = null;
  let timer = 0;
  let active = 0;
  let signature = "";
  let reported = "";

  function emit(status) {
    const mark = id + ":" + status;
    if (reported === mark) return;
    reported = mark;
    if (status === "ready" && id !== "atlas")
      svg.dataset.basemapStatus = "ready";
    else delete svg.dataset.basemapStatus;
    onStatus?.(id, status);
  }

  function current() {
    return basemaps.find((item) => item.id === id);
  }

  function intersects(entry, box) {
    return (
      entry.x < box.x + box.w &&
      entry.x + entry.w > box.x &&
      entry.y < box.y + box.h &&
      entry.y + entry.h > box.y
    );
  }

  function parentOf(service, tile) {
    let size = tile.size * 2;
    while (size <= 4096) {
      const parent = {
        size,
        x: Math.floor(tile.x / size) * size,
        y: Math.floor(tile.y / size) * size,
      };
      const hit = memory.get(tileKey(service, parent));
      if (hit?.url) return hit;
      size *= 2;
    }
  }

  function reveal(box) {
    const service = current()?.service;
    if (!service || !box) {
      signature = "";
      return false;
    }
    const { size, tiles } = plan(box, svg.clientWidth || 800);
    const show = new Set();
    for (const tile of tiles) {
      const hit = memory.get(tileKey(service, tile));
      if (hit?.url) show.add(hit);
      else {
        const parent = parentOf(service, tile);
        if (parent) show.add(parent);
      }
    }
    const finer = [];
    for (const entry of memory.values()) {
      if (
        entry.service === service &&
        entry.url &&
        entry.size < size &&
        intersects(entry, box)
      )
        finer.push(entry);
    }
    if (finer.length <= 40) for (const entry of finer) show.add(entry);
    const ordered = [...show].sort(
      (a, b) => b.size - a.size || a.y - b.y || a.x - b.x,
    );
    const next = ordered.map((entry) => entry.key).join("|");
    if (next !== signature) {
      signature = next;
      for (const entry of memory.values()) {
        if (entry.el && !show.has(entry))
          entry.el.setAttribute("display", "none");
      }
      for (const entry of ordered) {
        if (!entry.el) {
          entry.el = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "image",
          );
          entry.el.setAttribute("preserveAspectRatio", "none");
          entry.el.setAttribute("pointer-events", "none");
          group.append(entry.el);
        }
        entry.el.setAttribute("href", entry.url);
        entry.el.setAttribute("x", entry.x);
        entry.el.setAttribute("y", entry.y);
        entry.el.setAttribute("width", entry.w);
        entry.el.setAttribute("height", entry.h);
        entry.el.removeAttribute("display");
        group.append(entry.el);
        memory.delete(entry.key);
        memory.set(entry.key, entry);
      }
    }
    if (memory.size > maxTiles) {
      for (const entry of memory.values()) {
        if (memory.size <= maxTiles) break;
        if (entry.status === "loading" || show.has(entry)) continue;
        entry.el?.remove();
        if (entry.url) URL.revokeObjectURL(entry.url);
        memory.delete(entry.key);
      }
    }
    const covered = grid(box, size, 0).every((tile) => {
      const hit = memory.get(tileKey(service, tile));
      return hit?.url || hit?.status === "error" || parentOf(service, tile);
    });
    if (covered && show.size) {
      primed.add(id);
      emit("ready");
    } else if (covered) emit("error");
    return primed.has(id);
  }

  function pump() {
    while (active < 4 && waiting.length) {
      const task = waiting.shift();
      active++;
      task().finally(() => {
        active--;
        pump();
      });
    }
  }

  async function blobFor(href) {
    if ("caches" in window) {
      try {
        const store = await caches.open(cacheName);
        const hit = await store.match(href);
        if (hit) return URL.createObjectURL(await hit.blob());
      } catch {}
    }
    const response = await fetch(href);
    if (!response.ok) throw new Error(String(response.status));
    if ("caches" in window) {
      try {
        const store = await caches.open(cacheName);
        await store.put(href, response.clone());
        const keys = await store.keys();
        if (keys.length > maxStored) await store.delete(keys[0]);
      } catch {}
    }
    return URL.createObjectURL(await response.blob());
  }

  function requestMissing(box) {
    const service = current()?.service;
    if (!service || !box) return;
    for (const tile of plan(box, svg.clientWidth || 800).tiles) {
      const key = tileKey(service, tile);
      const existing = memory.get(key);
      if (existing?.url || existing?.status === "loading") continue;
      if (existing?.status === "error" && Date.now() - existing.at < 20000)
        continue;
      const place = placement(tile);
      if (!place) continue;
      const entry = {
        key,
        service,
        size: tile.size,
        x: place.x,
        y: place.y,
        w: place.w,
        h: place.h,
        status: "loading",
        at: Date.now(),
      };
      memory.set(key, entry);
      const href = exportUrl(service, place);
      waiting.push(async () => {
        try {
          entry.url = await blobFor(href);
          entry.status = "ok";
        } catch {
          entry.status = "error";
        }
        entry.at = Date.now();
        if (current()?.service === service) reveal(view);
      });
    }
    pump();
  }

  function sync(box) {
    if (!box) return;
    view = box;
    if (id === "atlas") return;
    reveal(box);
    clearTimeout(timer);
    timer = setTimeout(() => requestMissing(view), 80);
  }

  function set(next) {
    id = basemaps.some((item) => item.id === next) ? next : "atlas";
    clearTimeout(timer);
    signature = "";
    reported = "";
    svg.dataset.basemap = id;
    svg.closest(".map").dataset.basemap = id;
    if (id === "atlas") {
      group.setAttribute("display", "none");
      emit("ready");
      return id;
    }
    group.removeAttribute("display");
    if (view) {
      reveal(view);
      requestMissing(view);
    }
    if (!reported) emit("loading");
    return id;
  }

  set(initialId);
  return { sync, set, get: () => id };
}
