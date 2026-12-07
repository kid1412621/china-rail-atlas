import construction from "./construction.json";
import rail from "./rail.json";
import { extraCities, extraRoutes, meta } from "./network.json";
import official from "./official.json";
import { project, dPath } from "../map/geometry.js";

const cities = { ...official.coords, ...rail.cities, ...extraCities };
const routes = [...rail.routes, ...extraRoutes, ...official.routes];
const constructionRoutes = construction.map((route) => ({
  ...route,
  cities: route.waypoints.map(([name]) => name),
  underConstruction: true,
}));
const mapRoutes = [...routes, ...constructionRoutes];
const routeColor = (route) =>
  route.underConstruction ? "var(--construction)" : colors[key(route)];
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
function createShapes(connected) {
  return new Map(
    mapRoutes.map((route) => {
      const [ll, observed, anchors] = route.underConstruction
          ? [route.waypoints.map(([, lon, lat]) => [lon, lat]), []]
          : connected[route.name] || official.paths[route.name],
        points = ll.map(project);
      let measured = "",
        previous = false;
      for (let i = 0; i < observed.length; i++) {
        if (observed[i])
          measured +=
            (previous ? "" : "M" + points[i].join(",")) +
            "L" +
            points[i + 1].join(",");
        previous = observed[i];
      }
      return [
        route,
        {
          points,
          d: dPath(points),
          measured,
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
