import { placementConflict, psychologyOrder, psychologyPlacement } from "./psychologyCatalog";
import { restoreCourse } from "./psychologyLegacy";
import type { Assessment, AssessmentSummary } from "./types";
import { summarizeAssessment } from "./assessmentSummary";
import { explanationErrors, validateAssessment } from "./assessmentValidator";
import { psychologyId } from "./studyArea";
import { store, Failure, conflict, digest } from "./editorial/storage";

type Edition = { key: string; summary: AssessmentSummary };
type Entry = { draft?: Edition; live?: Edition; hidden?: boolean };
type Index = Record<string, Entry>;
const registry = () => store("atlas-psychology");

function parse(value: unknown): Assessment {
  const result = validateAssessment(value);
  if (!result.ok) throw new Failure(result.errors.slice(0, 3).join(" "));
  const a = restoreCourse(result.value);
  if (
    a.block !== "Psychologie" ||
    !psychologyId(a.id) ||
    a.questions.some(
      (q) =>
        !psychologyId(q.id) ||
        q.sourceAssessmentId ||
        q.sourceQuestionId ||
        (a.psychology && ((q.blockId && q.blockId !== a.psychology.blockId) ||
          (q.lectureId && q.lectureId !== a.psychology.lectureId))) ||
        q.images?.some((image) => image.src.startsWith("/") && !image.src.startsWith("/psychology/")),
    )
  )
    throw new Failure(
      "Nur Psychologie-Sets mit Block Psychologie, eigenen psy_-IDs und eigenen Bildern sind zulässig.",
    );
  if (a.psychology) {
    const goals = new Set(a.learningObjectives.map(item => item.id));
    if (goals.size !== a.learningObjectives.length ||
        a.questions.some(q => !goals.has(q.learningObjectiveId) || q.learningObjectiveIds?.some(id => !goals.has(id))))
      throw new Failure("Jede Frage braucht ein eindeutiges Lernziel dieser Vorlesung.");
    const missing = explanationErrors(a);
    if (missing.length) throw new Failure(missing.slice(0, 3).join(" "));
  }
  // The medical subject classifier is not used in this catalogue.
  delete a.subject;
  delete a.contentVersion;
  return { ...a, active: true };
}

async function index() {
  const result = await registry().getWithMetadata("index", { type: "json" });
  if (result && !result.etag) throw new Failure("Versionskennung fehlt.", 503);
  return { sets: (result?.data ?? {}) as Index, version: result?.etag || "" };
}

async function load(edition: Edition) {
  const a = (await registry().get("revision/" + edition.key, { type: "json" })) as Assessment | null;
  if (!a || a.id !== edition.summary.id || digest(a) !== edition.key)
    throw new Failure("Fassung fehlt.", 503);
  if (a.psychology && !psychologyPlacement(a.psychology))
    throw new Failure("Vorlesungspfad fehlt.", 503);
  return { ...restoreCourse(a), contentVersion: edition.key };
}

export async function publishedPsychology(id: string, version?: string | null) {
  if (!psychologyId(id)) return null;
  const entry = (await index()).sets[id];
  if (!entry?.live || entry.hidden || (version && version !== entry.live.key)) return null;
  return load(entry.live);
}

export async function psychologyAction(admin: boolean, body: Record<string, unknown>): Promise<unknown> {
  const { action, id } = body;
  const writing = action === "import" || action === "publish" || action === "hide";
  if (!admin && action !== "list" && action !== "open") throw new Failure("Nicht verfügbar.", 404);
  if (action === "open" || action === "preview") {
    if (typeof id !== "string" || !psychologyId(id)) throw new Failure("Ungültige Übung.");
    const entry = (await index()).sets[id];
    const edition =
      action === "preview" ? entry?.draft || entry?.live : entry?.hidden ? undefined : entry?.live;
    if (!edition) throw new Failure("Diese Übung ist nicht verfügbar.", 404);
    return { admin, assessment: await load(edition) };
  }
  if (!writing && action !== "list") throw new Failure("Ungültige Aktion.");
  const { sets, version } = await index();
  if (writing) {
    if (!admin || body.version !== version) conflict();
    const checkPlacement = (item: AssessmentSummary) => {
      const peers = Object.values(sets).flatMap(e => [e.live, e.draft].flatMap(r => r ? [r.summary] : []));
      const warning = placementConflict(restoreCourse(item), peers.map(restoreCourse));
      if (warning) throw new Failure(warning);
    };
    if (action === "import") {
      const a = parse(body.set);
      const key = digest(a);
      const summary = summarizeAssessment({ ...a, contentVersion: key });
      checkPlacement(summary);
      await registry().setJSON("revision/" + key, a, { onlyIfNew: true });
      sets[a.id] = { ...sets[a.id], draft: { key, summary } };
    } else {
      if (typeof id !== "string" || !psychologyId(id) || !sets[id]) throw new Failure("Übung fehlt.");
      const entry = sets[id];
      if (action === "hide") entry.hidden = true;
      else {
        const next = entry.draft || entry.live;
        if (!next) throw new Failure("Entwurf fehlt.");
        checkPlacement(next.summary);
        await load(next);
        sets[id] = { live: next };
      }
    }
    const result = await registry().setJSON(
      "index",
      sets,
      version ? { onlyIfMatch: version } : { onlyIfNew: true },
    );
    if (!result.modified) conflict();
    return psychologyAction(admin, { action: "list" });
  }
  const rows = Object.values(sets);
  const summary = (e: Edition) => ({...restoreCourse(e.summary), contentVersion: e.key});
  return {
    admin,
    catalog: rows.flatMap((e) => (e.live && !e.hidden ? [summary(e.live)] : [])).sort(psychologyOrder),
    ...(admin
      ? {
          version,
          entries: rows.map((e) => ({
            summary: summary((e.draft || e.live)!),
            draft: !!e.draft,
            live: !!e.live && !e.hidden,
          })).sort((a, b) => psychologyOrder(a.summary, b.summary)),
        }
      : {}),
  };
}
