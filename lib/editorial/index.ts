import { loadBaseFiles } from "../serverAssessments";
import { loadYearOneCatalogs, loadMc1Catalogs, readEdition } from "../serverMc1Altfragen";
import { loadEkpAssessment } from "../serverEkpAltfragen";
import { EKP_CATALOGS } from "../ekpAltfragen";
import { mc1Destination } from "../mc1Altfragen";
import { analyzeAssessmentQuality, qualityFlagLabel, type QuestionQualityFlag } from "../questionQuality";
import type { Assessment, AssessmentQuestion } from "../types";
import type { QuestionReport } from "../questionReports";
import { supabaseServerRestRequest } from "../serverAuth";
import { enabled, store, digest, liveKey, version, fixture } from "./storage";
import { aggregate, choices } from "./query";
import { checkSet } from "./validation";
import {
  identity,
  study,
  family,
  effective,
  ruleVersion,
  type Manifest,
  type Row,
  type Stats,
  type SetSummary,
} from "./model";
import legacy from "../../scripts/legacy-question-files.json";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

export type Source = { a: Assessment; file: string; legacy: boolean };
export type Statistic = { id: string; q: string; version: string; stats: Stats };
export async function statistics(
  token: string,
  id?: string,
  q?: string,
  mode = "",
  days = 0,
  attempt = "first",
) {
  return supabaseServerRestRequest<Statistic[]>("rpc/atlas_editorial_stats", token, {
    method: "POST",
    body: JSON.stringify({
      catalog: id || null,
      question: q || null,
      selected_mode: mode,
      days,
      attempt_kind: attempt,
    }),
  });
}
export async function reports(m: Manifest) {
  const storage = store("atlas-question-reports");
  const { blobs } = await storage.list();
  const reports: QuestionReport[] = [];
  for (let i = 0; i < blobs.length; i += 16) {
    const group = await Promise.all(
      blobs.slice(i, i + 16).map(({ key }: { key: string }) => storage.get(key, { type: "json" })),
    );
    for (const r of group)
      if (r)
        reports.push({
          ...r,
          assessmentId: mc1Destination(r.questionId) || r.assessmentId,
          resolved: r.resolved || m.resolved[r.id]?.stamp === r.updatedAt,
        });
  }
  return reports.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export async function sources(refresh = false, scale = 0) {
  const sources: Source[] = [],
    warnings: string[] = [];
  const edition=readEdition();
  const result = await Promise.allSettled([
    loadBaseFiles(refresh),
    loadYearOneCatalogs(edition, true),
    loadMc1Catalogs(edition, true),
    ...EKP_CATALOGS.map((c) => loadEkpAssessment(c.id, true, true)),
  ] as const);
  const [files, ...privateFiles] = result;
  if (files.status === "fulfilled" && files.value.length) {
    const items = await Promise.all(
      files.value.map(async (r) => {
        if (!r.assessment) {
          warnings.push(r.file + " · " + r.errors.join(", "));
          return null;
        }
        if (scale && r.assessment.id.startsWith("test-")) return null;
        const sha = (legacy as Record<string, string>)[r.file];
        return {
          a: r.assessment,
          file: r.file,
          legacy:
            !!sha &&
            createHash("sha256")
              .update(await readFile(path.join(process.cwd(), "public", "assessments", r.file)))
              .digest("hex") === sha,
        };
      }),
    );
    for (const item of items) if (item) sources.push(item);
  } else warnings.push("Übungskatalog nicht geladen");
  if (fixture() && scale === 3) {
    const all = [...sources];
    for (const i of [1, 2])
      for (const s of all) sources.push({ ...s, a: { ...s.a, id: s.a.id + "-copy" + i } });
  }
  privateFiles.forEach((res, i) => {
    if (scale) return;
    const label = ["J1-Altfragen", "J2-MC1", "EKP-Altprüfungen", "EKP-Selbsttest"][i];
    const items = res.status === "fulfilled" && res.value ? ([res.value].flat() as Assessment[]) : [];
    if (!items.length) warnings.push(label + " nicht geladen");
    for (const a of items) sources.push({ a, file: label, legacy: false });
  });
  if (!enabled()) warnings.push("Redaktionsspeicher nicht eingerichtet · Lesezugriff");
  return { sources, warnings };
}
export function signature(q: AssessmentQuestion, flag: string, a: Assessment) {
  const options = q.options.map((o) => [o.id, o.text, o.correct]);
  const basis = flag.includes("explanation")
    ? [q.structuredExplanation, q.explanation]
    : flag === "missing_learning_objective"
      ? q.learningObjectiveId
      : flag === "duplicate_concept"
        ? [
            q.concepts,
            q.questionGoal,
            q.bloomLevel,
            q.stem,
            a.questions
              .filter((v) => v.id !== q.id && v.concepts?.some((t) => q.concepts?.includes(t)))
              .map((v) => [v.id, v.questionGoal, v.bloomLevel, v.stem]),
          ]
        : flag === "missing_block_mapping"
          ? [a.block, a.lectureCode, q.blockId]
          : flag.includes("kprim") ||
              flag.includes("statement") ||
              flag === "weak_distractor" ||
              flag === "length_imbalance"
            ? options
            : [q.stem, options, q.type, q.difficultyLevel, q.bloomLevel];
  return digest([ruleVersion, flag, basis]);
}
const cache = new Map<string, ReturnType<typeof analyse>>();
function analyse(a: Assessment) {
  const quality = analyzeAssessmentQuality(a);
  const check = checkSet(a);
  return { quality, check, digests: a.questions.map((q) => digest(q)), study: study(a) };
}
const essential: QuestionQualityFlag[] = [
  "ambiguous_answer",
  "missing_explanation",
  "unclear_stem",
  "missing_wrong_answer_explanations",
];
export async function buildIndex(m: Manifest, token: string, refresh = false, scale = 0) {
  const now = Date.now(),
    time = new Date(now).toISOString();
  // Identical content hashes can reuse their analysis on a fresh read. Sources and measurements are always reloaded.
  let reportsAvailable = true,
    statsAvailable = true;
  const [{ sources: raw, warnings }, notes, stats] = await Promise.all([
    sources(refresh, scale),
    reports(m).catch(() => {
      reportsAvailable = false;
      return [];
    }),
    statistics(token).catch(() => {
      statsAvailable = false;
      return [];
    }),
  ]);
  if (!reportsAvailable) warnings.push("Fragenmeldungen nicht geladen");
  if (!statsAvailable) warnings.push("Antwortstatistik nicht verfügbar");
  // Read each immutable version once per index, with bounded concurrency.
  // Neither role checks nor the current publication state are reused.
  const versions = new Map<string, Assessment>();
  async function readVersions(keys:[string,string][]) {
    const unique = [...new Map(keys.map(([id,key])=>[id+":"+key,[id,key] as const])).values()];
    for (let i=0;i<unique.length;i+=8) {
      await Promise.all(unique.slice(i,i+8).map(async ([id,key])=>{
        const name=id+":"+key;
        if (!versions.has(name)) versions.set(name,await version(key,id));
      }));
    }
  }
  const created = scale ? [] : Object.entries(m.sets).flatMap(([id,s])=>s.created ? [[id,s.created] as [string,string]] : []);
  await readVersions(created);
  for (const [id,key] of created)
    raw.push({a:versions.get(id+":"+key)!,file:"Redaktionsspeicher",legacy:false});
  const revisions=new Map<string,{key?:string;hash:string;previousKey?:string}>();
  const reads:[string,string][]=[];
  for (const {a} of raw) {
    if (revisions.has(a.id)) continue;
    const state=m.sets[a.id], key=liveKey(state,now), hash=key || digest(a);
    const previousKey=state?.history.find(h=>h.version && h.version!==hash &&
      ["publish","restore","schedule"].includes(h.action) && (!h.start || Date.parse(h.start)<=now))?.version || state?.original;
    if (key) reads.push([a.id,key]);
    if (previousKey && previousKey!==hash) reads.push([a.id,previousKey]);
    revisions.set(a.id,{key,hash,previousKey});
  }
  await readVersions(reads);
  const byKey = new Map<string, QuestionReport[]>();
  for (const r of notes) {
    const k = identity(r.assessmentId, r.questionId);
    const v = byKey.get(k) || [];
    v.push(r);
    byKey.set(k, v);
  }
  const measured = new Map(stats.map((s) => [JSON.stringify([s.id, s.q, s.version]), s.stats]));
  const sets: SetSummary[] = [],
    rows: Row[] = [],
    items = new Map<string, Source>(),
    base = new Map<string, Assessment>();
  const seen = new Set<string>();
  for (const s of raw) {
    const id = s.a.id,
      state = m.sets[id],
      {key,hash,previousKey} = revisions.get(id)!;
    if (base.has(id)) {
      warnings.push("Doppelte Set-ID · " + id);
      continue;
    }
    base.set(id, s.a);
    const a = key ? versions.get(id+":"+key)! : s.a;
    const heritage = s.legacy && !key;
    const on = !state?.hidden && a.active !== false && (!state?.created || !!key);
    items.set(id, { a, file: s.file, legacy: heritage });
    const info = cache.get(hash) || analyse(a);
    if (cache.size > 1000) cache.clear();
    cache.set(hash, info);
    const { quality, check, digests } = info;
    const kind = family(id);
    const defaults = effective(m.rules, a).values;
    const previous = previousKey && previousKey !== hash ? versions.get(id+":"+previousKey) : null;
    const before = new Map((previous?.questions || []).map((q) => [q.id, digest(q)]));
    const blocked = state?.draft ? (state.draftErrors ?? 0) : check.errors.length;
    sets.push({
      ...info.study,
      id,
      title: a.title,
      code: a.lectureCode,
      version: hash,
      kind,
      legacy: heritage,
      size: a.questions.length,
      active: on,
      blocked,
      pending: !!state?.draft,
      template: defaults.template,
      goals: a.learningObjectives,
    });
    for (const analysis of quality.questions) {
      const i = analysis.questionIndex,
        q = a.questions[i],
        key = identity(id, q.id);
      if (seen.has(key)) {
        warnings.push("Doppelte Frage in " + a.lectureCode);
        continue;
      }
      seen.add(key);
      const review = m.reviews[key],
        linked = (byKey.get(key) || []).filter((r) => !r.resolved);
      const settings = m.rules["question/" + key] ? effective(m.rules, a, q.id).values : defaults;
      const status = review?.status || analysis.reviewStatus;
      const stale = review && review.version !== digests[i];
      const flags = analysis.activeFlags.filter((flag) => {
        if (review?.accepted[flag] === signature(q, flag, a)) return false;
        if (flag === "missing_block_mapping" && (kind !== "Übung" || info.study.block)) return false;
        return settings.profile !== "Originaltreue" || essential.includes(flag);
      });
      const stat = measured.get(JSON.stringify([id, q.id, digests[i]]));
      const signal =
        !!stat &&
        stat.n >= settings.minCases &&
        stat.rate < settings.threshold &&
        ["easy", "medium"].includes(analysis.difficulty);
      const oldHash = before.get(q.id);
      const prior =
        oldHash && oldHash !== digests[i] ? measured.get(JSON.stringify([id, q.id, oldHash])) : undefined;
      const changedSignal =
        !!stat &&
        !!prior &&
        stat.n >= settings.minCases &&
        prior.n >= settings.minCases &&
        prior.rate - stat.rate >= 10;
      const pending = !!state?.draft && !!state.changed?.includes(q.id);
      const serious = linked.find((r) => /Lösung|vertretbar|Wissensstand|Erklärung/.test(r.reason));
      const critical = flags.includes("ambiguous_answer");
      const priority =
        serious || critical
          ? 1
          : linked.length > 1 ||
              linked.some((r) => /Abbildung|Unklare/.test(r.reason)) ||
              signal ||
              changedSignal ||
              flags.includes("unclear_stem")
            ? 2
            : linked.length ||
                flags.length ||
                pending ||
                review ||
                status === "needs_review" ||
                status === "draft"
              ? 3
              : 4;
      const due = review?.due || "";
      const paused = !!state?.paused?.includes(q.id);
      const deferred = due && Date.parse(due) > now && !stale;
      const open = !!(
        pending ||
        linked.length ||
        (!deferred &&
          (flags.length ||
            signal ||
            changedSignal ||
            status === "needs_review" ||
            status === "draft" ||
            due ||
            paused ||
            ["mark", "refer", "correct", "reopen"].includes(review?.action || "")))
      );
      const reason =
        serious?.reason ||
        linked[0]?.reason ||
        (critical
          ? "Lösung nicht eindeutig"
          : pending
            ? "Freigabe ausstehend"
            : paused
              ? "Frage pausiert"
              : due && !deferred
                ? "Wiedervorlage"
                : changedSignal
                  ? "Erstlösungsquote seit Änderung um mindestens 10 Prozentpunkte gesunken"
                  : signal
                    ? "Auffällige Erstversuche"
                    : flags.length
                      ? qualityFlagLabel(flags[0])
                      : review?.action === "refer"
                        ? "Fachprüfung"
                        : open
                          ? "Redaktionelle Prüfung"
                          : check.issues[q.id]?.[0] || "Keine offenen Aufgaben");
      const ids = q.learningObjectiveIds?.length ? q.learningObjectiveIds : [q.learningObjectiveId];
      rows.push({
        ...info.study,
        key,
        id,
        q: q.id,
        version: hash,
        title: a.title,
        code: a.lectureCode,
        kind,
        subject: a.subject || "Unbekannt",
        stem: q.stem,
        type: q.type,
        index: i,
        priority,
        reason,
        flags,
        allFlags: analysis.flags,
        status,
        count: linked.length,
        reasons: linked.map((r) => r.reason),
        first: linked.at(-1)?.updatedAt || review?.when || state?.history.at(-1)?.at || "",
        modified: review?.when || state?.history[0]?.at || "",
        owner: review?.owner || review?.actor || "",
        due,
        open,
        ready: pending && !blocked,
        pending,
        backlog: !!check.issues[q.id],
        legacy: heritage,
        hidden: !on,
        paused,
        difficulty: analysis.difficulty,
        bloom: analysis.bloomLevel,
        objectives: ids.map((k) => a.learningObjectives.find((o) => o.id === k)?.text || "Unbekannt"),
        concepts: analysis.concepts,
        source: s.file,
        stats: stat ? { n: stat.n, rate: stat.rate } : undefined,
        signal,
        changedSignal,
        weight: flags.length * settings.weight,
      });
    }
  }
  const orphan = notes.filter((r) => !r.resolved && !seen.has(identity(r.assessmentId, r.questionId))).length;
  if (orphan) warnings.push(orphan + " Meldungen ohne eindeutige Originalfrage");
  const data = aggregate(rows, sets, m, time, warnings, reportsAvailable, statsAvailable, orphan);
  return { items, base, rows, notes, stats, data, facets: choices(rows), time, now };
}
export type Index = Awaited<ReturnType<typeof buildIndex>>;
let recent: { tag: string; at: number; pending: ReturnType<typeof buildIndex> } | undefined;
export async function getIndex(m: Manifest, etag: string, token: string, refresh = false, scale = 0) {
  const tag = etag + "-" + scale;
  const due = Object.values(m.reviews).some(
    (r) => r.due && Date.parse(r.due) > (recent?.at || 0) && Date.parse(r.due) <= Date.now(),
  );
  const planChange =
    due ||
    Object.values(m.sets).some(
      (s) =>
        s.pending &&
        [s.pending.start, s.pending.end].some(
          (t) => Date.parse(t) > (recent?.at || 0) && Date.parse(t) <= Date.now(),
        ),
    );
  if (!refresh && recent && recent.tag === tag && !planChange && Date.now() - recent.at < 30000)
    return recent.pending;
  const pending = buildIndex(m, token, refresh, scale);
  recent = { tag, at: Date.now(), pending };
  try {
    return await pending;
  } catch (e) {
    if (recent?.pending === pending) recent = undefined;
    throw e;
  }
}
