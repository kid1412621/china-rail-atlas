"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const rail = require("../src/data/rail.json");
const network = require("../src/data/network.json");
const official = require("../src/data/official.json");
const connected = require("../src/data/connected.json");
const construction = require("../src/data/construction.json");
const planning = require("../src/data/planning.json");
const stationCoords = require("../src/data/stations.json");
const { passenger, parseTrains } = require("../src/data/passengers.js");
const trains = parseTrains(require("../src/data/timetable.json"));

const routes = [...rail.routes, ...network.extraRoutes, ...official.routes];
const projects = [...construction, ...planning];
const routeNames = new Set(routes.map(({ name }) => name));
assert.equal(
  new Set([...routes, ...projects].map(({ name }) => name)).size,
  routes.length + projects.length,
  "Duplicate route names",
);

const validPoint = (point) =>
  point?.length === 2 &&
  point.every(Number.isFinite) &&
  point[0] >= 70 &&
  point[0] <= 140 &&
  point[1] >= 15 &&
  point[1] <= 55;

function kilometers([lon1, lat1], [lon2, lat2]) {
  const longitudeScale = Math.cos(((lat1 + lat2) * Math.PI) / 360);
  return 111.2 * Math.hypot((lon2 - lon1) * longitudeScale, lat2 - lat1);
}

const locations = new Map();
const uncertain = [];
function recordStation(name, point, route) {
  assert(name?.trim() === name && name.length && validPoint(point), route);
  if (!locations.has(name)) locations.set(name, []);
  locations.get(name).push({ route, point });
}

const results = routes.map(({ name, cities }) => {
  const [points, observed, anchors = points] =
    connected[name] || official.paths[name];
  assert(points.length >= 2 && points.every(validPoint), name);
  assert(!observed.length || observed.length === points.length - 1, name);
  assert(
    observed.every((value) => typeof value === "boolean"),
    name,
  );
  assert(anchors.length === cities.length, name);
  assert(kilometers(points[0], anchors[0]) < 0.01, name + " start");
  assert(kilometers(points.at(-1), anchors.at(-1)) < 0.01, name + " end");

  let pointIndex = 0;
  const indices = anchors.map((anchor, i) => {
    recordStation(cities[i], anchor, name);
    while (
      pointIndex < points.length &&
      kilometers(points[pointIndex], anchor) >= 0.01
    )
      pointIndex++;
    assert(
      pointIndex < points.length,
      name + " misses ordered station " + cities[i],
    );
    return pointIndex++;
  });

  let schematicKm = 0;
  let measuredKm = 0;
  let longestGapKm = 0;
  let gap = 0;
  let matchedIntervals = 0;
  let partialIntervals = 0;
  let schematicIntervals = 0;
  for (let station = 1; station < indices.length; station++) {
    let measured = 0;
    let schematic = 0;
    for (let i = indices[station - 1]; i < indices[station]; i++) {
      const km = kilometers(points[i], points[i + 1]);
      if (observed[i]) {
        measured += km;
        gap = 0;
      } else {
        schematic += km;
        gap += km;
        longestGapKm = Math.max(longestGapKm, gap);
      }
    }
    measuredKm += measured;
    schematicKm += schematic;
    if (!measured) schematicIntervals++;
    else if (schematic > 0.75) partialIntervals++;
    else matchedIntervals++;
    if (schematic > 15 && schematic > measured)
      uncertain.push({
        route: name,
        from: cities[station - 1],
        to: cities[station],
        schematicKm: Math.round(schematic),
      });
  }
  return {
    name,
    measuredKm,
    schematicKm,
    longestGapKm,
    matchedIntervals,
    partialIntervals,
    schematicIntervals,
  };
});

const projectJoins = [];
const projectSchematic = [];
let projectIntervals = 0;
let projectGeometryIntervals = 0;
for (const {
  name,
  source,
  supportingSources = [],
  statusDate,
  waypoints,
  geometrySegments,
} of projects) {
  for (const url of [source, ...supportingSources.map(({ url }) => url)]) {
    assert(
      ["http:", "https:"].includes(new URL(url).protocol),
      name + " source",
    );
  }
  assert(/^\d{4}-\d{2}-\d{2}$/.test(statusDate), name);
  assert(waypoints.length >= 2, name);
  projectIntervals += waypoints.length - 1;
  for (const [station, ...point] of waypoints)
    recordStation(station, point, name);
  assert(
    !geometrySegments || geometrySegments.length === waypoints.length - 1,
    name,
  );
  for (let i = 0; i < waypoints.length - 1; i++) {
    const segment = geometrySegments?.[i];
    const [from, ...start] = waypoints[i];
    const [to, ...end] = waypoints[i + 1];
    const interval = { route: name, from, to };
    if (!segment) {
      const km = kilometers(start, end);
      if (km > 15)
        projectSchematic.push({ ...interval, schematicKm: +km.toFixed(2) });
      continue;
    }
    assert(segment.length >= 2 && segment.every(validPoint), name);
    projectGeometryIntervals++;
    const departure = kilometers(start, segment[0]);
    const arrival = kilometers(end, segment.at(-1));
    const gap = Math.max(departure, arrival);
    if (gap > 0.35) projectJoins.push({ ...interval, gapKm: +gap.toFixed(2) });
    if (departure + arrival > 15)
      projectSchematic.push({
        ...interval,
        schematicKm: +(departure + arrival).toFixed(2),
      });
  }
}

