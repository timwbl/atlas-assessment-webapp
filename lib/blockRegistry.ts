// One record per teaching block. Scoped IDs drive the UI. Storage, history,
// question pools and imported documents retain their original identifiers.
const curriculum = [
  [
    1,
    "HS2025",
    1,
    "eMC1",
    "Grundprinzipien lebender Zellen, Organismen und Systeme",
    "heart",
    "#A40848",
    "altfragen_block_1_hs_v1",
  ],
  [1, "HS2025", 2, "eMC2", "Bio-Statistik", "cells", "#BF1818", "altfragen_block_2_hs_v1"],
  [1, "HS2025", 3, "eMC2", "Signalentstehung und Weitergabe", "pulse", "#ED5E00", "altfragen_block_3_hs_v1"],
  [
    1,
    "HS2025",
    4,
    "eMC2",
    "Stoffliche Informationsübertragung von DNA zu Proteinen",
    "atom",
    "#F89E15",
    "altfragen_block_4_hs_v1",
  ],
  [1, "FS2026", 5, "eMC3", "Medical Humanities", "ethics", "#1E7022", "altfragen_block_5_v1"],
  [1, "FS2026", 6, "eMC4", "Mensch in Beziehung zu seiner Umwelt", "planetary", "#005B4D", "altfragen_block_6_v1"],
  [1, "FS2026", 7, "eMC3", "Psychosoziale Medizin", "psychosocial", "#007783", "altfragen_block_7_v1"],
  [
    1,
    "FS2026",
    8,
    "eMC3",
    "Zelluläre Prozesse und Biomechanik der Muskelfunktion",
    "movement",
    "#0957B9",
    "altfragen_block_8_v1",
  ],
  [
    1,
    "FS2026",
    9,
    "eMC4",
    "Entwicklung, Genetik und Embryologie",
    "development",
    "#182588",
    "altfragen_block_9_v1",
  ],
  [
    2,
    "HS2026",
    1,
    "eMC1",
    "Herz-Kreislauf, Gastransport, Atmung",
    "cardio",
    "#BF1818",
    "altfragen_j2_mc1_block_1",
  ],
  [2, "HS2026", 2, "eMC1", "Verdauung, Metabolismus", "metabolism", "#ED5E00", "altfragen_j2_mc1_block_2"],
  [
    2,
    "HS2026",
    3,
    "eMC1",
    "Niere, Wasser- und Elektrolythaushalt, Säure-Basen-Haushalt",
    "kidney",
    "#F89E15",
    "altfragen_j2_mc1_block_3",
  ],
  [2, "FS2027", 4, "eMC2", "Blut und Abwehr", "blood", "#1E7022", "altfragen_j2_mc2_block_4"],
  [
    2,
    "FS2027",
    5,
    "eMC2",
    "Endokrinologie, Reproduktionsorgane, Sexualität",
    "endocrine",
    "#005B4D",
    "altfragen_j2_mc2_block_5",
  ],
  [2, "FS2027", 6, "eMC2", "ZNS, Sinnesorgane, Verhalten", "neuro", "#007783", "altfragen_j2_mc2_block_6"],
  [3, "HS2027", 1, "eMC1", "Pathologie", "cells", "#A40848", "altfragen_j3_mc1_block_1"],
  [3, "HS2027", 2, "eMC1", "Störungen des Atemapparates", "respiration", "#BF1818", "altfragen_j3_mc1_block_2"],
  [3, "HS2027", 3, "eMC1", "Herz, Kreislauf, Blut", "cardio", "#ED5E00", "altfragen_j3_mc1_block_3"],
  [
    3,
    "HS2027",
    4,
    "eMC1",
    "Störungen der Homöostase durch die Niere",
    "kidney",
    "#F89E15",
    "altfragen_j3_mc1_block_4",
  ],
  [3, "HS2027", 5, "eMC1", "Klinische Epidemiologie", "epidemiology", "#1E7022", "altfragen_j3_mc1_block_5"],
  [
    3,
    "FS2028",
    6,
    "eMC2",
    "Störungen des Gastrointestinaltraktes und Metabolismus",
    "metabolism",
    "#005B4D",
    "altfragen_j3_mc2_block_6",
  ],
  [3, "FS2028", 7, "eMC2", "Altern", "ageing", "#007783", "altfragen_j3_mc2_block_7"],
  [
    3,
    "FS2028",
    8,
    "eMC2",
    "Endokrinologie (Störungen des Hormonstoffwechsels)",
    "endocrine",
    "#0957B9",
    "altfragen_j3_mc2_block_8",
  ],
  [3, "FS2028", "9a", "eMC2", "Pathophysiologie des Nervensystems", "neuro", "#182588", "altfragen_j3_mc2_block_9a"],
  [3, "FS2028", "9b", "eMC2", "Psychopathologie", "brain", "#351796", "altfragen_j3_mc2_block_9b"],
  [
    3,
    "FS2028",
    10,
    "eMC2",
    "Störungen der Auseinandersetzung zwischen körpereigen und körperfremd",
    "shield",
    "#5C0D8F",
    "altfragen_j3_mc2_block_10",
  ],
] as const;

export type BlockTerm = (typeof curriculum)[number][1];
export const blockRegistry = curriculum.map(([year, term, number, exam, name, icon, color, catalogId]) => ({
  id: `j${year}-block${number}`,
  atlasId: year === 1 ? `block${number}` : `j${year}-block${number}`,
  downloadId: `${term}-block-${number}`,
  year,
  studyYear: `year${year}` as const,
  term,
  number,
  exam,
  name,
  icon,
  color,
  catalogId: String(catalogId),
  label: `${year}. Jahr · Block ${number}`,
}));

export type StudyBlock = (typeof blockRegistry)[number];

// Stored documents and URLs keep their dated IDs. Labels use the study year.
const termYears = new Map(curriculum.map(([year, term]) => [term, year] as const));
export const teachingTerms = [...termYears].map(([id, year], index) => {
  const season = id.slice(0, 2);
  const order = index + 1;
  return {
    id,
    order,
    title: `${year}. Studienjahr · ${order}. Semester (${season})`,
    shortTitle: `${year}. Studienjahr · ${season}`,
  };
});

const index = new Map<string, StudyBlock>();
for (const b of blockRegistry) {
  for (const id of [b.id, b.atlasId, b.downloadId, b.catalogId, b.label, b.label + " · " + b.name]) {
    index.set(id.toLowerCase(), b);
  }
}

/** Resolve only registered keys. An unqualified imported "Block 1" is a legacy
 * first-year source, never a way to select block 1 in an arbitrary year. */
export function registeredBlock(value?: string | null) {
  if (typeof value !== "string" || !value) return;
  const key = value.trim().toLowerCase();
  const known = index.get(key);
  if (known) return known;
  // TB is the third year's notation. There is no combined TB9.
  const topic = key.match(/^(?:(?:j|year\s*|sj)3[- _]*)?tb[- _]*(\d+[ab]?)$/);
  if (topic) return index.get(`j3-block${topic[1]}`);
  const label = key.match(
    /^(?:(?:j|year\s*|sj)([123])[- _]*|([123])\.\s*(?:studien)?jahr\s*[·-]?\s*)?block[- _]*(\d+[ab]?)$/,
  );
  if (label) return index.get(`j${label[1] || label[2] || 1}-block${label[3]}`);
}

export function examBlocks(year: string, exam: string) {
  return blockRegistry.filter((b) => b.studyYear === year && b.exam === exam);
}

export function blockTitle(value: string) {
  const block = registeredBlock(value);
  return block ? `${block.label} · ${block.name}` : value;
}
