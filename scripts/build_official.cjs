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

const trains = parseTrains(require("../src/data/timetable.json"));
for (const train of trains) {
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

// A station may fall between two vertices of a simplified timetable shape.
function nearestOnShape(shape, point) {
  const longitudeScale = Math.cos((point[1] * Math.PI) / 180);
  let best = { km: Infinity };
  for (let i = 0; i < shape.length - 1; i++) {
    const [a, b] = [shape[i], shape[i + 1]];
    const dx = (b[0] - a[0]) * longitudeScale;
    const dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) continue;
    const fraction = Math.max(
      0,
      Math.min(
        1,
        ((point[0] - a[0]) * longitudeScale * dx + (point[1] - a[1]) * dy) /
          lengthSquared,
      ),
    );
    const projected = [a[0] + (b[0] - a[0]) * fraction, a[1] + dy * fraction];
    const km = distance(projected, point);
    if (km < best.km) best = { position: i + fraction, projected, km };
  }
  return best;
}

// Verify the station order before clipping. Short links from the sampled
// centerline to exact station anchors remain marked schematic.
async function clipReferenceTrain(number, stops, anchors, witness) {
  const train = trains.find((candidate) => candidate.number === number);
  const terminals = [stops[0], stops.at(-1)];
  if (witness) {
    assert(!stops.includes(witness) && stationCoords[witness], number);
    assert(
      terminals.some((stop) => train?.stops.includes(stop)),
      number,
    );
  }
  assert(
    train &&
      terminals.every((stop) => train.stops.includes(stop) || witness) &&
      (!witness || train.stops.includes(witness)),
    number,
  );
  const shape = await passenger.fetchShape(train, loadShapeChunk);
  const matches = anchors.map((point) => nearestOnShape(shape, point));
  const direction = Math.sign(matches.at(-1).position - matches[0].position);
  assert(
    direction &&
      matches.every(
        ({ position, km }, i) =>
          km <= 4 &&
          (!i || (position - matches[i - 1].position) * direction > 0),
      ),
    "Reference alignment does not match station sequence: " + number,
  );

  if (witness) {
    const outside = nearestOnShape(shape, stationCoords[witness]);
    assert(
      outside.km <= 0.5 &&
        (outside.position - matches[0].position) *
          (outside.position - matches.at(-1).position) >
          0 &&
        matches.every(({ km }) => km <= 0.5),
      "Reference witness must be on the train's approach: " + number,
    );
  }
  return matches.slice(1).map((end, i) => clipShape(shape, matches[i], end));
}

function clipShape(shape, start, end) {
  const forward = start.position <= end.position;
  const [from, to] = forward ? [start, end] : [end, start];
  const clip = [
    from.projected,
    ...shape.slice(Math.floor(from.position) + 1, Math.ceil(to.position)),
    to.projected,
  ];
  return forward ? clip : clip.reverse();
}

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
    const u = nearestOnShape(shape, a);
    const v = nearestOnShape(shape, b);
    if (Math.max(u.km, v.km) > 1.25 || u.position === v.position) continue;
    const witnesses = matched.filter((name) => name !== start && name !== end);
    const direction = Math.sign(v.position - u.position);
    if (
      !witnesses.some((name) => {
        const point = stationCoords[name] || cityCoords[name];
        if (!point) return false;
        const witness = nearestOnShape(shape, point);
        const relative = (witness.position - u.position) * direction;
        const stationOrder =
          (names.indexOf(name) - names.indexOf(start)) /
          (names.indexOf(end) - names.indexOf(start));
        const span = Math.abs(v.position - u.position);
        return (
          witness.km <= 1.25 &&
          Math.sign(relative) === Math.sign(stationOrder) &&
          Math.sign(relative - span) === Math.sign(stationOrder - 1)
        );
      })
    )
      continue;
    const clip = clipShape(shape, u, v);
    const length = clip.reduce(
      (n, p, i) => (i ? n + distance(clip[i - 1], p) : n),
      0,
    );
    if (length > 1.8 * distance(a, b) + 1) continue;
    return clip;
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
      osmSegments,
      geometrySource,
      alignmentTrain,
      alignmentWitness,
      alignmentSections = [],
      aliases,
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
    assert(!osmSegments || osmSegments.length === anchors.length - 1, name);
    assert(!alignmentTrain || !alignmentSections.length, name);
    const reference = alignmentTrain
      ? await clipReferenceTrain(
          alignmentTrain,
          cities,
          anchors,
          alignmentWitness,
        )
      : [];
    for (const { from, to, train, witness } of alignmentSections) {
      const start = cities.indexOf(from);
      const end = cities.indexOf(to);
      assert(
        start >= 0 && end > start,
        name + " reference span " + from + " to " + to,
      );
      const clips = await clipReferenceTrain(
        train,
        cities.slice(start, end + 1),
        anchors.slice(start, end + 1),
        witness,
      );
      for (const [i, clip] of clips.entries()) {
        assert(
          !reference[start + i],
          name + " has overlapping reference spans",
        );
        reference[start + i] = clip;
      }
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
        osmSegments?.[i - 1] ||
        osmPath ||
        reference[i - 1] ||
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
      aliases,
      geometrySource:
        geometrySource || (osmPath ? NETWORK.meta.geometrySource : undefined),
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
