"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { passenger, parseTrains } = require("../src/data/passengers.js");
const RAIL = require("../src/data/rail.json");
const NETWORK = require("../src/data/network.json");
const {
  asOf,
  additions,
  evidence,
  openingYears,
} = require("../sources/official.json");
const stationCoords = require("../src/data/stations.json");
const cityCoords = { ...RAIL.cities, ...NETWORK.extraCities };
const existing = new Set(
  [...RAIL.routes, ...NETWORK.extraRoutes].map((route) => route.name),
);
const coords = {};
const paths = {};
const routes = [];
const pairs = new Map();

for (const train of parseTrains(require("../src/data/timetable.json"))) {
  if (!train.shapeId) continue;
  for (let i = 1; i < (train.stops?.length || 0); i++) {
    const pair = [train.stops[i - 1], train.stops[i]].sort().join("|");
    if (!pairs.has(pair)) pairs.set(pair, []);
    pairs.get(pair).push(train);
  }
}

const loadShapeChunk = async (chunk) =>
  JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "../public/train-shapes", chunk + ".json"),
      "utf8",
    ),
  );
const distance = (a, b) =>
  111.2 *
  Math.hypot(
    (a[0] - b[0]) * Math.cos(((a[1] + b[1]) * Math.PI) / 360),
    a[1] - b[1],
  );

// Use the timetable alignment only when an independent third station agrees
// with the station sequence and the alignment passes both station locations.
async function findAlignment(names, start, end, a, b) {
  const pair = [start, end].sort().join("|");
  for (const train of (pairs.get(pair) || []).slice(0, 36)) {
    const matched = train.stops.filter((name) => names.includes(name));
    const indices = matched.map((name) => names.indexOf(name));
    if (
      indices.length < 3 ||
      !(
        indices.every((i, k) => !k || i > indices[k - 1]) ||
        indices.every((i, k) => !k || i < indices[k - 1])
      )
    )
      continue;
    const shape = await passenger.fetchShape(train, loadShapeChunk);
    if (!shape?.length) continue;
    function nearest(point) {
      return shape.reduce(
        (best, p, i) => {
          const km = distance(p, point);
          return km < best.km ? { i, km } : best;
        },
        { i: 0, km: Infinity },
      );
    }
    const u = nearest(a),
      v = nearest(b);
    if (Math.max(u.km, v.km) > 1.25 || Math.abs(u.i - v.i) < 2) continue;
    const clip = shape.slice(Math.min(u.i, v.i), Math.max(u.i, v.i) + 1);
    const length = clip.reduce(
      (n, p, i) => (i ? n + distance(clip[i - 1], p) : n),
      0,
    );
    if (length > 1.8 * distance(a, b) + 1) continue;
    return u.i < v.i ? clip : clip.reverse();
  }
}

async function build() {
  for (const row of additions) {
    const {
      name,
      stops,
      url,
      agency,
      speed,
      design,
      supporting,
      coordinates,
      osmPath,
    } = row;
    assert(!existing.has(name), name);
    existing.add(name);
    const anchors = [];
    const cities = [];
    for (const stop of stops) {
      const point =
        coordinates?.[stop] || stationCoords[stop] || cityCoords[stop];
      if (!point) continue;
      // Keep exact railway station locations separate from the original city anchors.
      cities.push(stop);
      coords[stop] = point;
      anchors.push(point);
    }
    if (
      anchors.length < 2 ||
      cities[0] !== stops[0] ||
      cities.at(-1) !== stops.at(-1)
    ) {
      console.log("Missing end station:", name);
      continue;
    }
    const points = [anchors[0]],
      measured = [];
    function append(point, exact) {
      if (distance(points.at(-1), point) < 0.0001) return;
      points.push(point);
      measured.push(exact);
    }
    for (let i = 1; i < anchors.length; i++) {
      const clip =
        osmPath ||
        (await findAlignment(
          stops,
          cities[i - 1],
          cities[i],
          anchors[i - 1],
          anchors[i],
        ));
      if (clip) clip.forEach((point, j) => append(point, j > 0));
      append(anchors[i], false);
    }
    assert(points.length > 1, name);
    paths[name] = [points, measured, anchors];
    routes.push({
      name,
      stops,
      cities,
      source: url,
      agency,
      speed,
      design,
      supporting,
      geometrySource: osmPath ? NETWORK.meta.geometrySource : undefined,
    });
  }
  fs.writeFileSync(
    path.join(__dirname, "../src/data/official.json"),
    JSON.stringify(
      { asOf, routes, coords, paths, evidence, openingYears },
      null,
      2,
    ) + "\n",
  );
  console.log(
    JSON.stringify({
      routes: routes.length,
      withAlignment: routes.filter((route) =>
        paths[route.name][1].some(Boolean),
      ).length,
      evidence: Object.keys(evidence).length,
    }),
  );
}
build().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
