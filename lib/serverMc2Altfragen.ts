import "server-only";
import { activeCreated, readManifest } from "./editorial/storage";
import type { Manifest } from "./editorial/model";
import { mc2Catalog, semesterFour } from "./semesterFour";

// eMC2 starts in the private editor. Only a published, visible revision can be studied.
export async function loadMc2Assessment(id: string, manifest?: Manifest, now = Date.now()) {
  const slot = mc2Catalog(id);
  if (!slot) return null;
  const item = await activeCreated(id, manifest ?? (await readManifest()).data, now, "Altfrage");
  return item?.active && item.block === slot.catalogBlock && item.questions.length ? item : null;
}

export async function loadMc2Catalogs() {
  const { data } = await readManifest();
  const now = Date.now();
  const items = await Promise.all(semesterFour.map(({ catalogId }) => loadMc2Assessment(catalogId, data, now)));
  return items.filter(item => item !== null);
}
