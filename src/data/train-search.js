import { normalize } from "./atlas.js";
const tokens = (t) => normalize(t.number).split("/");
function expandNumber(value) {
  const parts = normalize(value).split("/");
  const first = parts[0].match(/^([A-Z]+)([0-9]+)$/);
  if (!first || parts.length === 1) return normalize(value);
  return parts
    .map((part, i) =>
      i && /^\d+$/.test(part)
        ? first[1] +
          first[2].slice(0, Math.max(0, first[2].length - part.length)) +
          part
        : part,
    )
    .join("/");
}
const hasNumber = (t, q) =>
  expandNumber(t.number) === expandNumber(q) || tokens(t).includes(q);

export { tokens, hasNumber };
