import {
  routes,
  mapRoutes,
  projects,
  routeColor,
  official,
  speeds,
  colors,
  key,
  stopList,
  services,
  git,
  openingYear,
  normalize,
} from "../data/atlas.js";
import { passenger } from "../data/passengers.js";
import { tokens, hasNumber } from "../data/train-search.js";

const $ = (id) => document.getElementById(id);
const link = (url, label) =>
  '<a class="link" target="_blank" rel="noopener" href="' +
  esc(url) +
  '">' +
  esc(label) +
  "</a>";

const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ],
  );
function trainHint(t) {
  return t.origin && t.destination
    ? t.origin + " — " + t.destination
    : t.description || (t.routeNames || []).join(" · ");
}
export function renderList({
  term,
  trainView,
  visible,
  chosen,
  selectedTrain,
  enabled,
  limit,
  trains,
  loadingTrains,
}) {
  $("routeMode").setAttribute("aria-pressed", !trainView);
  $("trainMode").setAttribute("aria-pressed", trainView);
  $("filters").innerHTML = speeds
    .map(
      (s) =>
        '<button class="filter ' +
        (enabled.has(s) ? "on" : "") +
        '" style="--c:' +
        colors[s] +
        '" data-speed="' +
        s +
        '" aria-pressed="' +
        enabled.has(s) +
        '"><span class="check">' +
        (enabled.has(s) ? "✓" : "") +
        '</span><span class="rail"></span><b>' +
        (s === -1 ? "低于 200" : s || "待核实") +
        "</b><small>" +
        (s ? "km/h" : "") +
        '</small><span class="n">' +
        routes.filter((r) => key(r) === s).length +
        " 条</span></button>",
    )
    .join("");
  if (trainView) {
    if (!trains) {
      $("count").textContent = "";
      $("list").innerHTML = loadingTrains
        ? '<p class="empty" role="status">正在读取客运时刻表…</p>'
        : '<p class="empty">客运时刻表暂时无法读取。 <button id="retryTrains">重试</button></p>';
      return;
    }
    const results = term
      ? trains.filter(
          (t) =>
            tokens(t).some((n) => n.startsWith(term)) ||
            hasNumber(t, term) ||
            [t.origin, t.destination].some(
              (n) => n && normalize(n).includes(term),
            ),
        )
      : trains;
    const ranked = term
      ? [
          ...results.filter((t) => hasNumber(t, term)),
          ...results.filter((t) => !hasNumber(t, term)),
        ]
      : results;
    $("count").textContent = ranked.length + " 项";
    $("list").innerHTML =
      ranked
        .slice(0, limit)
        .map(
          (t) =>
            '<button class="row" data-train="' +
            trains.indexOf(t) +
            '" style="--c:var(--service)" aria-pressed="' +
            (t === selectedTrain) +
            '"><i></i><span><strong>' +
            esc(t.number) +
            "</strong><small>" +
            esc(trainHint(t)) +
            "</small></span></button>",
        )
        .join("") +
        (ranked.length > limit
          ? '<button class="more" id="more">显示更多车次</button>'
          : "") || '<p class="empty">当前快照未收录这个客运车次。</p>';
  } else {
    const building = visible.filter(
      (route) => route.project === "construction",
    ).length;
    const planned = visible.filter(
      (route) => route.project === "planning",
    ).length;
    $("count").textContent =
      visible.length -
      building -
      planned +
      " / " +
      routes.length +
      " 条" +
      (building ? " · 在建 " + building : "") +
      (planned ? " · 规划 " + planned : "");
    $("list").innerHTML =
      visible
        .map(
          (r) =>
            '<button class="row' +
            (r.project ? " " + r.project + "-row" : "") +
            '" aria-pressed="' +
            (r === chosen) +
            '" data-route="' +
            mapRoutes.indexOf(r) +
            '" style="--c:' +
            routeColor(r) +
            '"><i></i><span><strong>' +
            esc(r.name) +
            "</strong><small>" +
            esc(stopList(r)[0] + " — " + stopList(r).at(-1)) +
            "</small></span><em>" +
            (r.project ? projects[r.project].label : r.speed || "待核实") +
            "</em></button>",
        )
        .join("") ||
      '<p class="empty">没有匹配线路，可调整时速、年份或搜索条件。</p>';
  }
}
export function renderDetail({
  chosen,
  selectedTrain,
  tripStatus,
  shapes,
  onClose,
}) {
  const d = $("detail");
  d.hidden = !selectedTrain && !chosen;
  if (selectedTrain) {
    const t = selectedTrain;
    d.style.setProperty("--c", "var(--service)");
    const stops = t.stops || [];
    d.innerHTML =
      '<button id="close" aria-label="关闭详情">×</button><strong>' +
      esc(t.number) +
      "</strong> <small>客运列车</small><p>" +
      esc(trainHint(t)) +
      "</p>" +
      (stops.length
        ? "<details open><summary>经停 " +
          stops.length +
          " 站</summary><p>" +
          stops.map(esc).join(" · ") +
          "</p></details>"
        : "") +
      '<p class="metadata">' +
      esc(tripStatus) +
      "</p>" +
      link(t.source || passenger.source, "车次资料");
  } else if (chosen?.project) {
    d.style.setProperty("--c", routeColor(chosen));
    d.innerHTML =
      '<button id="close" aria-label="关闭详情">×</button><strong>' +
      esc(chosen.name) +
      "</strong> <small>" +
      projects[chosen.project].label +
      (chosen.design
        ? " · " +
          esc(chosen.designLabel || "设计时速") +
          " " +
          esc(chosen.design) +
          " km/h"
        : " · 设计时速待核实") +
      "</small><p>" +
      esc(chosen.progress) +
      '</p><p class="metadata">资料日期 ' +
      esc(chosen.statusDate) +
      (chosen.geometrySegments
        ? " · 部分区间使用轨道资料，其余为走向示意"
        : " · 沿线地点连线示意") +
      "</p>" +
      link(
        chosen.source,
        chosen.project === "planning" ? "官方规划资料" : "项目建设资料",
      ) +
      (chosen.supportingSources || [])
        .map(({ url, label }) => " · " + link(url, label))
        .join("") +
      (chosen.geometrySources || [])
        .map((url, i) => " · " + link(url, "轨道资料 " + (i + 1)))
        .join("");
  } else if (chosen) {
    const r = chosen,
      e = official.evidence[r.name],
      stops = stopList(r),
      shape = shapes.get(r),
      ts = services.get(r.name) || [];
    d.style.setProperty("--c", routeColor(r));
    d.innerHTML =
      '<button id="close" aria-label="关闭详情">×</button><strong>' +
      esc(r.name) +
      "</strong> <small>" +
      (r.speed ? r.speed + " km/h" : "运营时速待核实") +
      "</small><p>" +
      stops.map(esc).join(" · ") +
      "</p>" +
      (r.stops && r.cities.length < stops.length
        ? '<p class="metadata">已定位 ' +
          r.cities.length +
          " / " +
          stops.length +
          " 个站点</p>"
        : "") +
      (openingYear(r)
        ? '<p class="metadata">开通年份 ' +
          openingYear(r) +
          " 年" +
          (e?.openingNote ? " · " + esc(e.openingNote) : "") +
          "</p>"
        : "") +
      (e?.routeNote ? '<p class="metadata">' + esc(e.routeNote) + "</p>" : "") +
      (e?.speedNote ? '<p class="metadata">' + esc(e.speedNote) + "</p>" : "") +
      (r.design
        ? '<p class="metadata">设计时速 ' + esc(r.design) + " km/h</p>"
        : "") +
      (ts.length
        ? "<p>已关联客运车次</p>" +
          ts
            .map(
              (t) =>
                '<button class="trainchip" data-train="' +
                t.index +
                '" data-number="' +
                esc(t.number) +
                '">' +
                esc(t.number) +
                "</button>",
            )
            .join("")
        : "") +
      (shape.schematic
        ? '<p class="metadata">' +
          (shape.gis
            ? "细圆点为运营区段的轨迹缺口"
            : "该运营线路缺少可靠轨迹，全段按站间示意绘制") +
          "</p>"
        : "") +
      '<p class="metadata">' +
      [
        r.agency && link(r.source, "通车资料 · " + r.agency),
        e?.url &&
          (!r.agency || e.url !== r.source) &&
          link(e.url, "线路资料 · " + e.agency),
        ...(e?.supportingSources || []).map(({ url, label }) =>
          link(url, label),
        ),
        r.supporting && link(r.supporting.url, r.supporting.agency),
        !r.agency && r.source !== e?.url && link(r.source, "线路与时速资料"),
        r.geometrySource
          ? link(r.geometrySource, "OpenStreetMap 轨迹与站间补线")
          : official.paths[r.name]
            ? shapes.get(r).gis
              ? link(passenger.gtfs, "时刻表轨迹与站间示意线")
              : "按已定位站点连续连线 · 示意"
            : shapes.get(r).gis
              ? link(git, "GIS 轨迹与缺口补线")
              : "连续示意线",
      ]
        .filter(Boolean)
        .join(" · ") +
      "</p>";
  }
  if (!d.hidden) $("close").onclick = onClose;
}
