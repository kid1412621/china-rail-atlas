const { mkdirSync, writeFileSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const { routePath } = require("../src/data/route-paths.js");
const rail = require("../src/data/rail.json");
const network = require("../src/data/network.json");
const { passenger } = require("../src/data/passengers.js");
const official = require("../src/data/official.json");
const connected = require("../src/data/connected.json");
const construction = require("../src/data/construction.json");
const planning = require("../src/data/planning.json");

const groups = [
  ["operating", [...rail.routes, ...network.extraRoutes, ...official.routes]],
  ["construction", construction],
  ["planning", planning],
];

const features = [];
for (const [status, routes] of groups) {
  for (const route of routes) {
    const project = status === "operating" ? undefined : status;
    const [points, observed] = routePath(
      { ...route, project },
      connected,
      official.paths,
    );
    const evidence = official.evidence[route.name];
    const properties = {
      name: route.name,
      status,
      stations: route.waypoints?.map(([name]) => name) || route.cities,
      openingYear: official.openingYears[route.name] ?? null,
      operatingKmh: route.speed ?? null,
      designKmh: route.design ?? null,
      designLabel: route.designLabel ?? null,
      statusDate: route.statusDate ?? null,
      sources: [
        ...new Set(
          [
            route.source,
            evidence?.url,
            route.supporting?.url,
            ...[route, evidence].flatMap((item) =>
              (item?.supportingSources || []).map(({ url }) => url),
            ),
          ].filter(Boolean),
        ),
      ],
      geometrySources: [
        ...new Set(
          [
            route.geometrySource,
            ...(route.geometrySources || []),
            connected[route.name] ? network.meta.geometrySource : undefined,
          ].filter(Boolean),
        ),
      ],
    };

    const runs = { matched: [], schematic: [] };
    let previousQuality;
    let run;
    for (let i = 1; i < points.length; i++) {
      const start = points[i - 1];
      const end = points[i];
      if (start[0] === end[0] && start[1] === end[1]) continue;
      const quality = observed[i - 1] ? "matched" : "schematic";
      if (quality !== previousQuality) {
        run = [start];
        runs[quality].push(run);
      }
      run.push(end);
      previousQuality = quality;
    }

    for (const [quality, lines] of Object.entries(runs)) {
      if (!lines.length) continue;
      features.push({
        type: "Feature",
        properties: { ...properties, quality },
        geometry:
          lines.length === 1
            ? { type: "LineString", coordinates: lines[0] }
            : { type: "MultiLineString", coordinates: lines },
      });
    }
  }
}

const attribution = [
  {
    credit: network.meta.geometryAttribution,
    source: network.meta.geometrySource,
    license: network.meta.geometryLicenseUrl,
  },
  {
    credit: passenger.gtfsCredit,
    source: passenger.gtfs,
    license: passenger.gtfsLicense,
  },
];

const destination = resolve(process.argv[2] || "dist/rail-lines.geojson");
mkdirSync(dirname(destination), { recursive: true });
writeFileSync(
  destination,
  JSON.stringify({ type: "FeatureCollection", attribution, features }) + "\n",
);
console.log(`GeoJSON · ${features.length} features · ${destination}`);
