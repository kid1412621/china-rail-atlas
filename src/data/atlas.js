import construction from "./construction.json";
import planning from "./planning.json";
import rail from "./rail.json";
import { extraRoutes, meta } from "./network.json";
import official from "./official.json";
import { routePath } from "./route-paths.js";
import {
  project,
  dPath,
  classifiedPaths,
  joinStationApproaches,
  harmonizeStationAnchors,
} from "../map/geometry.js";

const routes = [...rail.routes, ...extraRoutes, ...official.routes];
const projectRoutes = (data, project) =>
  data.map((route) => ({
    ...route,
    cities: route.waypoints.map(([name]) => name),
    project,
  }));
const mapRoutes = [
  ...routes,
  ...projectRoutes(construction, "construction"),
  ...projectRoutes(planning, "planning"),
];
const projects = {
  construction: { label: "在建" },
  planning: { label: "规划" },
};
const openingYear = (r) => official.openingYears[r.name] ?? null;
const stopList = (r) => r.stops || official.evidence[r.name]?.stops || r.cities;
const normalize = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
const { count: trainCount, routeServices } = __TIMETABLE_SUMMARY__;
const services = new Map(routeServices);
const git = meta.geometrySource;
const colors = {
  "-1": "var(--slow)",
  0: "var(--s0)",
  350: "var(--s350)",
  300: "var(--s300)",
  250: "var(--s250)",
  200: "var(--s200)",
};
const key = (route) => {
  const speed = route.project
    ? Number(
        String(route.design ?? "")
          .split(/[-–]/)
          .at(-1),
      )
    : route.speed;
  if (speed > 0 && speed < 200) return -1;
  return Object.hasOwn(colors, speed) ? speed : 0;
};
const routeColor = (route) => colors[key(route)];
const speeds = [...new Set(routes.map(key))].sort(
  (a, b) => (b === -1 ? 160 : b) - (a === -1 ? 160 : a),
);
function createShapes(connected) {
  const lines = mapRoutes.map((route) => {
    const [ll, matched, anchors] = routePath(route, connected, official.paths);
    return {
      route,
      names: route.cities,
      points: ll.map((point) => point.slice()),
      matched,
      anchors: anchors.map((point) => point.slice()),
    };
  });
  harmonizeStationAnchors(lines);
  return new Map(
    lines.map(({ route, points: ll, matched, anchors }) => {
      const observed = route.project
        ? []
        : joinStationApproaches(ll, matched, anchors);
      const points = ll.map(project);
      return [
        route,
        {
          points,
          d: dPath(points),
          ...classifiedPaths(points, observed),
          observed,
          extent: points,
          anchors: anchors.map(project),
          gis: observed.some(Boolean),
        },
      ];
    }),
  );
}

export {
  official,
  routes,
  mapRoutes,
  projects,
  routeColor,
  openingYear,
  key,
  stopList,
  normalize,
  trainCount,
  services,
  git,
  colors,
  speeds,
  createShapes,
};
