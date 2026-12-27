import { blockRegistry } from "./blockRegistry";

// These blocks have no base files. Each slot is reserved for one protected
// editorial publication and contributes no questions until its release.
export const managedCatalogs = blockRegistry
  .filter(b => b.year === 3 || (b.year === 2 && b.exam === "eMC2"))
  .map(b => ({
    family: b.year === 2 ? "mc2" as const : b.exam === "eMC1" ? "j3mc1" as const : "j3mc2" as const,
    year: b.studyYear,
    term: b.term,
    exam: b.exam,
    label: b.label,
    subtitle: b.name,
    blockId: b.atlasId,
    catalogId: b.catalogId,
    catalogBlock: `Altfragen · J${b.year} Block ${b.number}`,
  }));

type ManagedFamily = (typeof managedCatalogs)[number]["family"];
export type CatalogFamily = ManagedFamily | "year1" | "mc1" | "ekp";

export function managedCatalog(id: string) {
  return managedCatalogs.find(slot => slot.catalogId === id);
}

export function catalogFamily(year: string | null, exam: string | null): CatalogFamily | undefined {
  if (year === "year1") return "year1";
  if (year === "year4") return "ekp";
  if (year === "year2" && exam === "eMC1") return "mc1";
  return managedCatalogs.find(slot => slot.year === year && slot.exam === exam)?.family;
}
