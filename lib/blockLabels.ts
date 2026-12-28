import { blockTitle, registeredBlock } from "./blockRegistry";

export function formatBlockLabel(block: string): string {
  const value = String(block || "").trim();
  if (!value) return "Block";
  if (value === "EKP" || value === "Psychologie") return value;
  const blockId = registeredBlock(value);
  if (blockId) return blockTitle(blockId.id);
  return /^block\b/i.test(value) ? value.replace(/^block\b/i, "Block") : `Block ${value}`;
}
