export const EKP_CATALOG = {
  title: "EKP",
  studyYear: "year4",
  yearLabel: "4. Studienjahr",
  block: "Altfragen"
} as const;

// Keep the historical key stable across scopes, grants and saved sessions.
export const EKP_SELF_TEST_ID = "altfragen_j4_ekp_selbsttest";
// A regular, public exercise. It must never be treated as a legacy exam
// catalogue or acquire the access scope of a private source.
export const EKP_PRACTICE_ID = "assessment_j4_ekp_uebungsfragen";
export const isEkpPractice = (id?: string) => id === EKP_PRACTICE_ID;
export function isEkpExercise(id?: string) {
  return isEkpPractice(id) || isEkpSelfTest(id);
}
export const EKP_CATALOGS = [
  { id: "altfragen_j4_ekp_altpruefungen", title: "EKP · Altprüfungsfragen", tag: "Altfrage" },
  { id: EKP_SELF_TEST_ID, title: "EKP · Selbsttestfragen", tag: "Selbsttest" }
] as const;

export const isEkpSelfTest = (id?: string) => id === EKP_SELF_TEST_ID;

export function ekpCatalog(id: string) {
  return EKP_CATALOGS.find((item) => item.id === id);
}
