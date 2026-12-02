import rows from "./timetable.json" with { type: "json" };
import stations from "./stations.json" with { type: "json" };
// Public passenger timetable snapshot and WGS84 passenger map reference points.

const version = "2026.11.27";
const source = "https://raillog.top/api-docs/timetable.html";
const endpoint = (n) =>
  "https://api.raillog.top/api/train-timetables?trainNumber=" +
  encodeURIComponent(n) +
  "&version=" +
  version;

const gtfs =
  "https://github.com/wensimehrp/chinese-railway-gtfs/releases/tag/gtfs-20261124-112841";
const trains = rows.map(
  ([
    number,
    origin,
    destination,
    stops,
    routeNames,
    reference,
    description,
    shapeId,
  ]) => ({
    number,
    origin,
    destination,
    stops,
    routeNames,
    shapeId,
    source: reference === 0 ? gtfs : reference || endpoint(number),
    description: description || "RailLog 客运时刻表快照",
  }),
);
const pending = new Map();
async function retrieve(train) {
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), 11000);
  try {
    const res = await fetch(endpoint(train.number), {
      signal: control.signal,
      credentials: "omit",
    });
    if (!res.ok) return [];
    const data = await res.json(),
      numbers = new Set(train.number.split("/"));
    if (
      data.version !== version ||
      !String(data.train_codes || "")
        .split("/")
        .some((n) => numbers.has(n)) ||
      !Array.isArray(data.stops)
    )
      return [];
    const stops = data.stops.map((s) => s.station_name);
    if (
      stops.length < 2 ||
      !stops.every((n) => typeof n === "string" && n.length) ||
      data.stops.some((s) => s.anomaly === "train_unreliable")
    )
      return [];
    train.stops = stops;
    train.origin = stops[0];
    train.destination = stops.at(-1);
    return stops;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    pending.delete(train.number);
  }
}
function fetchStops(train) {
  if (train.stops.length) return Promise.resolve(train.stops);
  if (!pending.has(train.number)) pending.set(train.number, retrieve(train));
  return pending.get(train.number);
}
const alphabet =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const chunks = new Map();
async function loadShapeChunk(chunk) {
  const response = await fetch(
    `${import.meta.env.BASE_URL}train-shapes/${chunk}.json`,
  );
  if (!response.ok) throw new Error("shape unavailable");
  return response.json();
}
async function fetchShape(train, fetchChunk = loadShapeChunk) {
  if (!train.shapeId) return [];
  const id = train.shapeId,
    chunk = Math.floor(id / 128);
  try {
    if (!chunks.has(chunk))
      chunks.set(
        chunk,
        fetchChunk(chunk).catch((err) => {
          chunks.delete(chunk);
          throw err;
        }),
      );
    const encoded = (await chunks.get(chunk))[id];
    if (!encoded) return [];
    let position = 0,
      x = 0,
      y = 0;
    const result = [];
    function read() {
      let value = 0,
        shift = 0,
        digit;
      do {
        digit = alphabet.indexOf(encoded[position++]);
        if (digit < 0 || shift > 25) throw Error("invalid shape");
        value += (digit & 31) * 2 ** shift;
        shift += 5;
      } while (digit & 32);
      return value % 2 ? -(value + 1) / 2 : value / 2;
    }
    while (position < encoded.length) {
      x += read();
      y += read();
      result.push([x / 10000, y / 10000]);
    }
    return result;
  } catch {
    return [];
  }
}
export const passenger = {
  fetchShape,
  gtfs,
  gtfsLicense: "https://creativecommons.org/licenses/by/4.0/",
  gtfsCredit:
    "wensimehrp (Jeremy Gao), China Railway Timetable GTFS; RailGo-Parser; © OpenStreetMap contributors. Schedules filtered by date, track geometry simplified.",
  asOf: version,
  source,
  stations,
  trains,
  fetchStops,
  stationSource:
    "https://github.com/linroger/china-hsr-simulation/blob/755d233b797d08090617bfae38a0ee8f0940c211/public/station-data.json",
};
