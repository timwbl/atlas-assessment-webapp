import { promises as fs } from "node:fs";
import path from "node:path";
import { assessmentBytes, assessmentPath } from "./assessmentFiles";
import { validateAssessment } from "./assessmentValidator";
import type { LoadedAssessmentSummary } from "./types";

type IndexedSummary = LoadedAssessmentSummary & { revision?: string };
type BaseRequest = { file: string; assessment: { id: string } | null; revision?: string };
let index: Promise<IndexedSummary[] | null> | undefined;

// The index travels with a single immutable deployment. Development, test
// fixtures and a build without the optional file keep the original code path.
export function assessmentIndex() {
  if (process.env.NODE_ENV !== "production") return Promise.resolve(null);
  return (index ??= fs
    .readFile(path.join(process.cwd(), ".atlas-build", "assessments.json"), "utf8")
    .then((text) => JSON.parse(text) as IndexedSummary[])
    .catch(() => null));
}

// Reuse only immutable files which shipped with this build. Every caller
// applies the current publication, pauses and quiz rules *after* this read.
// Keep at most a few rounds and share concurrent reads of the same file.
const recent = new Map<string, ReturnType<typeof readBase>>();
export function indexedBase(row: BaseRequest) {
  if (process.env.NODE_ENV !== "production" || !row.revision) return readBase(row);
  const key = row.file + ":" + row.revision;
  const previous = recent.get(key);
  if (previous) recent.delete(key);
  const request =
    previous ||
    readBase(row).catch((error) => {
      if (recent.get(key) === request) recent.delete(key);
      throw error;
    });
  recent.set(key, request);
  if (recent.size > 48) recent.delete(recent.keys().next().value!);
  return request;
}

async function readBase(row: BaseRequest) {
  // File names come only from the build index or the approved J3 release list.
  const filename = assessmentPath(row.file);
  const data = assessmentBytes(filename, await fs.readFile(filename));
  const parsed = validateAssessment(JSON.parse(data.toString("utf8")));
  if (!parsed.ok || parsed.value.active === false || parsed.value.id !== row.assessment?.id)
    throw new Error("Der Übungsindex passt nicht zur ausgelieferten Datei.");
  return parsed.value;
}
