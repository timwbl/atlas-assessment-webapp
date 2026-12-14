export const EKP_CATALOG = {
  title: "EKP",
  studyYear: "year4",
  yearLabel: "4. Studienjahr",
  block: "Altfragen"
} as const;

export const EKP_CATALOGS = [
  { id: "altfragen_j4_ekp_altpruefungen", title: "EKP · Altprüfungsfragen", tag: "Altfrage" },
  { id: "altfragen_j4_ekp_selbsttest", title: "EKP · Selbsttestfragen", tag: "Selbsttest" }
] as const;

export function ekpCatalog(id: string) {
  return EKP_CATALOGS.find((item) => item.id === id);
}

export function ekpRoundUrl(id: string) {
  return `/quiz/${id}?mode=training&quick=random&limit=20&origin=altfragen`;
}
