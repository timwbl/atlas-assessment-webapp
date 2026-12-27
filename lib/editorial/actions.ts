import type { Assessment } from "../types";
import { managedCatalog } from "../managedAltfragen";
import { isAltfragenBlock } from "../altfragenBlock";
import { validateAssessment } from "../assessmentValidator";
import { validateEkpCatalog } from "../serverEkpAltfragen";
import { ekpCatalog, isEkpSelfTest, isEkpPractice } from "../ekpAltfragen";
import { checkSet } from "./validation";
import {
  family,
  study,
  lockedSettings,
  defaults,
  effective,
  scopes,
  validSetting,
  changedFields,
  identity,
  type Detail,
  type Manifest,
  type SetState,
  type Entry,
  type Settings,
  type Evidence,
  type Row,
} from "./model";
import {
  commit,
  conflict,
  digest,
  fixture,
  enabled,
  Failure,
  liveKey,
  putVersion,
  readManifest,
  version,
  store,
} from "./storage";
import { getIndex, signature, statistics, type Index } from "./index";
import { select, paginate, exportRows } from "./query";

type Command = {
  op: string;
  knownTime?: string;
  key: string;
  filters: Record<string, string>;
  page: number;
  target: string;
  all?: boolean;
  keys?: string[];
  refresh?: boolean;
  revision: number;
  version: string;
  reason: string;
  action: string;
  flags?: string[];
  due?: string;
  owner?: string;
  stamp?: string;
  status?: "reviewed" | "verified" | "needs_review" | "draft";
  draft: Assessment;
  evidence: Record<string, Evidence>;
  reports?: string[];
  from: string;
  start: string;
  end: string;
  scope: string;
  field: keyof Settings;
  value: unknown;
  mode: string;
  days: number;
  attempt: string;
  legacy?: string;
  states?: Record<string, number>;
};
const initial = (): SetState => ({ revision: 0, history: [] });
const requireReason = (s: string) => {
  if (typeof s !== "string" || !s.trim() || s.length > 1200)
    throw new Failure("Bitte einen Grund mit höchstens 1’200 Zeichen angeben.");
  return s.trim();
};
function rulePreview(c: Command, m: Manifest, index: Index) {
  if (!c.scope || !Object.hasOwn(defaults, c.field)) throw new Failure("Geltungsbereich fehlt.");
  if (!validSetting(c.field, c.value)) throw new Failure("Ungültiger Wert.");
  if (
    c.scope.startsWith("question/") &&
    !["shuffle", "weight", "minCases", "threshold", "profile"].includes(c.field)
  )
    throw new Failure("Nur für ganze Serien einstellbar.");
  const next = { ...m.rules, [c.scope]: { ...m.rules[c.scope], [c.field]: c.value } } as Manifest["rules"];
  if (c.value === null) delete next[c.scope][c.field];
  const changed: { key: string; title: string; before: unknown; after: unknown }[] = [],
    skipped: string[] = [],
    affected = new Set<string>();
  let applicable = false;
  for (const { a } of index.items.values()) {
    if (!c.scope.startsWith("question/") && !scopes(a).some(([s]) => s === c.scope)) continue;
    const before = effective(m.rules, a),
      after = effective(next, a);
    for (const [i, q] of a.questions.entries()) {
      const key = identity(a.id, q.id),
        personal = "question/" + key;
      if (c.scope.startsWith("question/") && c.scope !== personal) continue;
      if (c.value !== null && lockedSettings(a).includes(c.field)) {
        skipped.push(a.lectureCode + " · " + a.title + " · Nr. " + (i + 1));
        continue;
      }
      applicable = true;
      const from = m.rules[personal] ? effective(m.rules, a, q.id) : before;
      const to = next[personal] ? effective(next, a, q.id) : after;
      const label = a.lectureCode + " · " + a.title + " · Nr. " + (i + 1);
      if (to.values.limit > a.questions.length && c.field === "limit")
        throw new Failure(
          "Die Rundengrösse übersteigt " + a.lectureCode + " mit " + a.questions.length + " Fragen.",
        );
      if (from.values[c.field] !== to.values[c.field]) {
        changed.push({ key, title: label, before: from.values[c.field], after: to.values[c.field] });
        affected.add(a.id);
      } else if (to.origins[c.field] !== scopes(a, q.id).find(([s]) => s === c.scope)?.[1] && c.value !== null)
        skipped.push(label);
    }
  }
  if (!applicable)
    throw new Failure(
      skipped.length ? "Die Serienvorgabe ist für diesen Katalog festgelegt." : "Unbekannter Geltungsbereich.",
    );
  return {
    next,
    info: {
      count: changed.length,
      sets: affected.size,
      examples: changed.slice(0, 6),
      exceptions: skipped.length,
      skipped: skipped.slice(0, 4),
      token: digest([m.ruleRevision, next, changed, skipped.length]),
    },
  };
}
function review(c: Command, m: Manifest, r: Row, a: Assessment, actor: string, at: string) {
  const action = c.action,
    previous = m.reviews[r.key],
    q = a.questions[r.index];
  if (!["accept", "refer", "defer", "reopen", "correct", "mark", "note", "import"].includes(action))
    throw new Failure("Unbekannte Entscheidung.");
  if (action === "import" && previous)
    throw new Failure("Bereits auf dem Server vorhanden. Manuell vergleichen.", 409);
  if (action === "defer" && (!c.due || !(Date.parse(c.due) > Date.now())))
    throw new Failure("Künftigen Termin für die Wiedervorlage wählen.");
  const accepted = action === "reopen" ? {} : { ...previous?.accepted };
  if (action === "accept" || action === "import")
    for (const flag of r.allFlags) {
      if (!c.flags || c.flags.includes(flag)) accepted[flag] = signature(q, flag, a);
    }
  const status =
    action === "accept"
      ? "reviewed"
      : action === "note"
        ? previous?.status || (r.status as "reviewed")
        : action === "import" && ["reviewed", "verified", "needs_review", "draft"].includes(c.status || "")
          ? c.status!
          : "needs_review";
  m.reviews[r.key] = {
    ...previous,
    accepted,
    status,
    reason: c.reason,
    actor,
    when: at,
    version: digest(q),
    action: action === "note" ? previous?.action || "note" : action,
    due: action === "note" ? previous?.due : action === "defer" ? c.due : undefined,
    owner: c.owner || previous?.owner,
    legacy: c.legacy || previous?.legacy,
  };
}
export async function handle(c: Command, actor: string, token: string, scale = 0) {
  const { data: m, etag } = await readManifest();
  if (
    !enabled() &&
    ![
      "list",
      "facets",
      "overview",
      "detail",
      "stats",
      "history",
      "legacy",
      "export",
      "coverage",
      "rules",
      "rulePreview",
    ].includes(c.op)
  )
    throw new Failure("Nur Lesezugriff. Der Redaktionsspeicher fehlt.", 503);
  const fresh = c.refresh || ["publish", "restore", "schedule", "resolve", "ruleSave"].includes(c.op);
  const index = await getIndex(m, etag, token, !!fresh, scale);
  const { data: full, rows, items, notes, base, time, now } = index;
  const data =
    c.op === "coverage"
      ? full
      : {
          ...full,
          sets: full.sets.map(({ id, title, code, kind, size, year, active }) => ({
            id,
            title,
            code,
            kind,
            size,
            year,
            active,
          })),
        };
  const f = c.filters || {};
  const at = new Date().toISOString();
  if (c.op === "facets") return { time, facets: index.facets };
  if (c.op === "overview") {
    const tasks = select(rows, { ...f, view: "open" }, now).slice(0, 6);
    const scope = rows.filter((r) => !f.year || r.year === f.year);
    const counts = (view: string) => select(scope, { view }, now);
    return {
      data,
      fixture: fixture(),
      tasks,
      checked: counts("checked").length,
      backlog: counts("backlog").length,
      urgent: counts("urgent").length,
      reports: counts("reports").reduce((n, r) => n + r.count, 0),
      reported: counts("reports").length,
      pending: counts("pending").length,
    };
  }
  if (c.op === "list" || c.op === "export" || c.op === "coverage") {
    const matches = select(rows, f, now);
    if (c.op === "export") {
      if (c.stamp && c.stamp !== digest(matches.map((v) => [v.key, v.version, v.status, v.flags, v.count])))
        conflict();
      return { csv: exportRows(matches), total: matches.length };
    }
    if (c.op === "coverage") {
      const totals = new Map<
        string,
        {
          id: string;
          number: number;
          open: number;
          counts: Record<string, number>;
          goals: Record<string, string[]>;
        }
      >();
      for (const row of matches) {
        const v = totals.get(row.id) || {
          id: row.id,
          number: 0,
          open: 0,
          counts: Object.create(null) as Record<string, number>,
          goals: Object.create(null) as Record<string, string[]>,
        };
        v.number++;
        if (row.open) v.open++;
        for (const name of [row.type, row.bloom, row.difficulty]) v.counts[name] = (v.counts[name] || 0) + 1;
        for (const goal of row.objectives) (v.goals[goal] ??= []).push(row.bloom);
        totals.set(row.id, v);
      }
      return { data, totals: [...totals.values()] };
    }
    const page = paginate(matches, c.page, c.target);
    const partial = !fresh && c.knownTime === time;
    return {
      data: partial ? undefined : data,
      ...page,
      facets: partial
        ? undefined
        : Object.fromEntries(["year", "scope", "exam", "kind"].map((k) => [k, index.facets[k]])),
      matched: c.all ? matches.map((r) => r.key) : [],
      selection: digest(matches.map((v) => [v.key, v.version, v.status, v.flags, v.count])),
    };
  }
  if (c.op === "legacy")
    return (c.keys || []).map((key) => {
      const found = rows.filter((r) => r.id + ":" + r.q === key);
      const r = found.length === 1 ? found[0] : undefined;
      return {
        key,
        row: r,
        review: r ? m.reviews[r.key] : undefined,
        revision: r ? m.sets[r.id]?.revision || 0 : 0,
      };
    });
  if (c.op === "rules") {
    const locked: Record<string, (keyof Settings)[]> = {},
      options = new Map<string, string>(),
      values: Record<string, ReturnType<typeof effective>> = {};
    for (const { a } of items.values()) {
      const own: Manifest["rules"] = {};
      for (const [scope, label] of scopes(a)) {
        if (m.rules[scope]) own[scope] = m.rules[scope];
        if (options.has(scope)) continue;
        options.set(scope, label);
        if (scope.startsWith("set/")) {
          values[scope] = effective(own, a);
          locked[scope] = lockedSettings(a);
        } else {
          const origins: Record<string, string> = {},
            resolved = { ...defaults };
          for (const k of Object.keys(own))
            for (const f of Object.keys(own[k])) origins[f] = options.get(k) || k;
          values[scope] = { values: Object.assign(resolved, ...Object.values(own)), origins };
        }
      }
    }
    return {
      rules: m.rules,
      ruleRevision: m.ruleRevision,
      log: m.ruleLog,
      values,
      locked,
      options: [...options],
      enabled: enabled(),
    };
  }
  if (c.op === "rulePreview" || c.op === "ruleSave") {
    const { info, next } = rulePreview(c, m, index);
    if (c.op === "rulePreview") return info;
    if (info.token !== c.stamp || m.ruleRevision !== c.revision) conflict();
    m.ruleRevision++;
    m.rules = next;
    m.ruleLog.unshift({
      actor,
      at,
      reason: requireReason(c.reason),
      q: c.scope,
      action: c.field,
      changes: [String(c.value ?? "Geerbt"), String(info.count)],
    });
    await commit(m, etag);
    return info;
  }
  if (c.op === "batch") {
    requireReason(c.reason);
    const set = new Set(c.keys || []);
    const list = rows.filter((r) => set.has(r.key));
    if (!list.length || list.length !== set.size) throw new Failure("Auswahl ungültig.");
    if (!["mark", "defer", "refer", "reopen"].includes(c.action))
      throw new Failure("Für Stapeländerungen unzulässig.");
    const stamp = digest([
      c.action,
      c.due,
      c.reason,
      list.map((r) => [r.key, r.version, m.sets[r.id]?.revision]),
    ]);
    if (!c.stamp)
      return {
        stamp,
        changes: list.map((r) => ({
          key: r.key,
          code: r.code,
          index: r.index,
          before: r.status,
          after: c.action,
        })),
      };
    if (c.stamp !== stamp) conflict();
    const touched = new Set<string>();
    for (const r of list) {
      review(c, m, r, items.get(r.id)!.a, actor, at);
      const state = (m.sets[r.id] ??= initial());
      state.history.unshift({
        actor,
        at,
        reason: c.reason,
        action: c.action,
        q: r.q,
        changes: [r.status, c.action],
      });
      touched.add(r.id);
    }
    for (const id of touched) m.sets[id].revision++;
    await commit(m, etag);
    return { saved: list.map((r) => r.key) };
  }
  if (c.op === "create") {
    const validated = validateAssessment(c.draft);
    if (!validated.ok) throw new Failure(validated.errors.slice(0, 6).join(" · "), 422);
    const a = validated.value,
      id = a.id;
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{2,160}$/.test(id) || id in m.sets || items.has(id))
      throw new Failure("Ungültige oder bereits belegte Set-ID.", 409);
    const slot = managedCatalog(id);
    if (slot) {
      if (a.block !== slot.catalogBlock || a.questions.some(q => q.blockId && q.blockId !== slot.blockId))
        throw new Failure("Der Altfragenkatalog gehört zu " + slot.catalogBlock + ".");
    } else if (
      family(id) !== "Übung" ||
      isAltfragenBlock(a.block) ||
      /^(altfragen|practice|exam|daily|ekp|mixed|pool|review|simulation)[-_]/i.test(id) ||
      (isEkpPractice(id) ? a.block !== "EKP" || a.lectureCode !== "EKP" : !study(a).block || a.block === "EKP")
    ) {
      throw new Failure("Nur reguläre Übungen mit eindeutiger Studienzuordnung können angelegt werden.");
    }
    if (a.questions.some(q => q.sourceAssessmentId || q.sourceQuestionId))
      throw new Failure("Mischrunden können nicht als Originalkatalog importiert werden.");
    if (a.questions.some((q) => q.id in Object.prototype || q.options.some((o) => o.id in Object.prototype)))
      throw new Failure("Reservierte Kennung im Import.");
    a.active = true;
    delete a.quiz;
    delete a.contentVersion;
    // Imported evidence belongs only to the private draft and its release log.
    // Reject malformed imports before persisting a version.
    const evidence: Record<string, Evidence> = Object.create(null);
    if (c.evidence !== undefined) {
      if (!c.evidence || typeof c.evidence !== "object" || Array.isArray(c.evidence))
        throw new Failure("Ungültiges Format der internen Nachweise.", 422);
      const ids = new Set(a.questions.map(q => q.id));
      for (const [qid, provided] of Object.entries(c.evidence)) {
        const entry = slot && provided && typeof provided === "object"
          ? { ...provided, anki: provided.anki ?? "", comparison: provided.comparison ?? "" }
          : provided;
        if (!ids.has(qid) || !entry || typeof entry !== "object" ||
          ![entry.source, entry.anki, entry.comparison, entry.date].every(s => typeof s === "string") ||
          (entry.options !== undefined && (!entry.options || typeof entry.options !== "object" ||
            Array.isArray(entry.options) || !Object.values(entry.options).every(s => typeof s === "string"))))
          throw new Failure("Ungültiger Nachweis für " + qid, 422);
        evidence[qid] = { source: entry.source, anki: entry.anki, comparison: entry.comparison,
          date: entry.date, ...(entry.options ? { options: entry.options } : {}) };
      }
    }
    const check = checkSet(a, a, evidence, true, true);
    const original = await putVersion(a);
    m.sets[id] = {
      created: original,
      ...(Object.keys(evidence).length ? { evidence } : {}),
      revision: 1,
      draft: original,
      draftErrors: check.errors.length,
      changed: a.questions.map((o) => o.id),
      history: [
        {
          at,
          actor,
          q: a.questions[0].id,
          action: "create",
          reason: requireReason(c.reason),
          changes: ["Neues Set"],
          version: original,
        },
      ],
    };
    await commit(m, etag);
    return { id, key: identity(id, a.questions[0].id) };
  }
  const r = rows.find((r) => r.key === c.key);
  if (!r) throw new Failure("Originalfrage nicht gefunden. Auswahl bitte überprüfen.", 404);
  const id = r.id,
    a = items.get(id)!.a,
    q = a.questions[r.index],
    state = m.sets[id] || initial(),
    linked = notes.filter((x) => x.assessmentId === id && x.questionId === r.q);
  const first = (!!state.created || !a.active) && !state.published;
  const draft = state.draft ? await version(state.draft, id) : undefined;
  if (c.op === "detail") {
    const check = checkSet(draft || a, a, state.evidence, !!draft, first);
    const stats = index.stats.filter((s) => s.id === id && s.q === r.q);
    const detail: Detail = {
      row: r,
      assessment: a,
      draft,
      state,
      review: m.reviews[r.key],
      reports: linked,
      reportStamp: digest(linked.map((r) => [r.id, r.updatedAt])),
      rules: m.rules,
      ruleRevision: m.ruleRevision,
      ...check,
      stats: stats.find((s) => s.version === digest(q))?.stats,
      time,
      signatures: Object.fromEntries(r.allFlags.map((flag) => [flag, signature(q, flag, a)])),
    };
    return detail;
  }
  if (c.op === "stats") {
    const all = await statistics(token, id, r.q, c.mode, c.days, c.attempt);
    const old =
      state.history.find(
        (h) =>
          h.version &&
          h.version !== r.version &&
          ["publish", "restore", "schedule"].includes(h.action) &&
          (!h.start || Date.parse(h.start) <= Date.now()),
      )?.version || state.original;
    const before = old ? (await version(old, id)).questions.find((o) => o.id === r.q) : null;
    return {
      current: all.find((s) => s.version === digest(q))?.stats,
      previous:
        before && digest(before) !== digest(q)
          ? all.find((s) => s.version === digest(before))?.stats
          : undefined,
      unversioned: all.find((s) => s.version === "unknown")?.stats.n,
    };
  }
  if (c.op === "proof") {
    if (!c.from || !state.history.some((h) => h.proof === c.from))
      throw new Failure("Nachweis nicht vorhanden.", 404);
    const saved = await store().get("proof/" + c.from, { type: "json" });
    if (!saved || digest(saved) !== c.from) throw new Failure("Nachweis nicht verfügbar.", 503);
    return saved;
  }
  if (c.op === "history") {
    if (!c.from || !(state.original === c.from || state.history.some((h) => h.version === c.from)))
      throw new Failure("Version nicht vorhanden.", 404);
    return version(c.from, id);
  }
  if (!enabled()) throw new Failure("Geschützter Speicher fehlt.", 503);
  if (c.revision !== state.revision || r.version !== c.version) conflict();
  const reason = requireReason(c.reason);
  const event: Entry = {
    actor,
    at,
    reason,
    q: r.q,
    action: c.op,
    changes: [],
    reports: linked.filter((x) => !x.resolved).map((x) => x.id),
  };
  const original = base.get(id)!;
  if (c.op === "review") {
    review(c, m, r, a, actor, at);
    event.action = c.action;
    event.changes = c.flags || [];
  } else if (c.op === "save") {
    const next = c.draft;
    if (
      !next ||
      !Array.isArray(next.questions) ||
      !Array.isArray(next.learningObjectives) ||
      next.questions.some(
        (v) =>
          !v ||
          !Array.isArray(v.options) ||
          !Array.isArray(v.tags) ||
          typeof v.id !== "string" ||
          v.options.some((o) => !o || typeof o.id !== "string"),
      )
    )
      throw new Failure("Entwurf unvollständig. Fragen, Optionen und IDs prüfen.", 422);
    if (
      next.id !== id ||
      next.active !== a.active ||
      next.questions.length < a.questions.length ||
      next.questions.length > Math.max(1000, a.questions.length)
    )
      throw new Failure("Set oder Frageanzahl ungültig.");
    const old = new Map(a.questions.map((x) => [x.id, x]));
    if (a.questions.some((x) => !next.questions.some((v) => v.id === x.id)))
      throw new Failure("Bestehende IDs dürfen nicht entfallen.");
    const changed = next.questions.filter(
      (v, i) => changedFields(old.get(v.id), v).length || v.id !== a.questions[i]?.id,
    );
    const fields = Object.keys(a).filter(
      (k) =>
        k !== "questions" &&
        JSON.stringify(a[k as keyof Assessment]) !== JSON.stringify(next[k as keyof Assessment]),
    );
    state.changed = first
      ? next.questions.map((v) => v.id)
      : Array.from(new Set([r.q, ...changed.map((v) => v.id)]));
    state.evidence = c.evidence || {};
    const check = checkSet(next, a, state.evidence, true, first);
    state.draftErrors = check.errors.length;
    event.changes = [
      ...fields,
      ...changed.flatMap((v) => changedFields(old.get(v.id), v).map((k) => v.id + " · " + k)),
    ];
    event.version = state.draft = await putVersion(next);
  } else if (c.op === "discard") {
    if (first) throw new Failure("Das neue Set hat noch keine veröffentlichte Fassung.");
    delete state.evidence;
    delete state.draft;
    delete state.changed;
    delete state.draftErrors;
  } else if (c.op === "cancel") {
    if (state.pending) {
      const scheduled = state.history.find((e) => e.action === "schedule" && e.start === state.pending?.start);
      if (scheduled) {
        if (Date.parse(state.pending.start) > Date.now()) scheduled.action = "cancelled";
        else scheduled.until = at;
      }
    }
    delete state.pending;
  } else if (c.op === "publish" || c.op === "restore" || c.op === "schedule") {
    if (state.pending && Date.parse(state.pending.end) > Date.now())
      throw new Failure("Zuerst die geplante Veröffentlichung aufheben.");
    const restore = c.op === "restore";
    if (
      restore &&
      (!c.from ||
        !(
          state.original === c.from ||
          state.history.some(
            (h) =>
              h.version === c.from &&
              ["publish", "schedule", "restore"].includes(h.action) &&
              (!h.start || Date.parse(h.start) <= Date.now()),
          )
        ))
    )
      throw new Failure("Fassung nicht freigegeben.");
    const next = restore ? await version(c.from, id) : draft;
    if (!next || (!next.active && (!ekpCatalog(id) || restore)))
      throw new Failure("Kein aktiver, gespeicherter Entwurf.");
    if (!restore && !first && digest(next) === digest(a))
      throw new Failure("Keine inhaltliche Änderung. Eine Notiz genügt.", 422);
    if (!restore)
      event.reports = linked
        .filter(
          (x) =>
            !x.resolved &&
            changedFields(
              q,
              next.questions.find((o) => o.id === q.id),
            ).some((k) => !["reviewStatus", "qualityFlags", "reviewedQualityFlags"].includes(k)),
        )
        .map((x) => x.id);
    const check = checkSet(next, a, state.evidence, !restore, first);
    if (!restore && check.errors.length) throw new Failure(check.errors.slice(0, 4).join(" / "), 422);
    const valid = validateAssessment(next);
    if (!valid.ok) throw new Failure(valid.errors.slice(0, 4).join(" / "), 422);
    if (ekpCatalog(id)) {
      const ekp = validateEkpCatalog({ ...next, active: true });
      if (isEkpSelfTest(id)) ekp.block = "EKP";
      valid.value = ekp;
    }
    if (!state.created && original.active) state.original ??= await putVersion(original);
    const sanitized = valid.value;
    delete sanitized.quiz;
    delete sanitized.contentVersion;
    for (const item of sanitized.questions) {
      delete item.shuffleOptions;
      delete item.sourceVersion;
      delete item.contentVersion;
    }
    event.version = await putVersion(restore ? next : sanitized);
    event.changes = next.questions.flatMap((v) =>
      changedFields(
        a.questions.find((o) => o.id === v.id),
        v,
      ).map((k) => v.id + " · " + k),
    );
    if (c.op === "schedule") {
      if (!(Date.parse(c.start) > Date.now() && Date.parse(c.end) > Date.parse(c.start)))
        throw new Failure("Zeitfenster ungültig.");
      state.pending = {
        version: event.version,
        start: new Date(c.start).toISOString(),
        end: new Date(c.end).toISOString(),
      };
      event.until = state.pending.end;
      event.start = state.pending.start;
    } else {
      state.published = event.version;
      delete state.pending;
    }
    if (!restore) {
      if (state.evidence && Object.keys(state.evidence).length) {
        const proof = { id, version: event.version, evidence: state.evidence };
        event.proof = digest(proof);
        await store().setJSON("proof/" + event.proof, proof, { onlyIfNew: true });
      }
      if (c.op === "publish") {
        for (const v of sanitized.questions) {
          const k = identity(id, v.id),
            prior = m.reviews[k];
          if (
            !prior ||
            prior.version === digest(v) ||
            !["correct", "refer", "mark", "defer", "reopen"].includes(prior.action)
          )
            continue;
          m.reviews[k] = {
            ...prior,
            version: digest(v),
            action: "publish",
            when: at,
            due: undefined,
            actor,
            reason,
            status: v.reviewStatus || "reviewed",
          };
        }
      }
      delete state.evidence;
      delete state.draft;
      delete state.changed;
      delete state.draftErrors;
    }
  } else if (c.op === "resolve") {
    if (!["fixed", "separate"].includes(c.action)) throw new Failure("Entscheidungsart fehlt.");
    if (
      !c.reports?.length ||
      !c.reports.every((k) =>
        linked.some(
          (x) => x.id === k && !x.resolved && c.stamp === digest(linked.map((r) => [r.id, r.updatedAt])),
        ),
      )
    )
      conflict();
    if (
      c.action === "fixed" &&
      (state.hidden ||
        state.paused?.includes(r.q) ||
        !liveKey(state) ||
        !c.reports.every((k) =>
          state.history.some(
            (e) =>
              e.version === liveKey(state) &&
              e.action === "publish" &&
              e.reports?.includes(k) &&
              e.at >= linked.find((x) => x.id === k)!.updatedAt,
          ),
        ))
    )
      throw new Failure("Eine passende Veröffentlichung fehlt.");
    event.reports = c.reports;
    for (const k of c.reports)
      m.resolved[k] = { stamp: linked.find((x) => x.id === k)!.updatedAt, at, reason, actor };
  } else if (["pause", "resume"].includes(c.op)) {
    const paused = new Set(state.paused);
    if (c.op === "pause" && !state.original && !state.created) state.original = await putVersion(original);
    if (c.op === "pause") paused.add(r.q);
    else paused.delete(r.q);
    if (paused.size >= a.questions.length) throw new Failure("Für die letzte Frage das Set archivieren.");
    state.paused = [...paused];
  } else if (["archive", "activate"].includes(c.op)) {
    if (!a.active || first) throw new Failure("Keine aktive Veröffentlichung.");
    state.hidden = c.op === "archive";
  } else throw new Failure("Unbekannter Vorgang.");
  state.history.unshift(event);
  state.revision++;
  m.sets[id] = state;
  await commit(m, etag);
  return { revision: state.revision, version: liveKey(state) || digest(original), changed: state.changed };
}
