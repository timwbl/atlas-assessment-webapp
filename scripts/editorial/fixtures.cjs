require("./load.cjs");
const { digest, empty } = require("../../lib/editorial/storage");
const { validateAssessment } = require("../../lib/assessmentValidator");
const { EKP_CATALOGS } = require("../../lib/ekpAltfragen");
const { id, admin } = require("../activity/db.cjs");
const { readFileSync } = require("node:fs");
const fixtureId = "test-j2-kv16";
const iso = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
function example(id = fixtureId, n = 8, tag = "Übung") {
  const ekp = EKP_CATALOGS.find((x) => x.id === id);
  const block = ekp
    ? tag === "Selbsttest"
      ? "EKP"
      : "Altfragen"
    : tag === "Altfrage"
      ? "Altfragen · J2 Block 1"
      : "J2 Block 1";
  const questions = Array.from({ length: n }, (_, i) => {
    const k = i % 3 === 1;
    const txt = k
      ? [
          "1 Liter entspricht 1’000 Millilitern.",
          "1 Milliliter entspricht 1’000 Mikrolitern.",
          "10 Milliliter entsprechen einem Liter.",
          "1 Deziliter entspricht 1 Milliliter.",
        ]
      : ["0,5 l/min", "1 l/min", "5 l/min", "50 l/min", "500 l/min"].slice(0, ekp ? 4 : 5);
    const options = txt.map((text, j) => ({ id: "ABCDE"[j], text, correct: k ? j < 2 : j === 2 }));
    const explanation = k
      ? "Beim Wechsel der Einheit bleibt die gemessene Menge gleich."
      : "5’000 ml durch 1’000 ergibt 5 Liter pro Minute.";
    return {
      id: "test-" + (i + 1),
      type: k ? "KPRIM" : "A",
      stem: k
        ? "Welche Aussagen zu Volumeneinheiten treffen zu?"
        : i === 0
          ? "Ein Messgerät zeigt einen Volumenstrom von 5’000 ml/min an. Welchem Wert in Litern pro Minute entspricht das?"
          : "Messreihe " + (i + 1) + " · Wie gross ist der Volumenstrom von 5’000 ml/min in Litern pro Minute?",
      options,
      explanation,
      trap: "Die Zeiteinheit bleibt unverändert.",
      sourceReliability: "high",
      tags: [tag],
      reviewStatus: "reviewed",
      concepts: ["Einheiten", "Volumenstrom"],
      questionGoal: "Volumenstrom umrechnen",
      learningObjectiveId: "flow",
      bloomLevel: "application",
      difficulty: 3,
      difficultyLevel: "medium",
      structuredExplanation: {
        coreIdea: "Ein Liter enthält 1’000 Milliliter.",
        correctReasoning: explanation,
        wrongAnswerExplanations: Object.fromEntries(
          options.map((o, j) => [
            o.id,
            k
              ? [
                  "Ein Liter hat 1’000 Milliliter.",
                  "Der Faktor zwischen Milli und Mikro ist 1’000.",
                  "10 ml entsprechen 0,01 l.",
                  "Ein Deziliter entspricht 100 ml.",
                ][j]
              : [
                  "Das wären 500 ml/min.",
                  "Das wären 1’000 ml/min.",
                  explanation,
                  "Das wären 50’000 ml/min.",
                  "Das wären 500’000 ml/min.",
                ][j],
          ]),
        ),
        references: [
          {
            title: "BIPM · SI-Broschüre, Einheiten und Vorsätze",
            url: "https://www.bipm.org/en/publications/si-brochure",
          },
        ],
      },
    };
  });
  const r = validateAssessment({
    id,
    title: ekp?.title || "Volumenstrom und Einheiten",
    lectureCode: ekp ? "EKP" : "KV16",
    block,
    subject: "Physiologie",
    active: true,
    questions,
    sourceSummary: "Testskript · KV16 · Messreihe 1 · Seite 4",
    learningObjectives: [
      { id: "flow", text: "Volumenströme zwischen ml/min und l/min umrechnen." },
      { id: "other", text: "Einheiten in Diagrammen vergleichen." },
    ],
  });
  if (!r.ok) throw Error(r.errors);
  return r.value;
}
function seed() {
  const rows = new Map();
  const insert = (key, data, group = "atlas-editorial") => rows.set(group + "/" + key, { data, etag: "1" });
  const a = example();
  insert("fixture", [a]);
  insert("mc1", [example("altfragen_j2_mc1_block_1", 6, "Altfrage")]);
  insert("year1", [
    { ...example("altfragen_block_1_hs_v1", 6, "Altfrage"), block: "Altfragen", title: "Altfragen Block 1" },
  ]);
  for (const entry of EKP_CATALOGS) insert(entry.id, example(entry.id, 32, entry.tag));
  for (const [i, q, reason, note, age] of [
    [
      1,
      0,
      "Lösung möglicherweise falsch",
      "Bitte den Rechenschritt bei Option C mit dem Skript vergleichen.",
      48,
    ],
    [2, 0, "Lösung möglicherweise falsch", "Die Einheit im letzten Satz der Erklärung ist unklar.", 101],
    [3, 1, "Fehlerhafte Erklärung", "Bei der zweiten Aussage fehlt mir der Zwischenschritt.", 31],
    [4, 2, "Fehlende Abbildung", "Die Messreihe wird im Beispiel erwähnt.", 212],
    [5, 3, "Unklare Formulierung", "Bitte die gesuchte Einheit deutlicher angeben.", 1800],
    [6, 5, "Unklare Formulierung", "Der Bezug zur Messreihe ist unklar.", 2640],
  ]) {
    const id = String(i).padStart(64, "0");
    insert(
      id,
      {
        id,
        assessmentId: a.id,
        questionId: a.questions[q].id,
        optionId: q === 0 ? "C" : undefined,
        version: digest(a.questions[q]),
        title: a.title,
        stem: a.questions[q].stem,
        reason,
        note,
        updatedAt: iso(age),
        resolved: false,
      },
      "atlas-question-reports",
    );
  }
  const m = empty();
  m.sets[a.id] = {
    revision: 1,
    history: [
      {
        at: iso(16),
        actor: "Testredaktion",
        q: "test-6",
        reason: "Fundstelle geprüft",
        action: "note",
        changes: [],
      },
      {
        at: iso(130),
        actor: "Testredaktion",
        q: "test-4",
        reason: "Rückfrage zum Beispiel",
        action: "refer",
        changes: [],
      },
    ],
  };
  const ekp = example(EKP_CATALOGS[1].id, 32, "Selbsttest");
  const draft = structuredClone(ekp);
  draft.questions[20].trap = "Einheit beachten.";
  const key = digest(draft);
  insert("v/" + key, draft);
  m.sets[ekp.id] = {
    revision: 1,
    draft: key,
    changed: ["test-21"],
    draftErrors: 1,
    history: [
      {
        at: iso(38),
        actor: "Testredaktion",
        q: "test-21",
        reason: "Überarbeitung",
        action: "save",
        version: key,
        changes: ["trap"],
      },
    ],
  };
  insert("active", m);
  return rows;
}
async function progress({ db, as }) {
  await as(null, null);
  await db.exec(readFileSync("supabase/editorial.sql", "utf8"));
  const a = example();
  for (let i = 2; i <= 51; i++) {
    const attempts = [0, 1].map((k) => {
      const results = a.questions.map((q, j) => {
        const correct = (i + j) % 4 > 0;
        const selected = "ABCDE"[(i + j) % 5];
        const answer =
          q.type === "KPRIM"
            ? { kprim: { A: true, B: correct, C: false, ...(i === 2 ? {} : { D: i % 8 === 0 }) } }
            : { selected: correct ? "C" : selected === "C" ? "A" : selected };
        const right = q.options.filter((o) => answer.kprim?.[o.id] === o.correct).length;
        const points =
          q.type === "A" ? Number(answer.selected === "C") : right === 4 ? 1 : right === 3 ? 0.5 : 0;
        return {
          questionId: q.id,
          contentVersion: digest(q),
          answer,
          points,
          confidence: "sure",
          optionOrder: ["B", "D", "A", "C", ...(q.type === "A" ? ["E"] : [])],
        };
      });
      return {
        id: "attempt-" + i + "-" + k,
        contentVersion: digest(a),
        mode: i % 5 === 0 ? "training" : "exam",
        completedAt: iso(k ? 60 : 60 * 24 * 8),
        questionResults: results,
      };
    });
    await db.query(
      "insert into public.user_progress(user_id,assessment_id,updated_at,progress) values ($1,$2,now(),$3)",
      [id(i), a.id, JSON.stringify({ attempts: [...attempts, attempts[0]] })],
    );
  }
  await as(admin);
}
module.exports = { fixtureId, example, seed, progress };
