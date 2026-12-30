import { existsSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import release from "../plugins/atlas-j3/files.json";
import introductions from "../plugins/atlas-j3/introductions.json";

// Only names in the approved release can resolve to the server-only directory.
// Metadata, content revisions and order stay the same as for the base catalogue.
const legacy = path.join(process.cwd(), "public", "assessments");
const privateBase = path.join(process.cwd(), ".atlas-build", "j3-hs26");
export const j3Hashes: Record<string, string> = release;
// Hash of the validated 20-question edition, before the five new questions.
export const j3Introductions: Record<string, { file: string; revision: string }> = introductions;

export function assessmentPath(file: string) {
  if (file !== path.basename(file) || !file.endsWith(".json")) throw new Error("Ungültiger Katalogpfad.");
  if (!Object.hasOwn(j3Hashes, file)) return path.join(legacy, file);
  const source = path.join(privateBase, file);
  return existsSync(source + ".gz") ? source + ".gz" : source;
}

// Keep compressed private sets in the function bundle. Validate and identify
// the original JSON bytes, independent of the on-disk representation.
export function assessmentBytes(filename: string, bytes: Buffer) {
  return filename.endsWith(".gz") ? gunzipSync(bytes, { maxOutputLength: 8 * 1024 * 1024 }) : bytes;
}

export function assessmentFiles() {
  const entries = readdirSync(legacy);
  if (entries.some(file => /^J3_Block[1-5]_/i.test(file))) {
    throw new Error("Die J3-Herbstübungen dürfen nicht unter public liegen.");
  }
  const files = entries.filter(file => file.toLowerCase().endsWith(".json"));
  // A public code checkout can build without the private teaching material.
  // Netlify production must always contain the complete approved release.
  const required = process.env.ATLAS_PRIVATE_J3 === "1" ||
    (process.env.NETLIFY === "true" && process.env.CONTEXT === "production");
  if (existsSync(privateBase)) {
    const local = readdirSync(privateBase)
      .filter(file => /\.json(?:\.gz)?$/i.test(file))
      .map(file => file.replace(/\.gz$/, ""));
    if (local.length !== 112 || new Set(local).size !== local.length || local.length !== Object.keys(j3Hashes).length ||
        local.some(file => !Object.hasOwn(j3Hashes, file))) {
      throw new Error("Der private J3-Katalog ist unvollständig oder enthält unerwartete Dateien.");
    }
    files.push(...local);
  } else if (required) {
    throw new Error("Die freigegebenen J3-Übungen fehlen im Produktionsbuild.");
  }
  return files.sort((a, b) => a.localeCompare(b, "de", { numeric: true, sensitivity: "base" }));
}
