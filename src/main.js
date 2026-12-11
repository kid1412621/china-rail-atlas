import { hubs } from "./data/hubs.js";
import { setupTheme } from "./ui/theme.js";
import { renderList, renderDetail } from "./ui/sidebar.js";
import "./styles/layout.css";
import "./styles/themes.css";
import { passenger, parseTrains } from "./data/passengers.js";
import boundariesUrl from "./data/boundaries.json?url&no-inline";
import connectedUrl from "./data/connected.json?url&no-inline";
import stationsUrl from "./data/stations.json?url&no-inline";
import timetableUrl from "./data/timetable.json?url&no-inline";
import {
  official,
  routes,
  mapRoutes,
  openingYear,
  key,
  stopList,
  normalize,
  trainCount,
  git,
  speeds,
  createShapes,
} from "./data/atlas.js";
import { hasNumber } from "./data/train-search.js";
import { dashArray, project } from "./map/geometry.js";
import { createBasemap, readBasemap, basemaps } from "./map/basemap.js";
import { createMapRenderer } from "./map/render.js";
import { createViewport } from "./map/viewport.js";

const $ = (id) => document.getElementById(id);
const svg = $("chart");
for (const swatch of document.querySelectorAll("[data-dash-style]")) {
  swatch.setAttribute("stroke-dasharray", dashArray(swatch.dataset.dashStyle));
}
const enabled = new Set(speeds);
$("coverage").textContent =
  "线路核对日期 " +
  official.asOf +
  "。收录 " +
  routes.length +
  " 条线路或区段。客运车次快照日期 " +
  passenger.asOf +
  "，共 " +
  trainCount.toLocaleString("zh-CN") +
  " 项记录。";
$("gitsrc").href = git;
$("scheduleSrc").href = passenger.source;
$("stationSrc").href = passenger.stationSource;
$("connectedDownload").href = connectedUrl;
setupTheme($("theme"));
const initialBasemap = readBasemap();
function showBasemapCredit(id, status) {
  const credit = $("basemapCredit");
  const layer = basemaps.find((item) => item.id === id);
  if (!layer?.credit) {
    credit.hidden = true;
    return;
  }
  credit.hidden = false;
  credit.href = layer.href;
  credit.title = layer.title || layer.credit;
  credit.textContent = status === "error" ? "影像暂时无法加载" : layer.credit;
}
for (const button of document.querySelectorAll("#layers button")) {
  button.setAttribute(
    "aria-pressed",
    String(button.dataset.basemap === initialBasemap),
  );
}
showBasemapCredit(initialBasemap, "ready");
const yearSelect = $("openingYear");
const years = [...new Set(routes.map(openingYear).filter(Boolean))].sort(
  (a, b) => b - a,
);
for (const year of years) yearSelect.add(new Option(year + " 年", year));
if (routes.some((r) => !openingYear(r)))
  yearSelect.add(new Option("年份待核实", "unknown"));
function matchesOpeningYear(route) {
  const selected = yearSelect.value;
  const year = openingYear(route);
  return (
    !selected ||
    (selected === "unknown" ? year === null : year === Number(selected))
  );
}
let chosen = null,
  visible = [],
  mode = "routes",
  selectedTrain = null,
  limit = 50;
let tripPoints = [],
  tripNames = [],
  tripGeometry = [],
  tripSegments = [],
  request = 0,
  tripStatus = "";
let shapes, viewport;
let trains, stations, passengerLoad;

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Unable to load " + url);
  return response.json();
}

function loadPassengers() {
  passengerLoad ??= Promise.all([
    fetchJson(timetableUrl),
    fetchJson(stationsUrl),
  ])
    .then(([rows, locations]) => {
      trains = parseTrains(rows);
      stations = locations;
    })
    .catch(() => {})
    .finally(() => {
      passengerLoad = null;
    });
  return passengerLoad;
}

async function showTrainResults(index) {
  const generation = request;
  if (!trains) {
    const loading = loadPassengers();
    sync();
    await loading;
    if (generation !== request || mode !== "trains") return;
  }
  const term = normalize($("search").value);
  const found =
    index === undefined
      ? term && trains?.find((t) => hasNumber(t, term))
      : trains?.[index];
  if (found) pickTrain(found);
  else sync();
}

