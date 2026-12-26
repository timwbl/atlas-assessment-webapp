// Subject names and colours follow the corresponding Notability folders.
// A reserved catalogue ID is metadata only. It never creates an exercise or a score.
export const semesterFour = [
  {
    number: 4,
    subtitle: "Blut und Abwehr",
    color: "#1E7022",
    matchTerms: ["j2 block 4", "blut", "abwehr"],
  },
  {
    number: 5,
    subtitle: "Endokrinologie, Reproduktionsorgane, Sexualität",
    color: "#005B4D",
    matchTerms: ["j2 block 5", "endokrinologie", "reproduktion", "sexualitat", "sexualität"],
  },
  {
    number: 6,
    subtitle: "ZNS, Sinnesorgane, Verhalten",
    color: "#007783",
    matchTerms: ["j2 block 6", "zns", "sinnesorgane", "verhalten"],
  },
].map((item) => ({
  ...item,
  blockId: `j2-block${item.number}`,
  catalogId: `altfragen_j2_mc2_block_${item.number}`,
  catalogBlock: `Altfragen · J2 Block ${item.number}`,
}));

export function mc2Catalog(id: string) {
  return semesterFour.find((item) => item.catalogId === id);
}
