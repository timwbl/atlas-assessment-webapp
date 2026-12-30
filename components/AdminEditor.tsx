"use client";
import { Pending } from "./ui/Pending";

import Link from "next/link";
import {useRead,Status} from "./admin/editorial/client";
import Catalogs from "./admin/editorial/Catalogs";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { QuestionEditor } from "./QuestionEditor";
import { QuizEngine } from "./QuizEngine";
import { AtlasDropdown } from "./ui/AtlasDropdown";
import { loadActiveAssessments, loadAssessmentById, loadProtectedAltfragenSummaries } from "@/lib/assessmentClient";
import { AdminAltfragenCatalogImport } from "./AdminMc1CatalogImport";
import { isAltfragenAssessment } from "@/lib/altfragenAccess";
import { isProtectedAltfragenCatalog } from "@/lib/altfragenCatalog";
import { EKP_CATALOGS, EKP_SELF_TEST_ID, ekpCatalog, isEkpSelfTest } from "@/lib/ekpAltfragen";
import { explanationErrors, validateAssessment } from "@/lib/assessmentValidator";
import { analyzeAssessmentQuality } from "@/lib/questionQuality";
import { assessmentSubjectsForBlock, compareAssessmentsByNumber, getAssessmentSubject } from "@/lib/assessmentCatalog";
import {
  applyStoredQuestionQualityReviews,
  consumeAdminQuestionTarget,
  initialEditorSelection
} from "@/lib/questionQualityReviewStore";
import type { Assessment, AssessmentQuestion } from "@/lib/types";

const EKP_QUESTIONS_PER_PAGE = 20;

