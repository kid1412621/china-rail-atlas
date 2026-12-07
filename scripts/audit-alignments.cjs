"use strict";
const assert = require("node:assert/strict");
const rail = require("../src/data/rail.json");
const network = require("../src/data/network.json");
const official = require("../src/data/official.json");
const connected = require("../src/data/connected.json");
const construction = require("../src/data/construction.json");
const planning = require("../src/data/planning.json");

const routes = [...rail.routes, ...network.extraRoutes, ...official.routes];
const names = [...routes, ...construction, ...planning].map(({ name }) => name);
assert.equal(new Set(names).size, names.length, "Duplicate route names");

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

const results = routes.map(({ name, cities }) => {
  const [points, observed, anchors] = connected[name] || official.paths[name];
  assert(points.length >= 2 && points.every(validPoint), name);
  assert(!observed.length || observed.length === points.length - 1, name);
  assert(
    observed.every((value) => typeof value === "boolean"),
    name,
  );
  assert(
    !anchors || (anchors.length === cities.length && anchors.every(validPoint)),
    name,
  );

  let schematicKm = 0;
  let measuredKm = 0;
  let longestGapKm = 0;
  let gap = 0;
  for (let i = 1; i < points.length; i++) {
    const km = kilometers(points[i - 1], points[i]);
    if (observed[i - 1]) {
      measuredKm += km;
      gap = 0;
    } else {
      schematicKm += km;
      gap += km;
      longestGapKm = Math.max(longestGapKm, gap);
    }
  }
  return { name, measuredKm, schematicKm, longestGapKm };
});

for (const { name, waypoints, geometrySegments } of [
  ...construction,
  ...planning,
]) {
  assert(
    waypoints.length >= 2 &&
      waypoints.every(([, ...point]) => validPoint(point)),
    name,
  );
  if (geometrySegments) {
    assert.equal(geometrySegments.length, waypoints.length - 1, name);
    assert(
      geometrySegments.every(
        (segment) =>
          segment === null ||
          (segment.length >= 2 && segment.every(validPoint)),
      ),
      name,
    );
  }
}

console.log(
  JSON.stringify(
    {
      operating: results.length,
      allSchematic: results.filter(({ measuredKm }) => !measuredKm).length,
      partiallySchematic: results.filter(
        ({ measuredKm, schematicKm }) => measuredKm && schematicKm,
      ).length,
      fullyMatched: results.filter(({ schematicKm }) => !schematicKm).length,
      constructionSchematic: construction.length,
      planningSchematic: planning.length,
    },
    null,
    2,
  ),
);

if (process.argv.includes("--details")) {
  console.table(
    results
      .filter(({ schematicKm }) => schematicKm)
      .sort((a, b) => b.longestGapKm - a.longestGapKm)
      .map(({ name, measuredKm, schematicKm, longestGapKm }) => ({
        name,
        measuredKm: Math.round(measuredKm),
        schematicKm: Math.round(schematicKm),
        longestGapKm: Math.round(longestGapKm),
      })),
  );
}
