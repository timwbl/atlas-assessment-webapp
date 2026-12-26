import { registeredBlock } from "./blockRegistry";

export function blockColor(block: string): string {
  const value = String(block || "").trim().toLowerCase();
  const known = registeredBlock(value);
  if (known) return known.color;
  if (value === "ekp") return "var(--atlas-violet)";
  if (value === "altfragen") return "#8e8e93";
  if (value === "prüfungssimulationen" || value === "pruefungssimulationen") return "#1d1d1f";
  return "var(--atlas-blue, #0a84ff)";
}
