export const routeDashes = {
  schematic: [0.05, 6.2],
  construction: [10, 4],
  planning: [12, 4, 1, 4],
};

export const projection = {
  originLon: 80,
  originLat: 55,
  lonScale: 15,
  latScale: 18,
};

export const dashArray = (style, scale = 1) =>
  routeDashes[style].map((unit) => unit * scale).join(" ");

export const project = ([lon, lat]) => [
  (lon - projection.originLon) * projection.lonScale,
  (projection.originLat - lat) * projection.latScale,
];
export const unproject = ([x, y]) => [
  x / projection.lonScale + projection.originLon,
  projection.originLat - y / projection.latScale,
];
export const dPath = (points) =>
  points.length
    ? "M" + points.map((p) => p.map((v) => +v.toFixed(4)).join(",")).join("L")
    : "";
export function bounds(points, pad = 45) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const [x, y] of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return {
    x: left - pad,
    y: top - pad,
    w: right - left + pad * 2,
    h: bottom - top + pad * 2,
  };
}

// Station reference points sit off the sampled centerline. A straight join of
// at most this length is the same junction; longer breaks stay schematic.
export const stationJoinKm = 0.75;

export function kilometers([lon1, lat1], [lon2, lat2]) {
  const longitudeScale = Math.cos(((lat1 + lat2) * Math.PI) / 360);
  return 111.2 * Math.hypot((lon2 - lon1) * longitudeScale, lat2 - lat1);
}

export function joinStationApproaches(
  points,
  observed,
  anchors,
  maxKm = stationJoinKm,
) {
  if (!observed?.length || anchors?.length < 2) return observed;
  const next = observed.slice();
  let index = 0;
  const indices = [];
  for (const anchor of anchors) {
    while (index < points.length && kilometers(points[index], anchor) >= 0.01)
      index++;
    if (index >= points.length) return observed;
    indices.push(index++);
  }
  const length = (from, to) => {
    let total = 0;
    for (let i = from; i < to; i++)
      total += kilometers(points[i], points[i + 1]);
    return total;
  };
  for (let station = 1; station < indices.length; station++) {
    const start = indices[station - 1];
    const end = indices[station];
    if (!next.slice(start, end).some(Boolean)) continue;
    let head = start;
    while (head < end && !observed[head]) head++;
    if (head > start && length(start, head) <= maxKm)
      for (let i = start; i < head; i++) next[i] = true;
    let tail = end;
    while (tail > start && !observed[tail - 1]) tail--;
    if (tail < end && length(tail, end) <= maxKm)
      for (let i = tail; i < end; i++) next[i] = true;
  }
  return next;
}

// One marker is drawn when same-name anchors lie within this distance.
const sharedStationKm = 0.35;

export function harmonizeStationAnchors(lines, maxKm = sharedStationKm) {
  const located = [];
  for (const line of lines) {
    let index = 0;
    line.anchors.forEach((anchor, stop) => {
      while (
        index < line.points.length &&
        kilometers(line.points[index], anchor) >= 0.01
      )
        index++;
      located.push({
        line,
        stop,
        vertex: index < line.points.length ? index : -1,
        point: anchor,
      });
      if (index < line.points.length) index++;
    });
  }
  const byName = new Map();
  for (const entry of located) {
    const name = entry.line.names[entry.stop];
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(entry);
  }
  for (const entries of byName.values()) {
    let spread = 0;
    for (let i = 0; i < entries.length; i++) {
      for (const other of entries.slice(i + 1))
        spread = Math.max(spread, kilometers(entries[i].point, other.point));
    }
    if (spread <= 0.02 || spread > maxKm) continue;
    const counts = new Map();
    for (const entry of entries) {
      const key = entry.point.map((value) => value.toFixed(5)).join(",");
      const count = counts.get(key) || {
        hits: 0,
        operating: 0,
        point: entry.point,
      };
      count.hits++;
      if (!entry.line.route.project) count.operating++;
      counts.set(key, count);
    }
    const canonical = [...counts.values()].sort(
      (a, b) =>
        b.operating - a.operating ||
        b.hits - a.hits ||
        a.point[0] - b.point[0] ||
        a.point[1] - b.point[1],
    )[0].point;
    for (const entry of entries) {
      if (entry.vertex < 0 || kilometers(entry.point, canonical) < 0.005)
        continue;
      const point = canonical.slice();
      entry.line.points[entry.vertex] = point;
      entry.line.anchors[entry.stop] = point.slice();
    }
  }
}

export function classifiedPaths(points, observed) {
  let measured = "",
    schematic = "";
  let start = 0;
  for (let end = 1; end < points.length; end++) {
    const hasTrack = Boolean(observed[end - 1]);
    if (end < points.length - 1 && hasTrack === Boolean(observed[end]))
      continue;
    const run = dPath(points.slice(start, end + 1));
    if (hasTrack) measured += run;
    else schematic += run;
    start = end;
  }
  return { measured, schematic };
}

// A shared railway station can have separate reference points on its platforms.
export function sameStationLocation([x1, y1], [x2, y2]) {
  const latitude = projection.originLat - (y1 + y2) / (projection.latScale * 2);
  const longitudeScale = Math.cos((latitude * Math.PI) / 180);
  return (
    111.2 *
      Math.hypot(
        ((x2 - x1) / projection.lonScale) * longitudeScale,
        (y2 - y1) / projection.latScale,
      ) <=
    0.35
  );
}
