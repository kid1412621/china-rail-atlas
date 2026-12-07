import construction from "./construction.json";
import planning from "./planning.json";
import rail from "./rail.json";
import { extraCities, extraRoutes, meta } from "./network.json";
import official from "./official.json";
import { project, dPath, classifiedPaths } from "../map/geometry.js";

const cities = { ...official.coords, ...rail.cities, ...extraCities };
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
  construction: { label: "在建", dash: [6, 5] },
  planning: { label: "规划", dash: [8, 3, 1, 3] },
};
const routeColor = (route) =>
  route.project ? `var(--${route.project})` : colors[key(route)];
const openingYear = (r) => official.openingYears[r.name] ?? null;
const key = (r) => (r.speed && r.speed < 200 ? -1 : r.speed || 0);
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
const speeds = [...new Set(routes.map(key))].sort(
  (a, b) => (b === -1 ? 160 : b) - (a === -1 ? 160 : a),
);
const coord = Object.fromEntries(
  Object.entries(cities).map(([n, ll]) => [n, project(ll)]),
);
function projectRoutePath(route) {
  const anchors = route.waypoints.map(([, lon, lat]) => [lon, lat]);
  const points = [anchors[0]];
  for (const [i, anchor] of anchors.slice(1).entries()) {
    points.push(...(route.geometrySegments?.[i] || []), anchor);
  }
  return [points, [], anchors];
}

function createShapes(connected) {
  return new Map(
    mapRoutes.map((route) => {
      const [ll, observed, anchors] = route.project
          ? projectRoutePath(route)
          : connected[route.name] || official.paths[route.name],
        points = ll.map(project);
      return [
        route,
        {
          points,
          d: dPath(points),
          ...classifiedPaths(points, observed),
          observed,
          extent: points,
          anchors: anchors?.map(project) || points,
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
  coord,
  createShapes,
};
