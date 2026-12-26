"use client";

import { useEffect, useMemo, useState } from "react";
import styles from "./StudyDetail.module.css";
import { AtlasIcon } from "./AtlasIcon";
import { openSummaryDownload, semesterTitle, type SummaryDownload } from "@/lib/summaryDownloads";
import {
  canEditSummaryLinks, downloadsForLecture,
  createDraftSummaryLink,
  findCandidateSummaries,
  pageRangeLabel,
  resolveSummaryLink,
  saveSummaryLink,
  type ResolvedSummaryLink,
  type SummaryLink
} from "@/lib/summaryLinks";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { AUTH_SESSION_CHANGED_EVENT } from "@/lib/supabaseClient";
import type { LectureIdentity } from "@/lib/studyMenu";

type Props = {
  assessment: LectureIdentity;
};

export function SummaryLinkPanel({ assessment }: Props) {
  const [resolved, setResolved] = useState<ResolvedSummaryLink | null>(null);
  const [downloads, setDownloads] = useState<SummaryDownload[]>([]);
  const [editing, setEditing] = useState(false);
  const [selectedSummaryId, setSelectedSummaryId] = useState("");
  const [pageStart, setPageStart] = useState("");
  const [pageEnd, setPageEnd] = useState("");
  const [sectionTitle, setSectionTitle] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const { profile, hydrated } = useUserStudyContext();

  useEffect(() => {
    let active = true;
    const available = downloadsForLecture(assessment);
    void Promise.all([resolveSummaryLink(assessment, available), available])
      .then(([nextResolved, nextDownloads]) => {
        if (!active) return;
        setResolved(nextResolved);
        setDownloads(nextDownloads);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [assessment]);

  useEffect(() => {
    let active = true;
    function refreshPermission() {
      if (!hydrated || profile?.role !== "admin") {
        setCanEdit(false);
        setEditing(false);
        return;
      }
      void canEditSummaryLinks()
        .then((allowed) => {
          if (!active) return;
          setCanEdit(allowed);
          if (!allowed) setEditing(false);
        })
        .catch(() => {
          if (!active) return;
          setCanEdit(false);
          setEditing(false);
        });
    }

    refreshPermission();
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, refreshPermission);
    return () => {
      active = false;
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, refreshPermission);
    };
  }, [profile, hydrated]);

  const candidates = useMemo(() => {
    return findCandidateSummaries(assessment, downloads);
  }, [assessment, downloads]);

  useEffect(() => {
    const nextSummary = resolved?.summary || candidates[0];
    setSelectedSummaryId(nextSummary?.id || "");
    setPageStart(resolved?.pageStart ? String(resolved.pageStart) : "");
    setPageEnd(resolved?.pageEnd ? String(resolved.pageEnd) : "");
    setSectionTitle(resolved?.sectionTitle || assessment.title);
  }, [assessment.title, candidates, resolved]);

  const selectedSummary = candidates.find((item) => item.id === selectedSummaryId) || resolved?.summary || candidates[0];

  async function openLinkedSummary() {
    if (!resolved) return;
    setBusy(true);
    setMessage("");
    try {
      await openSummaryDownload(resolved.summary, { page: resolved.pageStart });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Die Zusammenfassung konnte nicht geöffnet werden.");
    } finally {
      setBusy(false);
    }
  }

  async function saveLink() {
    if (!selectedSummary) {
      setMessage("Bitte wähle zuerst eine Zusammenfassung aus.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const draft = createDraftSummaryLink(assessment, selectedSummary, resolved?.link);
      const next: SummaryLink = {
        ...draft,
        summaryId: selectedSummary.id,
        blockId: selectedSummary.blockId,
        pageStart: Number(pageStart) || undefined,
        pageEnd: Number(pageEnd) || undefined,
        sectionTitle
      };
      const saved = await saveSummaryLink(next);
      const nextResolved: ResolvedSummaryLink = {
        summary: selectedSummary,
        link: saved,
        exact: !!saved.pageStart,
        pageStart: saved.pageStart,
        pageEnd: saved.pageEnd,
        sectionTitle: saved.sectionTitle,
        source: "manual"
      };
      setResolved(nextResolved);
      setEditing(false);
      setMessage("Verknüpfung gespeichert.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Die Verknüpfung konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  if (!resolved && !candidates.length) return null;

  return (
    <section className={styles.summary} aria-label="Zusammenfassung zur Vorlesung">
      <div className={styles.document}>
        {resolved && (
          <button type="button" className={styles.open} onClick={openLinkedSummary} disabled={busy}>
            <AtlasIcon name="book" size={20} />
            <span>
              {resolved.exact ? "Zusammenfassung · " + pageRangeLabel(resolved) : "Zusammenfassung öffnen"}
              {resolved.exact && resolved.sectionTitle && resolved.sectionTitle !== assessment.title && (
                <small>{resolved.sectionTitle}</small>
              )}
            </span>
          </button>
        )}
        {canEdit && (
          <button type="button" aria-expanded={editing} className={styles.edit}
            onClick={() => setEditing((value) => !value)}>
            {editing ? "Schliessen" : resolved?.exact ? "Bearbeiten" : "Seite festlegen"}
          </button>
        )}
      </div>

      {canEdit && editing && (
        <div className="summary-link-editor">
          <div className="summary-link-summary-list" role="listbox" aria-label="Zusammenfassung auswählen">
            {candidates.slice(0, 8).map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === selectedSummaryId ? "is-selected" : ""}
                onClick={() => {
                  if (item.id !== selectedSummaryId) {
                    setSelectedSummaryId(item.id);
                    setPageStart("");
                    setPageEnd("");
                    setSectionTitle(assessment.title);
                  }
                }}
              >
                <span>{item.blockTitle} · {semesterTitle(item.semester)}</span>
                <strong>{item.title}</strong>
              </button>
            ))}
          </div>

          <div className="summary-link-fields">
            <label>
              <span>Startseite</span>
              <input
                inputMode="numeric"
                min="1"
                type="number"
                value={pageStart}
                onChange={(event) => setPageStart(event.target.value)}
                placeholder="z. B. 42"
              />
            </label>
            <label>
              <span>Bis Seite</span>
              <input
                inputMode="numeric"
                min="1"
                type="number"
                value={pageEnd}
                onChange={(event) => setPageEnd(event.target.value)}
                placeholder="optional"
              />
            </label>
            <label>
              <span>Abschnitt</span>
              <input
                type="text"
                value={sectionTitle}
                onChange={(event) => setSectionTitle(event.target.value)}
                placeholder={assessment.title}
              />
            </label>
            <button type="button" className="summary-link-save" onClick={saveLink} disabled={busy}>
              Speichern
            </button>
          </div>
        </div>
      )}

      {message && <p role="status" className="summary-link-message">{message}</p>}
    </section>
  );
}

export function SummaryLinkButton({ assessment }: Props) {
  const [resolved, setResolved] = useState<ResolvedSummaryLink | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void resolveSummaryLink(assessment)
      .then((next) => {
        if (active) setResolved(next);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [assessment]);

  if (!resolved) return null;

  return (
    <button
      type="button"
      className="summary-link-quiz-button"
      title={`${resolved.summary.title} · ${semesterTitle(resolved.summary.semester)}`}
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void openSummaryDownload(resolved.summary, { page: resolved.pageStart })
          .finally(() => setBusy(false));
      }}
    >
      <AtlasIcon name="book" />
      <span>{resolved.exact ? pageRangeLabel(resolved) : "Stoff"}</span>
    </button>
  );
}