function sync() {
  const trainView = mode === "trains";
  const query = normalize($("search").value);
  const term = trainView ? query : query.replace(/站$/, "") || query;
  const hubStations = hubs[term];
  $("speedPanel").hidden = trainView;
  visible = mapRoutes.filter((route) => {
    if (trainView) {
      return (
        !route.project &&
        (!selectedTrain ||
          (tripPoints.length < 2 &&
            !tripGeometry.length &&
            (selectedTrain.routeNames || []).includes(route.name)))
      );
    }
    const included = route.project
      ? $(route.project + "Toggle").checked
      : enabled.has(key(route)) && matchesOpeningYear(route);
    return (
      included &&
      (!term ||
        hubStations?.some((station) => route.cities.includes(station)) ||
        [
          route.name,
          ...route.cities,
          ...stopList(route),
          ...(route.aliases || []),
        ].some((name) => normalize(name).includes(term)))
    );
  });
  if (!visible.includes(chosen)) chosen = null;
  renderList({
    term,
    trainView,
    visible,
    chosen,
    selectedTrain,
    enabled,
    limit,
    trains,
    loadingTrains: Boolean(passengerLoad),
  });
  renderDetail({
    chosen,
    selectedTrain,
    tripStatus,
    shapes,
    onClose: () => {
      clearPick();
      sync();
    },
  });
  viewport.redraw();
}
function changeFilter(e) {
  const b = e.target.closest("[data-speed]");
  if (!b) return;
  const s = Number(b.dataset.speed);
  enabled.has(s) ? enabled.delete(s) : enabled.add(s);
  sync();
  $("filters")
    .querySelector('[data-speed="' + s + '"]')
    .focus({ preventScroll: true });
}
yearSelect.onchange = () => {
  clearPick();
  sync();
};
$("filters").onclick = changeFilter;
$("all").onclick = () => {
  speeds.forEach((s) => enabled.add(s));
  sync();
};
function clearPick() {
  selectedTrain = null;
  chosen = null;
  tripNames = [];
  tripPoints = [];
  tripGeometry = [];
  tripSegments = [];
  request++;
}
function setMode(m) {
  clearPick();
  mode = m;
  limit = 50;
  $("search").value = "";
  $("hub").value = "";
  if (m === "trains") showTrainResults();
  else sync();
}
$("routeMode").onclick = () => setMode("routes");
$("trainMode").onclick = () => setMode("trains");
$("search").oninput = () => {
  $("hub").value = "";
  clearPick();
  limit = 50;
  const q = normalize($("search").value);
  if (/^[A-Z0-9]/.test(q)) mode = "trains";
  else if (q && routes.some((r) => normalize(r.name).includes(q)))
    mode = "routes";
  if (mode === "trains") showTrainResults();
  else sync();
};
function linkedRouteSegment(route, from, to) {
  const source = route.cities.indexOf(from),
    destination = route.cities.indexOf(to);
  if (source < 0 || destination < 0 || source === destination) return;
  const shape = shapes.get(route);
  if (!shape.gis) return;
  const anchorIndex = (stationIndex) => {
    const [x, y] = shape.anchors[stationIndex];
    return shape.points.findIndex((p) => p[0] === x && p[1] === y);
  };
  const start = anchorIndex(source),
    end = anchorIndex(destination);
  if (start < 0 || end < 0 || start === end) return;
  const low = Math.min(start, end),
    high = Math.max(start, end);
  const observed = shape.observed.slice(low, high);
  if (observed.some(Boolean))
    return { points: shape.points.slice(low, high + 1), observed };
}

function fallbackTrip(t) {
  const associated = routes.filter((route) =>
    t.routeNames?.includes(route.name),
  );
  return tripNames.slice(1).map((to, i) => {
    const matched = associated
      .map((route) => linkedRouteSegment(route, tripNames[i], to))
      .filter(Boolean);
    return matched.length === 1
      ? matched[0]
      : { points: [tripPoints[i], tripPoints[i + 1]], observed: [] };
  });
}

function drawTrain(t) {
  tripPoints = [];
  tripNames = [];
  for (const n of t.stops || []) {
    const ll = stations[n];
    if (!ll) continue;
    tripNames.push(n);
    tripPoints.push(project(ll));
  }
  const count = t.stops?.length || 0;
  if (tripPoints.length < 2 && !(t.routeNames || []).length) {
    const endpoints = [t.origin, t.destination].filter((n) => stations[n]);
    if (endpoints.length === 2) {
      tripNames = endpoints;
      tripPoints = endpoints.map((n) => project(stations[n]));
    }
  }
  if (tripGeometry.length > 1) {
    tripStatus =
      "时刻表配套轨迹 · " + (count ? "经停 " + count + " 站" : "站序待补");
    viewport.focus(tripGeometry, 14);
  } else if (tripPoints.length >= 2) {
    tripSegments = fallbackTrip(t);
    tripStatus = tripSegments.some((segment) => segment.observed.some(Boolean))
      ? "部分区间沿已匹配线路轨迹 · 点线为站间示意"
      : count && tripNames.every((n) => t.stops.includes(n))
        ? "停站连线示意 · 已定位 " + tripPoints.length + "/" + count + " 站"
        : "仅示意始发与终到，完整经停路径待补。";
    viewport.focus(
      tripSegments.flatMap((segment) => segment.points),
      14,
    );
  } else {
    const sections = (t.routeNames || []).flatMap((n) =>
      routes.filter((r) => r.name === n).flatMap((r) => shapes.get(r).points),
    );
    tripStatus = count
      ? "经停表已加载，地图定位点不足。"
      : "当前仅有车次及已收录区段资料。";
    if (sections.length) {
      viewport.focus(sections, 18);
      tripStatus += " 地图显示已关联的线路区段。";
    }
  }
  sync();
}
async function pickTrain(t) {
  clearPick();
  mode = "trains";
  selectedTrain = t;
  const generation = request;
  drawTrain(t);
  if (passenger.fetchShape) {
    passenger
      .fetchShape(t)
      .then((ll) => {
        if (generation !== request || !Array.isArray(ll) || ll.length < 2)
          return;
        tripGeometry = ll.map(project);
        drawTrain(t);
      })
      .catch(() => {});
  }
  if (!t.stops?.length && passenger.fetchStops) {
    tripStatus = "正在读取经停表…";
    sync();
    try {
      const stops = await passenger.fetchStops(t);
      if (generation !== request) return;
      if (stops?.length) t.stops = stops;
      drawTrain(t);
    } catch {
      if (generation === request) {
        tripStatus = "经停表暂时无法读取。";
        sync();
      }
    }
  }
}
function listClick(e) {
  if (e.target.closest("#retryTrains")) {
    showTrainResults();
    return;
  }
  if (e.target.closest("#more")) {
    limit += 50;
    sync();
    return;
  }
  const train = e.target.closest("[data-train]");
  if (train) {
    const index = Number(train.dataset.train);
    clearPick();
    mode = "trains";
    $("search").value = train.dataset.number ?? trains[index].number;
    showTrainResults(index);
    return;
  }
  const b = e.target.closest("[data-route]");
  if (b) pick(mapRoutes[Number(b.dataset.route)], true);
}
$("list").onclick = listClick;
$("detail").addEventListener("click", listClick);
function pick(r, focus) {
  if (selectedTrain) return;
  if (mode === "trains") {
    mode = "routes";
    $("search").value = "";
  }
  chosen = r;
  if (focus) {
    viewport.focus(shapes.get(r).extent, 18);
  }
  sync();
}
$("badges").onclick = (e) => {
  const b = e.currentTarget;
  b.setAttribute(
    "aria-pressed",
    String(b.getAttribute("aria-pressed") !== "true"),
  );
  viewport.redraw();
};

