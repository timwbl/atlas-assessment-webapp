import { examBlocks } from "./blockRegistry";

// A reserved catalogue ID is metadata only. It never creates an exercise or a score.
export const semesterFour = examBlocks("year2", "eMC2").map(b => ({
  number: b.number, subtitle: b.name, color: b.color, blockId: b.atlasId,
  catalogId: b.catalogId, catalogBlock: `Altfragen · J2 Block ${b.number}`,
}));

export function mc2Catalog(id: string) {
  return semesterFour.find(item => item.catalogId === id);
}
