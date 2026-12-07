export const project = ([lon, lat]) => [(lon - 80) * 15, (55 - lat) * 18];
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
