const J2_MC1_BLOCKS = ["j2-block1", "j2-block2", "j2-block3"] as const;

export const MC1_CATALOGS = [
  { id: "altfragen_j2_mc1_block_1", count: 39, blocks: [J2_MC1_BLOCKS[0]] },
  { id: "altfragen_j2_mc1_block_2", count: 47, blocks: [J2_MC1_BLOCKS[1]] },
  { id: "altfragen_j2_mc1_block_3", count: 21, blocks: [J2_MC1_BLOCKS[2]] },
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
export const yearOneCatalogIds = Array.from({length:9}, (_,i) =>
  `altfragen_block_${i+1}${i<4 ? "_hs" : ""}_v1`);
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
