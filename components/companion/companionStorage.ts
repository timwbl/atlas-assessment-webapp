import type { Anchor, AriChoice } from "./companion.types";

export function parseChoice(raw: unknown): AriChoice | undefined {
  const value = raw as Partial<AriChoice> | null;
  if (value?.version === 1 && typeof value.ariEnabled === "boolean")
    return { version: 1, ariEnabled: value.ariEnabled };
}

type Key = "choice" | "pending" | "anchor" | "reduce";
function read(id: string, key: Key) {
  try { return JSON.parse(localStorage.getItem(`atlas:ari:v1:${id}:${key}`) || "null"); }
  catch { return null; }
}
export function store(id: string, key: Key, value: Anchor | boolean | AriChoice) {
  try {
    const name = `atlas:ari:v1:${id}:${key}`;
    if (value === null) localStorage.removeItem(name);
    else localStorage.setItem(name, JSON.stringify(value));
  } catch { /* Session state still works. */ }
}
export const savedChoice = (id: string) => parseChoice(read(id, "choice"));
export const pendingChoice = (id: string) => parseChoice(read(id, "pending"));
export function readAnchor(id: string): Anchor {
  const point = read(id, "anchor");
  const valid = (n: unknown) => typeof n === "number" && n >= 0 && n <= 1;
  return valid(point?.x) && valid(point?.y) ? { x: point.x, y: point.y } : null;
}
export function readReduction(id: string) {
  const preference = read(id, "reduce");
  if (typeof preference === "boolean") return preference;
  // Respect the former device-wide accessibility setting, never legacy visibility.
  try { return localStorage.getItem("atlas:companion:reduced-motion") === "true"; }
  catch { return false; }
}

export function initialVisibility(defaultOn: boolean, legacy: boolean, remote?: AriChoice, local?: AriChoice) {
  return local?.ariEnabled ?? remote?.ariEnabled ?? (legacy || defaultOn);
}
