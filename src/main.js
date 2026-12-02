import { setupTheme } from "./ui/theme.js";
import { renderList, renderDetail } from "./ui/sidebar.js";
import "./styles/layout.css";
import "./styles/themes.css";
import { passenger } from "./data/passengers.js";
import {
  official,
  routes,
  openingYear,
  key,
  stopList,
  normalize,
  trains,
  git,
  speeds,
  coord,
  shapes,
} from "./data/atlas.js";
import { hasNumber } from "./data/train-search.js";
import { project } from "./map/geometry.js";
import { createMapRenderer } from "./map/render.js";
import { createViewport } from "./map/viewport.js";

const $ = (id) => document.getElementById(id);
const svg = $("chart");
const enabled = new Set(speeds);
$("coverage").textContent =
  "线路核对日期 " +
  official.asOf +
  "。收录 " +
  routes.length +
  " 条线路或区段。客运车次快照日期 " +
  passenger.asOf +
  "，共 " +
  trains.length.toLocaleString("zh-CN") +
  " 项记录。";
$("gitsrc").href = git;
$("scheduleSrc").href = passenger.source;
$("stationSrc").href = passenger.stationSource;
setupTheme($("theme"));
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
  request = 0,
  tripStatus = "";
function sync() {
  const term = normalize($("search").value);
  const trainView = mode === "trains";
  $("speedPanel").hidden = trainView;
  visible = routes.filter(
    (r) =>
      (trainView || enabled.has(key(r))) &&
      (trainView
        ? !selectedTrain ||
          (tripPoints.length < 2 &&
            !tripGeometry.length &&
            (selectedTrain.routeNames || []).includes(r.name))
        : matchesOpeningYear(r) &&
          (!term ||
            [r.name, ...r.cities, ...stopList(r), ...(r.aliases || [])].some(
              (n) => normalize(n).includes(term),
            ))),
  );
  if (!visible.includes(chosen)) chosen = null;
  renderList({
    term,
    trainView,
    visible,
    chosen,
    selectedTrain,
    enabled,
    limit,
  });
  renderDetail({
    chosen,
    selectedTrain,
    tripStatus,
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
  request++;
}
function setMode(m) {
  clearPick();
  mode = m;
  limit = 50;
  $("search").value = "";
  sync();
}
$("routeMode").onclick = () => setMode("routes");
$("trainMode").onclick = () => setMode("trains");
$("search").oninput = () => {
  clearPick();
  limit = 50;
  const q = normalize($("search").value);
  if (/^[A-Z0-9]/.test(q)) mode = "trains";
  else if (q && routes.some((r) => normalize(r.name).includes(q)))
    mode = "routes";
  sync();
  if (mode === "trains" && q) {
    const found = trains.find((t) => hasNumber(t, q));
    if (found) pickTrain(found);
  }
};
function drawTrain(t) {
  tripPoints = [];
  tripNames = [];
  for (const n of t.stops || []) {
    const ll = passenger.stations[n];
    if (!ll) continue;
    tripNames.push(n);
    tripPoints.push(project(ll));
  }
  const count = t.stops?.length || 0;
  if (tripPoints.length < 2 && !(t.routeNames || []).length) {
    const endpoints = [t.origin, t.destination].filter(
      (n) => passenger.stations[n],
    );
    if (endpoints.length === 2) {
      tripNames = endpoints;
      tripPoints = endpoints.map((n) => project(passenger.stations[n]));
    }
  }
  if (tripGeometry.length > 1) {
    tripStatus =
      "时刻表配套轨迹 · " + (count ? "经停 " + count + " 站" : "站序待补");
    viewport.focus(tripGeometry, 14);
  } else if (tripPoints.length >= 2) {
    tripStatus =
      count && tripNames.every((n) => t.stops.includes(n))
        ? "停站连线示意 · 已定位 " + tripPoints.length + "/" + count + " 站"
        : "仅示意始发与终到，完整经停路径待补。";
    viewport.focus(tripPoints, 14);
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
  if (e.target.closest("#more")) {
    limit += 50;
    sync();
    return;
  }
  const train = e.target.closest("[data-train]");
  if (train) {
    const t = trains[Number(train.dataset.train)];
    $("search").value = t.number;
    pickTrain(t);
    return;
  }
  const b = e.target.closest("[data-route]");
  if (b) pick(routes[Number(b.dataset.route)], true);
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

const render = createMapRenderer(svg);
const points = [...new Set(routes.flatMap((route) => route.cities))].map(
  (city) => coord[city],
);
const viewport = createViewport(
  svg,
  points,
  (box) =>
    render(box, {
      visible,
      chosen,
      selectedTrain,
      tripPoints,
      tripNames,
      tripGeometry,
      showBadges: $("badges").getAttribute("aria-pressed") === "true",
    }),
  (index) => pick(routes[index], false),
);

$("openAbout").onclick = () => $("about").showModal();
$("closeAbout").onclick = () => $("about").close();
$("plus").onclick = () => viewport.zoom(0.72);
$("minus").onclick = () => viewport.zoom(1 / 0.72);
$("reset").onclick = () => {
  viewport.reset();
  clearPick();
  if (mode === "trains") {
    mode = "routes";
    $("search").value = "";
  }
  sync();
};
sync();
