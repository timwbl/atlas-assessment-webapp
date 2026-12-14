export function isAltfragenBlock(block: string): boolean {
  const name = String(block || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return name.includes("altfrage") || name.includes("alte fragen");
}
