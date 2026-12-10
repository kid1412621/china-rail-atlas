// Build continuous display paths from clipped, ODbL-licensed track segments.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import Delaunator from "delaunator";
import TinyQueue from "tinyqueue";

function connect(stops, paths) {
  const nodes = [];
  const indices = new Map();

  function nodeIndex(point) {
    const key = point.join(",");
    if (!indices.has(key)) {
      indices.set(key, nodes.length);
      nodes.push(point);
    }
    return indices.get(key);
  }

  const tracks = paths.map((path) => path.map(nodeIndex));
  const trackNodeCount = nodes.length;
  if (!trackNodeCount) return [stops, []];

  const meanLatitude =
    stops.reduce((sum, [, lat]) => sum + lat, 0) / stops.length;
  const longitudeScale = 111 * Math.cos((meanLatitude * Math.PI) / 180);
  const project = ([lon, lat]) => [lon * longitudeScale, lat * 111];
  const trackPoints = nodes.map(project);
  const distance = ([x1, y1], [x2, y2]) => Math.hypot(x2 - x1, y2 - y1);
  const anchors = stops.map((stop) => {
    const point = project(stop);
    let nearest = 0;
    let gap = Infinity;
    for (const [index, trackPoint] of trackPoints.entries()) {
      const candidate = distance(point, trackPoint);
      if (candidate < gap) {
        gap = candidate;
        nearest = index;
      }
    }
    return gap <= 16 ? nearest : nodeIndex(stop);
  });

  const xy = nodes.map(project);
  const neighbors = nodes.map(() => new Map());
  function addEdge(a, b, measured) {
    if (a === b || neighbors[a].has(b)) return;
    const length = distance(xy[a], xy[b]);
    const edge = { weight: measured ? length : 6 * length + 0.1, measured };
    neighbors[a].set(b, edge);
    neighbors[b].set(a, edge);
  }

  for (const path of tracks) {
    for (let i = 1; i < path.length; i++) addEdge(path[i - 1], path[i], true);
  }

  const { triangles } = Delaunator.from(xy);
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i];
    const b = triangles[i + 1];
    const c = triangles[i + 2];
    addEdge(a, b, false);
    addEdge(b, c, false);
    addEdge(c, a, false);
  }
  if (!triangles.length) {
    // Collinear points have no triangles. Join adjacent points instead.
    const sorted = nodes
      .map((_, index) => index)
      .sort((a, b) => nodes[a][0] - nodes[b][0] || nodes[a][1] - nodes[b][1]);
    for (let i = 1; i < sorted.length; i++)
      addEdge(sorted[i - 1], sorted[i], false);
  }

  const output = [anchors[0]];
  const measured = [];
  for (let i = 1; i < anchors.length; i++) {
    const start = anchors[i - 1];
    const end = anchors[i];
    if (start === end) continue;
    const costs = nodes.map(() => Infinity);
    const previous = new Map();
    const queue = new TinyQueue(
      [],
      (a, b) => a.cost - b.cost || a.node - b.node,
    );
    costs[start] = 0;
    queue.push({ node: start, cost: 0 });
    while (queue.length) {
      const { node, cost } = queue.pop();
      if (cost !== costs[node]) continue;
      if (node === end) break;
      for (const [next, { weight }] of neighbors[node]) {
        const candidate = cost + weight;
        if (candidate >= costs[next]) continue;
        costs[next] = candidate;
        previous.set(next, node);
        queue.push({ node: next, cost: candidate });
      }
    }
    assert(previous.has(end), "No path between consecutive station anchors");
    const chain = [];
    for (let node = end; node !== start; node = previous.get(node))
      chain.push(node);
    for (const node of chain.reverse()) {
      measured.push(neighbors[output.at(-1)].get(node).measured);
      output.push(node);
    }
  }
  return [
    output.map((index) => nodes[index]),
    measured,
    anchors.map((index) => nodes[index]),
  ];
}

const [inputPath, outputPath] = process.argv.slice(2);
if (!inputPath || !outputPath) {
  console.error("Usage: node scripts/connect_tracks.js INPUT.json OUTPUT.json");
  process.exit(1);
}

const input = JSON.parse(readFileSync(inputPath, "utf8"));
const result = Object.fromEntries(
  input.routes.map(({ name, cities }) => {
    const stops = cities.map((city) => {
      assert(input.cities[city], `Missing coordinates for ${city} (${name})`);
      return input.cities[city];
    });
    const line = connect(stops, input.geometry[name] || []);
    assert(line[0].length >= 2, `Insufficient path points for ${name}`);
    assert(!line[1].length || line[1].length === line[0].length - 1, name);
    return [name, line];
  }),
);
writeFileSync(outputPath, JSON.stringify(result, null, 2) + "\n");
