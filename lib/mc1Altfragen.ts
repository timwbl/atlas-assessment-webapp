import { blockRegistry, examBlocks } from "./blockRegistry";

const winter = examBlocks("year2", "eMC1");
const J2_MC1_BLOCKS = winter.map(b => b.atlasId);

export const MC1_CATALOGS = [
  { id: winter[0].catalogId, count: 39, blocks: [J2_MC1_BLOCKS[0]] },
  { id: winter[1].catalogId, count: 47, blocks: [J2_MC1_BLOCKS[1]] },
  { id: winter[2].catalogId, count: 21, blocks: [J2_MC1_BLOCKS[2]] },
  { id: "altfragen_j2_mc1_querschnitt", count: 8, blocks: J2_MC1_BLOCKS },
  { id: "altfragen_j2_mc1_mischserie_a", count: 35, blocks: J2_MC1_BLOCKS },
  { id: "altfragen_j2_mc1_mischserie_b", count: 35, blocks: J2_MC1_BLOCKS },
] as const;

export function mc1Catalog(id: string) {
  return MC1_CATALOGS.find((catalog) => catalog.id === id);
}

export function mc1CatalogBlockLabel(id: string): string | undefined {
  const catalog = mc1Catalog(id);
  if (catalog) return catalog.blocks.length === 1 ? `Block ${catalog.blocks[0].slice(-1)}` : "Blöcke 1–3";
}

// Stable source IDs: the two legacy lists still exist in storage and in past attempts.
export const yearOneCatalogIds: string[] = blockRegistry.filter(b => b.year === 1).map(b => b.catalogId);
export function isYearOneCatalog(id: string) { return yearOneCatalogIds.includes(id); }

export function isLegacyMc1Series(id: string) {
  return /^altfragen_j2_mc1_mischserie_[ab]$/.test(id);
}

// Only block assignments, no protected question or answer texts.
const oldBlocks:Record<string,string> = {
  a:"32111223132323211131122131322211322",
  b:"21132112331323222122221323131113121"
};
export function mc1Destination(id:string) {
  const match=/^altfragen_j2_mc1_mischserie_([ab])_\1(\d{2})$/.exec(id);
  const block=match && oldBlocks[match[1]][Number(match[2])-1];
  return block ? "altfragen_j2_mc1_block_"+block : undefined;
}