const mapControls = [
  "all",
  "openingYear",
  "constructionToggle",
  "planningToggle",
  "hub",
  "routeMode",
  "trainMode",
  "search",
  "badges",
  "plus",
  "minus",
  "reset",
].map($);
mapControls.push(...document.querySelectorAll("#layers button"));

async function startMap() {
  for (const control of mapControls) control.disabled = true;
  $("list").innerHTML = '<p class="empty" role="status">正在读取线路地图…</p>';
  let data;
  try {
    data = await Promise.all([
      fetchJson(connectedUrl),
      fetchJson(boundariesUrl),
    ]);
  } catch {
    $("list").innerHTML =
      '<p class="empty">线路地图暂时无法读取。 <button id="retryMap">重试</button></p>';
    $("retryMap").onclick = startMap;
    return;
  }
  const [connected, boundaries] = data;
  shapes = createShapes(connected);
  const render = createMapRenderer(svg, boundaries, shapes);
  const basemap = createBasemap(svg, initialBasemap, showBasemapCredit);
  viewport = createViewport(
    svg,
    routes.flatMap((route) => shapes.get(route).anchors),
    (box, zoomLevel) => {
      basemap.sync(box);
      render(box, {
        zoomLevel,
        visible,
        chosen,
        selectedTrain,
        tripPoints,
        tripNames,
        tripGeometry,
        tripSegments,
        showBadges: $("badges").getAttribute("aria-pressed") === "true",
      });
    },
    (index) => pick(mapRoutes[index], false),
  );
  $("layers").onclick = (event) => {
    const button = event.target.closest("[data-basemap]");
    if (!button || button.dataset.basemap === basemap.get()) return;
    const next = basemap.set(button.dataset.basemap);
    try {
      localStorage.setItem("rail-basemap", next);
    } catch {}
    for (const item of document.querySelectorAll("#layers button")) {
      item.setAttribute("aria-pressed", String(item === button));
    }
    viewport.redraw();
  };
  for (const control of mapControls) control.disabled = false;
  sync();
}

for (const city of Object.keys(hubs)) $("hub").add(new Option(city, city));
$("hub").onchange = () => {
  const city = $("hub").value;
  const stations = hubs[city];
  clearPick();
  mode = "routes";
  $("search").value = city;
  if (stations) {
    const anchors = mapRoutes
      .flatMap((route) =>
        route.cities.flatMap((station, i) =>
          stations.includes(station) ? [shapes.get(route).anchors[i]] : [],
        ),
      )
      .filter(Boolean);
    if (anchors.length) viewport.focus(anchors, 4);
  } else {
    viewport.reset();
  }
  sync();
};
$("planningToggle").onchange = sync;
$("constructionToggle").onchange = sync;
$("openAbout").onclick = () => $("about").showModal();
$("closeAbout").onclick = () => $("about").close();
$("plus").onclick = () => viewport.zoom(0.72);
$("minus").onclick = () => viewport.zoom(1 / 0.72);
$("reset").onclick = () => {
  viewport.reset();
  if ($("hub").value) $("search").value = "";
  $("hub").value = "";
  clearPick();
  if (mode === "trains") {
    mode = "routes";
    $("search").value = "";
  }
  sync();
};
startMap();
