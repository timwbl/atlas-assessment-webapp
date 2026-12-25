export function zurich(input: string) {
  if (!input) return "";
  const ts = Date.parse(input + ":00Z");
  if (!Number.isFinite(ts)) return "";
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Zurich",
    dateStyle: "short",
    timeStyle: "short",
  });
  const found = [1, 2]
    .map((n) => new Date(ts - n * 3600000))
    .filter((d) => fmt.format(d).replace(" ", "T") === input);
  return found.length === 1 ? found[0].toISOString() : "";
}
