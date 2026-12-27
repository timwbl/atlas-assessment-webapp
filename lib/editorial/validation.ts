import { explanationErrors, validateAssessment } from "../assessmentValidator";
import { family, changedFields, type Evidence } from "./model";
import type { Assessment, AssessmentQuestion } from "../types";
import { ekpCatalog, isEkpPractice } from "../ekpAltfragen";
import { managedCatalog } from "../managedAltfragen";
import { isAltfragenBlock } from "../altfragenBlock";

export function checkSet(
  a: Assessment,
  base: Assessment = a,
  evidence: Record<string, Evidence> = {},
  release = false,
  first = false,
) {
  const errors: string[] = [],
    issues: Record<string, string[]> = Object.create(null);
  const add = (q: string, msg: string) => {
    (issues[q] ??= []).push(msg);
    errors.push(q + " · " + msg);
  };
  const validation = validateAssessment(a);
  if (!validation.ok)
    for (const message of validation.errors) {
      const i = message.match(/^questions\[(\d+)\]/)?.[1];
      if (i !== undefined && a.questions[Number(i)]) add(a.questions[Number(i)].id, message);
      else errors.push(message);
    }
  const kind = family(base.id),
    ekp = ekpCatalog(base.id),
    slot = managedCatalog(base.id);
  if (
    a.id !== base.id ||
    isAltfragenBlock(a.block) !== isAltfragenBlock(base.block) ||
    a.active !== base.active ||
    (kind !== "Übung" && a.block !== base.block)
  )
    errors.push("Zugriffsgruppe, Aktivierung und Katalogkennung sind geschützt.");
  if (ekp && (a.title !== base.title || a.lectureCode !== base.lectureCode))
    errors.push("Titel und Kennung des EKP-Katalogs sind festgelegt.");
  if (isEkpPractice(a.id) && (a.block !== "EKP" || a.lectureCode !== "EKP"))
    errors.push("Die EKP-Übungsfragen gehören zur Prüfung EKP im 4. Studienjahr.");
  const goals = new Set(a.learningObjectives.map((o) => o.id));
  if (
    goals.size !== a.learningObjectives.length ||
    a.learningObjectives.some((o) => !o.text.trim() || !o.id.trim())
  )
    errors.push("Lernziel ohne Text oder mit doppelter Kennung.");
  const original = new Map(base.questions.map((q) => [q.id, q]));
  const seen = new Set<string>();
  for (const q of a.questions) {
    if (!q.id || seen.has(q.id) || q.id in Object.prototype) {
      errors.push("Frage-ID fehlt oder ist doppelt.");
      continue;
    }
    seen.add(q.id);
    const prev = original.get(q.id),
      fields = changedFields(prev, q);
    if (slot && (a.block !== slot.catalogBlock || (q.blockId && q.blockId !== slot.blockId)))
      add(q.id, "Blockzuordnung stimmt nicht mit dem Altfragenkatalog überein");
    if (isEkpPractice(a.id) && (!q.tags.includes("Übungsfrage") || q.tags.includes("Altfrage") || q.tags.includes("Selbsttest")))
      add(q.id, "EKP-Übung braucht eine eigenständige Kennzeichnung");
    if (q.sourceAssessmentId || q.sourceQuestionId || q.sourceVersion)
      add(q.id, "Mischrunde statt Originalfrage");
    if (!["A", "KPRIM"].includes(q.type)) add(q.id, "Ungültiger Typ");
    if (
      q.options.some(
        (o) =>
          !o.id ||
          o.originalId ||
          o.sessionOptionId ||
          o.displayId ||
          ["__proto__", "constructor", "prototype"].includes(o.id),
      )
    )
      add(q.id, "Ungültige Optionskennung");
    if (
      q.type === "A" &&
      kind === "Übung" &&
      q.options.length !== 5 &&
      (first || prev?.type !== "A" || prev?.options.length !== q.options.length)
    )
      add(q.id, "Neue Typ-A-Frage braucht fünf Optionen");
    if (
      (!goals.has(q.learningObjectiveId) || q.learningObjectiveIds?.some((id) => !goals.has(id))) &&
      kind === "Übung"
    )
      add(q.id, "Lernziel fehlt oder ist nicht im Set");
    if (
      ekp &&
      (!q.tags.includes(ekp.tag) ||
        q.blockId ||
        q.tags.includes(ekp.tag === "Altfrage" ? "Selbsttest" : "Altfrage"))
    )
      add(q.id, "EKP-Zuordnung oder Tag stimmt nicht");
    if (!["reviewed", "verified"].includes(q.reviewStatus || "") && (first || fields.length || ekp))
      add(q.id, "Redaktionelle Prüfung ausstehend");
    if (
      q.structuredExplanation?.references?.some(
        (ref) =>
          !ref.title.trim() ||
          !/^https:\/\/[^/\s]+/.test(ref.url) ||
          !URL.canParse(ref.url) ||
          new URL(ref.url).username ||
          new URL(ref.url).password,
      )
    )
      add(q.id, "Fachquelle oder HTTPS-Adresse ungültig");
    if (
      Object.keys(q.structuredExplanation?.wrongAnswerExplanations || {}).some(
        (k) => !q.options.some((o) => o.id === k),
      )
    )
      add(q.id, "Einzelbegründung ohne zugehörige Option");
    const e = evidence[q.id];
    if (
      release &&
      (first || fields.some((k) => !["reviewStatus", "qualityFlags", "reviewedQualityFlags"].includes(k)))
    ) {
      if (
        !e?.source.trim() ||
        !e.date ||
        !Number.isFinite(Date.parse(e.date)) ||
        Date.parse(e.date) > Date.now() + 7200000
      )
        add(q.id, "Interner Nachweis mit Fundstelle und Prüfdatum fehlt");
      if (kind === "Übung" && (!e?.anki.trim() || !e.comparison.trim())) add(q.id, "Anki-Abgleich ausstehend");
      if (kind === "Übung" && q.type === "KPRIM" && q.options.some((o) => !e?.options?.[o.id]?.trim()))
        add(q.id, "K-prim-Abgleich je Aussage ausstehend");
    }
  }
  for (const q of base.questions)
    if (!seen.has(q.id)) errors.push("Eine bestehende Frage fehlt. Zum Ausblenden gezielt pausieren.");
  for (const msg of explanationErrors(validation.ok ? validation.value : a)) {
    const [id, ...why] = msg.split(" · ");
    add(id, why.join(" · "));
  }
  return { issues, errors };
}
export function originalQuestion(q: AssessmentQuestion) {
  return [q.stem, q.type, q.options.map((o) => [o.id, o.text, o.correct]), q.images];
}
