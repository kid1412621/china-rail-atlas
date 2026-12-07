import { mapRoutes, services, routeColor } from "../data/atlas.js";
import {
  dPath,
  classifiedPaths,
  sameStationLocation,
  dashArray,
} from "./geometry.js";
import { hubStations } from "../data/hubs.js";

const major = new Set(
  "北京南 上海 广州 深圳 武汉 郑州 长沙 成都 重庆 西安 兰州 乌鲁木齐 哈尔滨 沈阳 长春 杭州 南京 昆明 贵阳 南宁 合肥 福州 厦门 南昌 济南 天津 西宁 银川 太原 呼和浩特 海口".split(
    " ",
  ),
);
export function createMapRenderer(svg, boundaries, shapes) {
  const $ = (id) => document.getElementById(id);
  const groups = ["land", "grid", "lines", "nodes", "labels"];
  function node(tag, attributes, root = svg) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v);
    root.append(el);
    return el;
  }
  for (const id of groups) node("g", { id: "g-" + id });
  const group = (id) => $("g-" + id);
  node(
    "path",
    {
      d: boundaries.land,
      fill: "var(--land)",
      stroke: "var(--border-map)",
      "stroke-width": 0.65,
    },
    group("land"),
  );
  node(
    "path",
    {
      d: boundaries.provinces,
      fill: "none",
      stroke: "var(--border-map)",
      "stroke-width": 0.6,
      opacity: 0.9,
    },
    group("land"),
  );
  for (let x = -300; x < 1400; x += 75)
    node(
      "path",
      { d: "M" + x + " -500v1800", stroke: "#c7dfea", opacity: 0.05 },
      group("grid"),
    );
  for (let y = -450; y < 1200; y += 90)
    node(
      "path",
      { d: "M-400 " + y + "h2000", stroke: "#c7dfea", opacity: 0.05 },
      group("grid"),
    );

  return function render(
    box,
    {
      zoomLevel,
      visible,
      chosen,
      selectedTrain,
      tripPoints,
      tripGeometry,
      tripSegments,
      tripNames,
      showBadges,
    },
  ) {
    if (!box) return;
    svg.setAttribute("viewBox", [box.x, box.y, box.w, box.h].join(" "));
    for (const id of ["lines", "nodes", "labels"]) group(id).replaceChildren();
    const k = box.w / (svg.clientWidth || 1),
      ordered = [
        ...visible.filter((r) => r !== chosen && r.project),
        ...visible.filter((r) => r !== chosen && !r.project),
        ...(chosen ? [chosen] : []),
      ],
      names = new Map();
    for (const r of ordered) {
      const active = !chosen || r === chosen,
        c = routeColor(r);
      const style = {
        d: shapes.get(r).d,
        fill: "none",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      };
      const shape = shapes.get(r);
      if (active && shape.measured)
        node(
          "path",
          {
            ...style,
            d: shape.measured,
            stroke: "var(--rail-edge)",
            "stroke-width": 5 * k,
          },
          group("lines"),
        );
      const width = (r === chosen ? 3.8 : 2.6) * k;
      if (r.project || shape.schematic)
        node(
          "path",
          {
            ...style,
            d: r.project ? shape.d : shape.schematic,
            stroke: c,
            "stroke-dasharray": dashArray(r.project || "schematic", k),
            class: r.project ? r.project + "-path" : "schematic-path",
            "stroke-width": r.project ? width : width * 0.64,
            opacity: active ? (r.project ? 1 : 0.84) : 0.18,
          },
          group("lines"),
        );
      if (shape.measured)
        node(
          "path",
          {
            ...style,
            d: shape.measured,
            stroke: c,
            class: "measured-path",
            "stroke-width": width,
            opacity: active ? 1 : 0.22,
          },
          group("lines"),
        );
      const hit = node(
        "path",
        {
          ...style,
          stroke: "transparent",
          "stroke-width": 11 * k,
          "pointer-events": "stroke",
          cursor: "pointer",
        },
        group("lines"),
      );
      hit.dataset.route = mapRoutes.indexOf(r);
      for (const [i, name] of r.cities.entries()) {
        if (r.project && name.endsWith("（走向参考）")) continue;
        const point = shape.anchors[i];
        const endpoint = i === 0 || i === r.cities.length - 1;
        if (!names.has(name)) names.set(name, []);
        const locations = names.get(name);
        const prior = locations.find((station) =>
          sameStationLocation(station.point, point),
        );
        if (prior) {
          prior.count++;
          prior.endpoint ||= endpoint;
          prior.onChosen ||= r === chosen;
          prior.chosenEndpoint ||= r === chosen && endpoint;
          if (r === chosen || (prior.project && !r.project)) {
            prior.point = point;
            prior.project = r.project;
          }
        } else {
          locations.push({
            name,
            point,
            endpoint,
            count: 1,
            project: r.project,
            onChosen: r === chosen,
            chosenEndpoint: r === chosen && endpoint,
          });
        }
      }
    }
    const priority = ({ name, count, endpoint, project }) => {
      if (!project && major.has(name)) return 3;
      if (count > 1 || hubStations.has(name)) return 2;
      return endpoint ? 1 : 0;
    };
    const minimumZoom = [2.6, 1.8, 1.3, 0];
    const weight = (station) =>
      (station.onChosen ? 100 : 0) + priority(station) * 10;
    const occupied = [];
    const markers = [];
    const stations = [...names.values()]
      .flat()
      .sort((a, b) => weight(b) - weight(a));
    for (const station of stations) {
      const {
        name: n,
        point: [x, y],
        onChosen,
        chosenEndpoint,
      } = station;
      const level = priority(station);
      if (zoomLevel < minimumZoom[level] && !chosenEndpoint) continue;
      if (x < box.x || y < box.y || x > box.x + box.w || y > box.y + box.h)
        continue;
      if (
        zoomLevel < 6 &&
        !chosenEndpoint &&
        markers.some(([px, py]) => Math.hypot(x - px, y - py) < 12 * k)
      )
        continue;
      markers.push([x, y]);
      const important = level >= 2;
      const active = !chosen || onChosen;
      node(
        "circle",
        {
          cx: x,
          cy: y,
          r: k * (important ? 3.4 : 1.9),
          fill: active ? "var(--station)" : "#85919b",
          stroke: "var(--station-edge)",
          "stroke-width": 1.2 * k,
          "pointer-events": "none",
          "data-station": n,
        },
        group("nodes"),
      );
      if (!active) continue;
      const fs = important ? 13 : 11,
        w = (n.length * fs + 4) * k,
        h = (fs + 4) * k;
      for (const [dx, dy] of [
        [5, -5],
        [5, 14],
        [-w / k - 5, -5],
        [-w / k - 5, 14],
      ]) {
        const l = x + dx * k,
          b = y + dy * k,
          t = b - h,
          rt = l + w;
        if (occupied.some((a) => a[0] < rt && a[2] > l && a[1] < b && a[3] > t))
          continue;
        occupied.push([l, t, rt, b]);
        const label = node(
          "text",
          {
            x: l,
            y: b,
            class: "lab",
            "font-size": fs * k,
            style: "stroke-width:" + 2.6 * k,
          },
          group("labels"),
        );
        label.textContent = n;
        break;
      }
    }
    if (showBadges) {
      for (const r of chosen ? [chosen] : visible) {
        const number =
          selectedTrain?.number || services.get(r.name)?.[0]?.number;
        if (!number) continue;
        const pts = shapes.get(r).points,
          w = (number.length * 6.5 + 8) * k,
          h = 15 * k;
        for (const fraction of [0.5, 0.3, 0.7, 0.15, 0.85]) {
          const [x, y] = pts[Math.floor((pts.length - 1) * fraction)],
            l = x - w / 2,
            t = y + 5 * k;
          if (
            l < box.x ||
            l + w > box.x + box.w ||
            t < box.y ||
            t + h > box.y + box.h ||
            occupied.some(
              (a) => a[0] < l + w && a[2] > l && a[1] < t + h && a[3] > t,
            )
          )
            continue;
          const g = node("g", { "pointer-events": "none" }, group("labels"));
          node(
            "rect",
            {
              x: l,
              y: t,
              width: w,
              height: h,
              rx: 3 * k,
              fill: "var(--badge)",
              stroke: routeColor(r),
              "stroke-width": 0.8 * k,
            },
            g,
          );
          node(
            "text",
            {
              x,
              y: t + 11 * k,
              "text-anchor": "middle",
              fill: "var(--badge-text)",
              "font-family": "monospace",
              "font-size": 10 * k,
            },
            g,
          ).textContent = number;
          occupied.push([l, t, l + w, t + h]);
          break;
        }
      }
    }
    if (selectedTrain && (tripPoints.length || tripGeometry.length)) {
      const g = group("labels");
      const servicePath = tripGeometry.length ? tripGeometry : tripPoints;
      const serviceStyle = {
        fill: "none",
        stroke: "var(--service)",
        "stroke-width": 3 * k,
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
        "pointer-events": "none",
      };
      if (tripGeometry.length) {
        node("path", { ...serviceStyle, d: dPath(tripGeometry) }, g);
      } else {
        for (const { points, observed } of tripSegments) {
          const { measured, schematic } = classifiedPaths(points, observed);
          if (measured)
            node(
              "path",
              { ...serviceStyle, d: measured, class: "service-measured" },
              g,
            );
          if (schematic)
            node(
              "path",
              {
                ...serviceStyle,
                d: schematic,
                "stroke-dasharray": dashArray("schematic", k),
                "stroke-width": 2 * k,
                class: "service-schematic",
              },
              g,
            );
        }
      }
      for (let i = 0; i < tripPoints.length; i++) {
        const endpoint = i === 0 || i === tripPoints.length - 1;
        if (!endpoint && zoomLevel < 2.6) continue;
        const [x, y] = tripPoints[i];
        node(
          "circle",
          {
            cx: x,
            cy: y,
            r: 3 * k,
            fill: "var(--station)",
            stroke: "var(--service)",
            "stroke-width": 1.2 * k,
          },
          g,
        );
        if (endpoint || zoomLevel >= 4)
          node(
            "text",
            {
              x: x + 5 * k,
              y: y - 5 * k,
              class: "lab",
              "font-size": 12 * k,
              style: "stroke-width:" + 2 * k,
            },
            g,
          ).textContent = tripNames[i];
      }
      if (showBadges) {
        const [x, y] = servicePath[Math.floor(servicePath.length / 2)];
        node(
          "text",
          {
            x: x + 6 * k,
            y: y + 15 * k,
            class: "lab",
            "font-size": 13 * k,
            style: "stroke-width:" + 3 * k,
          },
          g,
        ).textContent = selectedTrain.number;
      }
    }
  };
}
