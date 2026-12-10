export function routePath(route, connected, officialPaths) {
  if (!route.project) {
    return connected[route.name] || officialPaths[route.name];
  }

  const anchors = route.waypoints.map(([, lon, lat]) => [lon, lat]);
  const points = [anchors[0]];
  const observed = [];
  for (const [index, anchor] of anchors.slice(1).entries()) {
    const segment = route.geometrySegments?.[index] || [];
    for (const [pointIndex, point] of segment.entries()) {
      points.push(point);
      observed.push(pointIndex > 0);
    }
    points.push(anchor);
    observed.push(false);
  }
  return [points, observed, anchors];
}
