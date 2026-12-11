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
