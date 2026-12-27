import "server-only";
import { activeCreated, readManifest } from "./editorial/storage";
import type { Manifest } from "./editorial/model";
import { managedCatalog, managedCatalogs } from "./managedAltfragen";

// Only a published, visible revision can be studied.
export async function loadManagedAssessment(id: string, manifest?: Manifest, now = Date.now()) {
  const slot = managedCatalog(id);
  if (!slot) return null;
  const item = await activeCreated(id, manifest ?? (await readManifest()).data, now, "Altfrage");
  return item?.active && item.block === slot.catalogBlock && item.questions.length ? item : null;
}

export async function loadManagedCatalogs(year: string, exam: string) {
  const { data } = await readManifest();
  const now = Date.now();
  const slots = managedCatalogs.filter(slot => slot.year === year && slot.exam === exam);
  const items = await Promise.all(slots.map(({ catalogId }) => loadManagedAssessment(catalogId, data, now)));
  return items.filter(item => item !== null);
}