export function AdminEditor({ contentType = "assessment" }: { contentType?: "assessment" | "altfragen" }) {
  const [legacy,allow]=useState(false);
  const system=useRead<{enabled:boolean}>({op:"system"});
  useEffect(()=>{
    if(!system.error)return;
    const ctrl=new AbortController();
    void fetch("/api/admin/access",{signal:ctrl.signal,cache:"no-store"}).then(async res=>{
      if(res.ok&&(await res.json()).editorial===false&&!ctrl.signal.aborted)allow(true)
    }).catch(()=>{});
    return ()=>ctrl.abort();
  },[system.error]);
  if(legacy&&!system.data?.enabled)return <LegacyEditor contentType={contentType}/>;
  if(system.data?.enabled)return <Catalogs type={contentType}/>;
  if(!system.data)return <Status value={system}/>;
  return <LegacyEditor contentType={contentType}/>;
}
function LegacyEditor({contentType}:{contentType:"assessment"|"altfragen"}){
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState<Assessment | null>(null);
  const [validation, setValidation] = useState<string[]>([]);
  const [preview, setPreview] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [targetQuestionId, setTargetQuestionId] = useState("");
  const [questionPage, setQuestionPage] = useState(0);
  const [questionSearch, setQuestionSearch] = useState("");

  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    async function loadEditorItems() {
      if (contentType === "altfragen") {
        const summaries = await loadProtectedAltfragenSummaries();
        const ids = new Set(summaries.flatMap(({ assessment }) => assessment ? [assessment.id] : []));
        for (const catalog of EKP_CATALOGS) if (!isEkpSelfTest(catalog.id)) ids.add(catalog.id);
        const imported = await Promise.all([...ids].map(loadAssessmentById));
        return imported.filter((item): item is Assessment => !!item);
      }
      const [base, self] = await Promise.all([
        loadActiveAssessments(),
        loadAssessmentById(EKP_SELF_TEST_ID).catch(() => null)
      ]);
      const practice = base.filter(item => !isAltfragenAssessment(item));
      return self ? [...practice, self] : practice;
    }
    void loadEditorItems().then(items => {
      if (!current) return;
      const matching = items.map(applyStoredQuestionQualityReviews).sort(compareAssessmentsByNumber);
      const target=consumeAdminQuestionTarget();
      const { assessment, questionId } = initialEditorSelection(matching,target);
      if(target&&!assessment) setError("Die verlinkte Frage ist nicht vorhanden.");
      setAssessments(matching);
      setSelectedId(assessment?.id || "");
      setDraft(assessment ? structuredClone(assessment) : null);
      setTargetQuestionId(questionId);
      if(assessment && questionId) setQuestionPage(Math.floor(assessment.questions.findIndex(q=>q.id===questionId)/EKP_QUESTIONS_PER_PAGE));
      setValidation([]);
      if(!questionId)setQuestionPage(0);
      setQuestionSearch("");
      setQuery("");
    }).catch(loadError => {
      if (current) setError(loadError instanceof Error ? loadError.message : "Die Kataloge konnten nicht geladen werden.");
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [contentType, revision]);

  useLayoutEffect(() => {
    if (loading || !draft || !targetQuestionId || preview) return;
    const question = document.getElementById(`admin-question-${targetQuestionId}`);
    question?.focus({ preventScroll: true });
    question?.scrollIntoView({ block: "start" });
    setTargetQuestionId("");
  }, [draft, loading, preview, targetQuestionId]);

  const filteredAssessments = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return assessments;
    return assessments.filter((assessment) => [
      assessment.lectureCode,
      assessment.title,
      assessment.block,
      getAssessmentSubject(assessment)
    ].join(" ").toLowerCase().includes(needle));
  }, [assessments, query]);

  function select(id: string) {
    const assessment = assessments.find((item) => item.id === id) || null;
    setSelectedId(id);
    setQuestionPage(0);
    setQuestionSearch("");
    setDraft(assessment ? structuredClone(assessment) : null);
    setValidation([]);
    setPreview(false);
  }

  function updateDraft(next: Assessment) {
    setDraft(next);
    const result = validateAssessment(next);
    setValidation(result.ok ? result.warnings : result.errors);
  }

  function exportDraft() {
    if (!draft) return;
    const result = validateAssessment(draft);
    if (!result.ok) {
      setValidation(result.errors);
      return;
    }
    const missing = result.value.active ? explanationErrors(result.value) : [];
    if (missing.length) {
      setValidation(missing);
      return;
    }
    const blob = new Blob([JSON.stringify(result.value, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${draft.lectureCode.toLowerCase()}-${draft.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function addQuestion() {
    if (!draft) return;
    const typeAOptions = ["A", "B", "C", "D", "E"].map((id, index) => ({ id, text: "", correct: index === 0 }));
    const question: AssessmentQuestion = {
      id: !!ekpCatalog(draft.id) ? `ekp-${crypto.randomUUID()}` : `q-${crypto.randomUUID()}`,
      type: "A",
      difficulty: 3,
      learningObjectiveId: draft.learningObjectives[0]?.id || "",
      stem: "Neue Frage",
      options: typeAOptions,
      explanation: "",
      trap: "",
      tags: ekpCatalog(draft.id) ? [ekpCatalog(draft.id)!.tag] : [],
      sourceReliability: "medium"
    };
    updateDraft({ ...draft, questions: [...draft.questions, question] });
    if (ekpCatalog(draft.id)) {
      setQuestionSearch("");
      setQuestionPage(Math.floor(draft.questions.length / EKP_QUESTIONS_PER_PAGE));
    }
  }

  // Initial import and recovery must work even when no catalogue can be loaded.
  const catalogImport = contentType === "altfragen" &&
    <AdminAltfragenCatalogImport onImported={() => setRevision(value => value + 1)} />;

  if (loading || error || !draft) {
    return (
      <div>
        {catalogImport}
        {loading ? (
          <Pending shape="list" label="Kataloge laden"/>
        ) : error ? (
          <div className="admin-alert admin-alert--error" role="alert">{error}</div>
        ) : (
          <section className="card admin-empty-state">
            <div className="eyebrow">{contentType === "altfragen" ? "Altfragen" : "Übungen"}</div>
            <h2>Keine Inhalte gefunden</h2>
            <p>In diesem Bereich sind aktuell keine passenden JSON-Übungen vorhanden.</p>
          </section>
        )}
      </div>
    );
  }

  const isEkp = !!ekpCatalog(draft.id);
  const setAnalysis = analyzeAssessmentQuality(draft);
  const questionNeedle = questionSearch.trim().toLowerCase();
  const matchingQuestions = draft.questions.map((question, index) => ({ question, index })).filter(({ question }) =>
    !isEkp || !questionNeedle || `${question.id} ${question.stem}`.toLowerCase().includes(questionNeedle)
  );
  const questionPageCount = Math.max(1, Math.ceil(matchingQuestions.length / EKP_QUESTIONS_PER_PAGE));
  const currentQuestionPage = Math.min(questionPage, questionPageCount - 1);
  const firstQuestion = currentQuestionPage * EKP_QUESTIONS_PER_PAGE;
  const visibleQuestions = isEkp
    ? matchingQuestions.slice(firstQuestion, firstQuestion + EKP_QUESTIONS_PER_PAGE)
    : matchingQuestions;

  if (preview) {
    return (
      <div>
        <div className="pb-4">
          <div className="admin-preview-bar">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>Vorschau · {draft.lectureCode}</strong>
              <button className="btn-secondary" onClick={() => setPreview(false)}>Zurück zum Editor</button>
            </div>
          </div>
        </div>
        <QuizEngine preview assessment={draft} initialMode="training" />
      </div>
    );
  }

  return (
    <div>
      {catalogImport}
      <header className="card admin-editor-header">
        <div className="admin-editor-header-inner">
          <div>
            <div className="eyebrow">{contentType === "altfragen" ? "ALTFRAGEN CONTENT" : "FRAGENSAMMLUNGEN"}</div>
            <h2>{contentType === "altfragen" ? "Altfragen verwalten" : "Übungseditor"}</h2>
            <p>
              {!!ekpCatalog(draft.id)
                ? (draft.active ? (isEkpSelfTest(draft.id) ? "EKP-Selbsttest · unter Übungen ohne Altfragen-Freigabe verfügbar." : "EKP-Altprüfungsfragen · persönliche Freigabe erforderlich.") : "EKP-Entwurf · nur für die Redaktion sichtbar.")
                : isProtectedAltfragenCatalog(draft.id)
                  ? "Dieser Katalog wird über die Altfragen-Freigabe bereitgestellt. Änderungen im Editor dienen der Vorschau."
                  : "Lokale Vorschau. Ohne Redaktionsspeicher steht nur ein JSON-Export zur Verfügung."}
            </p>
          </div>
          <div className="admin-editor-actions">
            <Link className="btn-secondary inline-flex items-center" href={`/assessment/${draft.id}`}>Details</Link>
            <button className="btn-secondary" onClick={() => setPreview(true)}>Quiz Preview</button>
            {!!ekpCatalog(draft.id) && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={draft.active !== false}
                  onChange={(event) => updateDraft({ ...draft, active: event.target.checked })} />
                Für Freigabe exportieren
              </label>
            )}
            <button className="btn-primary" onClick={exportDraft}>Export JSON</button>
          </div>
        </div>
      </header>

      <section className="admin-assessment-layout">
        <aside className="card admin-assessment-list">
          <div className="admin-list-search">
            <input
              className="input"
              type="search"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Code, Titel oder Block suchen"
            />
            <span>{filteredAssessments.length} Inhalte</span>
          </div>
          <div className="admin-assessment-list-scroll">
            {filteredAssessments.map((assessment) => {
              const typeA = assessment.questions.filter((question) => question.type === "A").length;
              const kprim = assessment.questions.length - typeA;
              return (
                <button
                  className={selectedId === assessment.id ? "is-active" : ""}
                  key={assessment.id}
                  onClick={() => select(assessment.id)}
                  type="button"
                >
                  <span className="eyebrow">{assessment.block} · {getAssessmentSubject(assessment)} · {assessment.lectureCode}</span>
                  <strong>{assessment.title}</strong>
                  <small>{assessment.questions.length} Fragen · {typeA} A · {kprim} K-prim</small>
                </button>
              );
            })}
            {!filteredAssessments.length && <p className="admin-list-empty">Keine passenden Inhalte.</p>}
          </div>
        </aside>

        <div className="admin-editor-main">
          {validation.length > 0 && (
            <section className="admin-alert admin-alert--warning">
              <div>{validation.map((item) => <p key={item}>{item}</p>)}</div>
            </section>
          )}

      <section className="card p-5">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          <label>
            <span className="eyebrow">Code</span>
            <input className="input mt-2" value={draft.lectureCode} onChange={(event) => updateDraft({ ...draft, lectureCode: event.target.value })} />
          </label>
          <label>
            <span className="eyebrow">Titel</span>
            <input className="input mt-2" value={draft.title} onChange={(event) => updateDraft({ ...draft, title: event.target.value })} />
          </label>
          <label>
            <span className="eyebrow">Block</span>
            <input className="input mt-2" value={draft.block} onChange={(event) => updateDraft({ ...draft, block: event.target.value })} />
            <button className="btn-secondary mt-2 w-full" type="button" onClick={() => updateDraft({ ...draft, block: "Altfragen" })}>
              Als Altfragen markieren
            </button>
          </label>
          <label>
            <span className="eyebrow">Fach</span>
            <AtlasDropdown
              className="mt-2"
              ariaLabel="Fach auswählen"
              value={getAssessmentSubject(draft)}
              onChange={(subject) => updateDraft({ ...draft, subject: subject as Assessment["subject"] })}
              options={assessmentSubjectsForBlock(draft.block).map((subject) => ({ value: subject, label: subject }))}
            />
          </label>
          <label>
            <span className="eyebrow">Aktiv</span>
            <AtlasDropdown
              className="mt-2"
              ariaLabel="Aktivstatus auswählen"
              value={draft.active === false ? "false" : "true"}
              onChange={(value) => updateDraft({ ...draft, active: value === "true" })}
              options={[
                { value: "true", label: "aktiv" },
                { value: "false", label: "deaktiviert" }
              ]}
            />
          </label>
        </div>
        <label className="mt-4 block">
          <span className="eyebrow">Beschreibung</span>
          <textarea className="input mt-2 min-h-24 py-3" value={draft.sourceSummary} onChange={(event) => updateDraft({ ...draft, sourceSummary: event.target.value })} />
        </label>
      </section>

      <section className="card mt-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-black">Lernziele</h2>
          <button
            className="btn-secondary"
            onClick={() => updateDraft({
              ...draft,
              learningObjectives: [
                ...draft.learningObjectives,
                { id: `lo${draft.learningObjectives.length + 1}`, text: "Neues Lernziel" }
              ]
            })}
          >
            Lernziel hinzufügen
          </button>
        </div>
        <div className="mt-4 grid gap-3">
          {draft.learningObjectives.map((objective, index) => (
            <div className="grid gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-3 md:grid-cols-[120px_1fr_auto]" key={`${objective.id}-${index}`}>
              <input
                className="input"
                value={objective.id}
                onChange={(event) => {
                  const learningObjectives = [...draft.learningObjectives];
                  learningObjectives[index] = { ...objective, id: event.target.value };
                  updateDraft({ ...draft, learningObjectives });
                }}
              />
              <input
                className="input"
                value={objective.text}
                onChange={(event) => {
                  const learningObjectives = [...draft.learningObjectives];
                  learningObjectives[index] = { ...objective, text: event.target.value };
                  updateDraft({ ...draft, learningObjectives });
                }}
              />
              <button
                className="btn-danger"
                onClick={() => updateDraft({
                  ...draft,
                  learningObjectives: draft.learningObjectives.filter((_, itemIndex) => itemIndex !== index)
                })}
              >
                Löschen
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-4 grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-black">Fragen</h2>
          <button className="btn-primary" onClick={addQuestion}>Frage hinzufügen</button>
        </div>
        {isEkp && (
          <div className="flex flex-wrap items-center gap-2">
            <input className="input" type="search" aria-label="EKP-Fragen suchen"
              placeholder="Fragentext oder ID" value={questionSearch}
              onChange={(event) => { setQuestionSearch(event.target.value); setQuestionPage(0); }} />
            <button className="btn-secondary" type="button" disabled={currentQuestionPage === 0}
              onClick={() => setQuestionPage(currentQuestionPage - 1)}>Zurück</button>
            <span aria-live="polite">{currentQuestionPage + 1} / {questionPageCount} · {matchingQuestions.length} Fragen</span>
            <button className="btn-secondary" type="button" disabled={currentQuestionPage + 1 >= questionPageCount}
              onClick={() => setQuestionPage(currentQuestionPage + 1)}>Weiter</button>
          </div>
        )}
        {visibleQuestions.map(({ question, index }) => (
          <div className="scroll-mt-24" id={`admin-question-${question.id}`} key={question.id} tabIndex={-1}>
            <QuestionEditor
              question={question}
              objectives={draft.learningObjectives}
              qualityAnalysis={setAnalysis.questions[index]}
              onChange={(nextQuestion) => {
                const questions = [...draft.questions];
                questions[index] = isEkp && nextQuestion.type === question.type
                  ? nextQuestion
                  : normalizeQuestionOptions(nextQuestion);
                updateDraft({ ...draft, questions });
              }}
              onDelete={() => updateDraft({ ...draft, questions: draft.questions.filter((item) => item.id !== question.id) })}
              onMove={(direction) => {
                const target = index + direction;
                if (target < 0 || target >= draft.questions.length) return;
                const questions = [...draft.questions];
                [questions[index], questions[target]] = [questions[target], questions[index]];
                updateDraft({ ...draft, questions });
              }}
            />
          </div>
        ))}
      </section>
        </div>
      </section>
    </div>
  );
}

function normalizeQuestionOptions(question: AssessmentQuestion): AssessmentQuestion {
  if (question.type === "KPRIM") {
    const options = question.options.slice(0, 4);
    while (options.length < 4) {
      options.push({ id: String.fromCharCode(65 + options.length), text: "", correct: false });
    }
    return { ...question, options };
  }

  const options = question.options.slice(0, 5);
  while (options.length < 5) {
    options.push({ id: String.fromCharCode(65 + options.length), text: "", correct: false });
  }
  const firstCorrect = options.findIndex((option) => option.correct);
  return {
    ...question,
    options: options.map((option, index) => ({ ...option, correct: index === Math.max(0, firstCorrect) }))
  };
}