const separatedNames = [];
for (const [station, entries] of locations) {
  let maxKm = 0;
  for (const [i, { point }] of entries.entries()) {
    for (const other of entries.slice(i + 1)) {
      maxKm = Math.max(maxKm, kilometers(point, other.point));
    }
  }
  if (maxKm > 1)
    separatedNames.push({
      station,
      maxKm: +maxKm.toFixed(2),
      routes: entries.map(({ route }) => route).join(" / "),
    });
}

async function audit() {
  let shapedTrains = 0;
  const shapeIds = new Set();
  const loadChunk = async (chunk) =>
    JSON.parse(
      fs.readFileSync(
        path.join(__dirname, "../public/train-shapes", `${chunk}.json`),
        "utf8",
      ),
    );
  for (const [name, point] of Object.entries(stationCoords))
    assert(name && validPoint(point), "Station snapshot: " + name);
  for (const train of trains) {
    const {
      number,
      stops,
      origin,
      destination,
      routeNames: references,
      shapeId,
    } = train;
    assert(
      !stops.length || (stops[0] === origin && stops.at(-1) === destination),
      number,
    );
    assert(
      (references || []).every((name) => routeNames.has(name)),
      number,
    );
    if (!shapeId) continue;
    shapedTrains++;
    if (shapeIds.has(shapeId)) continue;
    const shape = await passenger.fetchShape(train, loadChunk);
    assert(
      shape.length >= 2 && shape.every(validPoint),
      number + " trajectory " + shapeId,
    );
    shapeIds.add(shapeId);
  }

  const total = (key) => results.reduce((sum, row) => sum + row[key], 0);
  console.log(
    JSON.stringify(
      {
        operating: routes.length,
        construction: construction.length,
        planning: planning.length,
        mappedStationNames: locations.size,
        stationSnapshot: Object.keys(stationCoords).length,
        stationAnchors: [...locations.values()].reduce(
          (n, entries) => n + entries.length,
          0,
        ),
        operatingIntervals:
          total("matchedIntervals") +
          total("partialIntervals") +
          total("schematicIntervals"),
        matchedIntervals: total("matchedIntervals"),
        partialIntervals: total("partialIntervals"),
        schematicIntervals: total("schematicIntervals"),
        allSchematicRoutes: results.filter(({ measuredKm }) => !measuredKm)
          .length,
        longSchematicIntervals: uncertain.length,
        separatedNames: separatedNames.length,
        projectIntervals,
        projectGeometryIntervals,
        projectJoins: projectJoins.length,
        projectLongSchematicIntervals: projectSchematic.length,
        trainRecords: trains.length,
        shapedTrains,
        readableShapes: shapeIds.size,
      },
      null,
      2,
    ),
  );

  if (process.argv.includes("--details")) {
    console.log("Longest schematic gaps by operating route");
    console.table(
      results
        .filter(({ longestGapKm }) => longestGapKm >= 1)
        .sort((a, b) => b.longestGapKm - a.longestGapKm)
        .map(({ name, measuredKm, schematicKm, longestGapKm }) => ({
          name,
          measuredKm: Math.round(measuredKm),
          schematicKm: Math.round(schematicKm),
          longestGapKm: Math.round(longestGapKm),
        })),
    );
    console.log(
      "Operating intervals with more schematic than matched geometry",
    );
    console.table(uncertain.sort((a, b) => b.schematicKm - a.schematicKm));
    console.log("Same-name map anchors over 1 km apart");
    console.table(separatedNames.sort((a, b) => b.maxKm - a.maxKm));
    console.log("Project geometry joins over 350 m from a waypoint");
    console.table(projectJoins);
    console.log(
      "Construction and planning intervals with over 15 km of schematic joins",
    );
    console.table(
      projectSchematic.sort((a, b) => b.schematicKm - a.schematicKm),
    );
  }
}
audit().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
