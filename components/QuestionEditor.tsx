"use client";

import { AtlasIcon } from "./AtlasIcon";
import { QuestionImageEditor } from "./QuestionImageEditor";
import { AtlasDropdown } from "./ui/AtlasDropdown";
import type { AssessmentQuestion, LearningObjective } from "@/lib/types";
import {
  bloomLabel,
  difficultyLabel,
  qualityFlagLabel,
  type QuestionQualityAnalysis
} from "@/lib/questionQuality";

type Props = {
  question: AssessmentQuestion;
  objectives: LearningObjective[];
  onChange: (question: AssessmentQuestion) => void;
  onDelete?: () => void;
  onMove: (direction: -1 | 1) => void;
  qualityAnalysis?: QuestionQualityAnalysis;
};

export function QuestionEditor({ question, objectives, onChange, onDelete, onMove, qualityAnalysis }: Props) {
  function update<K extends keyof AssessmentQuestion>(key: K, value: AssessmentQuestion[K]) {
    onChange({ ...question, [key]: value });
  }

  return (
    <article className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <AtlasDropdown
            className="w-auto"
            fullWidth={false}
            ariaLabel="Fragetyp auswählen"
            value={question.type}
            onChange={(value) => {
              if(value===question.type)return;
              if(confirm(`Wechsel zu ${value}. Die ${question.options.length} Optionen, Begründungen und Fachquellen bleiben erhalten. Schlüssel und Anzahl vor der Freigabe prüfen.`)) update("type",value as AssessmentQuestion["type"]);
            }}
            options={[
              { value: "A", label: "Typ A" },
              { value: "KPRIM", label: "KPRIM" }
            ]}
          />
          <input aria-label="Schwierigkeitsstufe von 1 bis 5" className="input w-28" type="number" min={1} max={5} value={question.difficulty} onChange={(event) => update("difficulty", Number(event.target.value))} />
          <AtlasDropdown
            className="w-auto"
            fullWidth={false}
            ariaLabel="Lernziel auswählen"
            value={question.learningObjectiveId}
            onChange={(value) => update("learningObjectiveId", value)}
            options={[
              { value: "", label: "Kein Lernziel" },
              ...objectives.map((objective) => ({ value: objective.id, label: objective.text }))
            ]}
          />
        </div>
        <div className="flex gap-2">
          <button aria-label="Frage nach oben verschieben" className="btn-secondary" onClick={() => onMove(-1)} type="button">
            <AtlasIcon name="arrowUp" size={18} />
          </button>
          <button aria-label="Frage nach unten verschieben" className="btn-secondary" onClick={() => onMove(1)} type="button">
            <AtlasIcon name="arrowDown" size={18} />
          </button>
          {onDelete&&<button className="btn-danger" onClick={onDelete}>Löschen</button>}
        </div>
      </div>

      {qualityAnalysis && (
        <div className="question-quality-summary">
          <div>
            <span>{difficultyLabel(qualityAnalysis.difficulty)}</span>
            <span>{bloomLabel(qualityAnalysis.bloomLevel)}</span>
            <span>{reviewStatusLabel(question.reviewStatus || qualityAnalysis.reviewStatus)}</span>
          </div>
          <div>
            {qualityAnalysis.activeFlags.map((flag) => <span key={flag}>{qualityFlagLabel(flag)}</span>)}
            {!qualityAnalysis.activeFlags.length && <span className="is-clear">Keine offenen Hinweise</span>}
          </div>
        </div>
      )}

      <label className="mt-4 block">
        <span className="eyebrow">Frage</span>
        <textarea className="input mt-2 min-h-24 py-3" value={question.stem} onChange={(event) => update("stem", event.target.value)} />
      </label>

      <QuestionImageEditor images={question.images} onChange={(images) => update("images", images)} />

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <label>
          <span className="eyebrow">Schwierigkeit</span>
          <AtlasDropdown
            className="mt-2"
            ariaLabel="Schwierigkeit auswählen"
            value={question.difficultyLevel || qualityAnalysis?.difficulty || "medium"}
            onChange={(value) => update("difficultyLevel", value as NonNullable<AssessmentQuestion["difficultyLevel"]>)}
            options={[
              { value: "easy", label: "Einfach" },
              { value: "medium", label: "Mittel" },
              { value: "hard", label: "Schwierig" },
              { value: "very_hard", label: "Sehr schwierig" }
            ]}
          />
        </label>
        <label>
          <span className="eyebrow">Bloom-Level</span>
          <AtlasDropdown
            className="mt-2"
            ariaLabel="Bloom-Level auswählen"
            value={question.bloomLevel || qualityAnalysis?.bloomLevel || "understanding"}
            onChange={(value) => update("bloomLevel", value as NonNullable<AssessmentQuestion["bloomLevel"]>)}
            options={[
              { value: "recall", label: "Recall" },
              { value: "understanding", label: "Verständnis" },
              { value: "application", label: "Anwendung" },
              { value: "mechanism", label: "Mechanismus" },
              { value: "transfer", label: "Transfer" },
              { value: "clinical_reasoning", label: "Klinisches Denken" }
            ]}
          />
        </label>
        <label>
          <span className="eyebrow">Review Status</span>
          <AtlasDropdown
            className="mt-2"
            ariaLabel="Review-Status auswählen"
            value={question.reviewStatus || qualityAnalysis?.reviewStatus || "needs_review"}
            onChange={(value) => update("reviewStatus", value as NonNullable<AssessmentQuestion["reviewStatus"]>)}
            options={[
              { value: "draft", label: "Entwurf" },
              { value: "needs_review", label: "Review nötig" },
              { value: "reviewed", label: "Geprüft" },
              { value: "verified", label: "Verifiziert" }
            ]}
          />
        </label>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <label>
          <span className="eyebrow">Konzepte, kommagetrennt</span>
          <input
            className="input mt-2"
            value={(question.concepts || []).join(", ")}
            onChange={(event) => update("concepts", splitList(event.target.value))}
            placeholder="z. B. MLCK, Calcium-Sensitivierung"
          />
        </label>
        <label>
          <span className="eyebrow">Frageziel</span>
          <input
            className="input mt-2"
            value={question.questionGoal || ""}
            onChange={(event) => update("questionGoal", event.target.value)}
            placeholder="Welche Denkoperation soll geprüft werden?"
          />
        </label>
      </div>

      <div className="mt-4 grid gap-3">
        {question.options.map((option, index) => (
          <div className="grid gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-3 md:grid-cols-[52px_1fr_auto]" key={option.id}>
            <input
              className="input"
              value={option.id}
              readOnly aria-label="Stabile Optionskennung"
            />
            <input
              className="input"
              aria-label="Optionstext" value={option.text}
              onChange={(event) => {
                const options = [...question.options];
                options[index] = { ...option, text: event.target.value };
                update("options", options);
              }}
            />
            <button
              className={option.correct ? "btn-primary" : "btn-secondary"}
              onClick={() => {
                const options = question.options.map((item, optionIndex) => ({
                  ...item,
                  correct: question.type === "A" ? optionIndex === index : optionIndex === index ? !item.correct : item.correct
                }));
                update("options", options);
              }}
            >
              {question.type === "A" ? "korrekt" : option.correct ? "richtig" : "falsch"}
            </button>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <label>
          <span className="eyebrow">Erklärung</span>
          <textarea className="input mt-2 min-h-24 py-3" value={question.explanation} onChange={(event) => update("explanation", event.target.value)} />
        </label>
        <label>
          <span className="eyebrow">Typische Falle</span>
          <textarea className="input mt-2 min-h-24 py-3" value={question.trap} onChange={(event) => update("trap", event.target.value)} />
        </label>
      </div>

      <details className="question-explanation-editor mt-4">
        <summary className="atlas-disclosure-summary">
          Strukturierte Erklärung bearbeiten
          <AtlasIcon className="atlas-disclosure-chevron" name="chevronDown" size={16} />
        </summary>
        <div className="mt-4 grid gap-3">
          <label>
            <span className="eyebrow">Grundidee</span>
            <textarea
              className="input mt-2 min-h-20 py-3"
              value={question.structuredExplanation?.coreIdea || ""}
              onChange={(event) => updateStructuredExplanation(question, onChange, "coreIdea", event.target.value)}
            />
          </label>
          <label>
            <span className="eyebrow">Lösungsweg</span>
            <textarea
              className="input mt-2 min-h-28 py-3"
              value={question.structuredExplanation?.correctReasoning || question.explanation}
              onChange={(event) => updateStructuredExplanation(question, onChange, "correctReasoning", event.target.value)}
            />
          </label>
          <div className="grid gap-3">
            <span className="eyebrow">Erklärung pro Antwortoption</span>
            <p className="text-sm text-[var(--muted)]">Begründe jede Falschantwort und bei Kprim jede Aussage. Die Reihenfolge wird beim Lernen gemischt.</p>
            {question.options.map((option) => (
              <label className="question-option-explanation-editor" key={option.id}>
                <strong>{option.id}</strong>
                <textarea
                  className="input min-h-20 py-3"
                  value={question.structuredExplanation?.wrongAnswerExplanations?.[option.id] || ""}
                  onChange={(event) => {
                    const current = structuredExplanation(question);
                    onChange({
                      ...question,
                      structuredExplanation: {
                        ...current,
                        wrongAnswerExplanations: {
                          ...current.wrongAnswerExplanations,
                          [option.id]: event.target.value
                        }
                      }
                    });
                  }}
                  placeholder={question.type === "KPRIM"
                    ? "Warum ist diese Aussage richtig oder falsch?"
                    : option.correct ? "Optional: Warum ist diese Antwort richtig?" : "Warum ist diese Antwort falsch und plausibel?"}
                />
              </label>
            ))}
          </div>
          <div className="grid gap-2">
            <span className="eyebrow">Fachliteratur</span>
            {(question.structuredExplanation?.references || []).map((ref,index,refs) =>
              <div key={index} className="grid gap-2 md:grid-cols-[1fr_1fr_auto]">
                {(["title","url"] as const).map(field => <input className="input" key={field}
                  aria-label={field==="url" ? "Quellenlink" : "Quellentitel"}
                  placeholder={field==="url" ? "https://…" : "Titel und Abschnitt"}
                  value={ref[field]} onChange={event=>{
                    const references=refs.map((r,i)=>i===index ? {...r,[field]:event.target.value} : r);
                    onChange({...question,structuredExplanation:{...structuredExplanation(question),references}});
                  }}/>)}
                <button type="button" className="btn-secondary" onClick={()=>onChange({...question,
                  structuredExplanation:{...structuredExplanation(question),references:refs.filter((_,i)=>i!==index)}})}>Entfernen</button>
              </div>)}
            <button type="button" className="btn-secondary justify-self-start" onClick={()=>onChange({...question,
              structuredExplanation:{...structuredExplanation(question),references:[
                ...(question.structuredExplanation?.references || []),{title:"",url:""}]}})}>Quelle hinzufügen</button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <label>
              <span className="eyebrow">Typische Falle</span>
              <textarea
                className="input mt-2 min-h-20 py-3"
                value={question.structuredExplanation?.commonTrap || question.trap}
                onChange={(event) => updateStructuredExplanation(question, onChange, "commonTrap", event.target.value)}
              />
            </label>
            <label>
              <span className="eyebrow">High Yield</span>
              <textarea
                className="input mt-2 min-h-20 py-3"
                value={question.structuredExplanation?.highYield || ""}
                onChange={(event) => updateStructuredExplanation(question, onChange, "highYield", event.target.value)}
              />
            </label>
          </div>
        </div>
      </details>

      <label className="mt-4 block">
        <span className="eyebrow">Tags, kommagetrennt</span>
        <input className="input mt-2" value={question.tags.join(", ")} onChange={(event) => update("tags", event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean))} />
      </label>
    </article>
  );
}

function structuredExplanation(question: AssessmentQuestion) {
  return question.structuredExplanation || {
    coreIdea: "",
    correctReasoning: question.explanation,
    wrongAnswerExplanations: {},
    commonTrap: question.trap,
    highYield: ""
  };
}

function updateStructuredExplanation(
  question: AssessmentQuestion,
  onChange: (question: AssessmentQuestion) => void,
  key: "coreIdea" | "correctReasoning" | "commonTrap" | "highYield",
  value: string
) {
  onChange({
    ...question,
    ...(key === "correctReasoning" ? { explanation: value } : {}),
    ...(key === "commonTrap" ? { trap: value } : {}),
    structuredExplanation: { ...structuredExplanation(question), [key]: value }
  });
}

function splitList(value: string): string[] {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function reviewStatusLabel(value: NonNullable<AssessmentQuestion["reviewStatus"]>) {
  if (value === "verified") return "Verifiziert";
  if (value === "reviewed") return "Geprüft";
  if (value === "draft") return "Entwurf";
  return "Review nötig";
}
