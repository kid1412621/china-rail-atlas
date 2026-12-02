import { defineConfig } from "vite";
import timetable from "./src/data/timetable.json" with { type: "json" };

const services = new Map();
for (const [index, [number, , , , routeNames]] of timetable.entries()) {
  for (const name of routeNames || []) {
    if (!services.has(name)) services.set(name, []);
    services.get(name).push({ index, number });
  }
}

const compareNumbers = new Intl.Collator("en", { numeric: true }).compare;
const routeServices = Array.from(services, ([name, trains]) => [
  name,
  trains.sort((a, b) => compareNumbers(a.number, b.number)).slice(0, 8),
]);

export default defineConfig({
  base: "./",
  json: { stringify: true },
  define: {
    __TIMETABLE_SUMMARY__: { count: timetable.length, routeServices },
  },
});
