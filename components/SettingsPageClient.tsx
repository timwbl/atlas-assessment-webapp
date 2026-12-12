"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AtlasIcon } from "./AtlasIcon";
import { AtlasDropdown } from "./ui/AtlasDropdown";
import {
  cloudSyncAvailable,
  getCurrentProfile,
  getCurrentUser,
  updateCurrentProfileName,
  type CloudProfile
} from "@/lib/cloudProgress";
import { AUTH_SESSION_CHANGED_EVENT, type CloudUser } from "@/lib/supabaseClient";
import {
  STUDY_YEARS,
  examsForSemester,
  examLabel,
  semesterConfig,
  semesterHeading,
  semestersForStudyYear,
  type ExamId,
  type StudySemester,
  type StudyYear,
  type UserStudySettings
} from "@/lib/studyProgram";
import { useUserStudyContext } from "./study/UserStudyProvider";
import styles from "./SettingsPageClient.module.css";

const NAME_KEY = "atlas-user-display-name";
const PROFILE_NAME_CHANGED_EVENT = "atlas-profile-name-changed";

export function SettingsPageClient({ showSemesterAccess = false }: { showSemesterAccess?: boolean }) {
  const { settings, updateSettings, isAdmin } = useUserStudyContext();
  const [user, setUser] = useState<CloudUser | null>(null);
  const [profile, setProfile] = useState<CloudProfile | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [draftName, setDraftName] = useState("");
  const [{ editingProfile, pointerEntry }, setProfileEditor] = useState({
    editingProfile: false,
    pointerEntry: false
  });
  const [draftSettings, setDraftSettings] = useState<UserStudySettings>(settings);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const profileEditButtonRef = useRef<HTMLButtonElement>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDisplayName(window.localStorage.getItem(NAME_KEY) || "");
    void refreshProfile();

    function onSessionChange() {
      void refreshProfile();
    }

    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, onSessionChange);
    return () => window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, onSessionChange);
  }, []);

  useEffect(() => {
    if (!editingProfile) setDraftSettings(settings);
  }, [editingProfile, settings]);

  useEffect(() => {
    if (editingProfile) nameInputRef.current?.focus({ preventScroll: true });
  }, [editingProfile]);

  async function refreshProfile() {
    if (!cloudSyncAvailable()) return;
    const currentUser = await getCurrentUser().catch(() => null);
    setUser(currentUser);
    if (!currentUser) {
      setProfile(null);
      return;
    }
    const currentProfile = await getCurrentProfile(currentUser).catch(() => null);
    setProfile(currentProfile);
    const cloudName = currentProfile?.display_name?.trim();
    if (cloudName) {
      setDisplayName(cloudName);
      setDraftName(cloudName);
      window.localStorage.setItem(NAME_KEY, cloudName);
    }
  }

  async function saveProfileChanges(pointerActivation = false) {
    const nextName = draftName.trim() || resolvedName;

    setBusy(true);
    setStatus("");
    try {
      setDisplayName(nextName);
      window.localStorage.setItem(NAME_KEY, nextName);
      window.dispatchEvent(new CustomEvent(PROFILE_NAME_CHANGED_EVENT, { detail: nextName }));
      if (user && cloudSyncAvailable()) {
        const updated = await updateCurrentProfileName(nextName);
        setProfile(updated);
      }
      updateSettings(draftSettings);
      closeEditor(pointerActivation);
      setStatus("Änderungen gespeichert.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Änderungen konnten nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  function openEditor(pointerActivation: boolean) {
    setDraftName(resolvedName);
    setDraftSettings(settings);
    setProfileEditor({ editingProfile: true, pointerEntry: pointerActivation });
    setStatus("");
  }

  function closeEditor(pointerActivation: boolean) {
    setProfileEditor({ editingProfile: false, pointerEntry: pointerActivation });
    profileEditButtonRef.current?.focus({ preventScroll: true });
  }

  function setYear(studyYear: StudyYear | null) {
    setDraftSettings({
      ...draftSettings,
      studyYear,
      semester: null,
      examPreparation: { mode: "semester", selectedExams: [] }
    });
  }

  function setSemester(semester: StudySemester) {
    const studyYear = draftSettings.studyYear || "year1";
    setDraftSettings({
      ...draftSettings,
      studyYear,
      semester,
      examPreparation: {
        mode: "semester",
        selectedExams: examsForSemester(semester, studyYear)
      }
    });
  }

  function setExam(exam: ExamId | "all") {
    if (!draftSettings.semester) return;
    setDraftSettings({
      ...draftSettings,
      examPreparation: exam === "all"
        ? { mode: "semester", selectedExams: examsForSemester(draftSettings.semester, draftSettings.studyYear) }
        : { mode: "singleExam", selectedExams: [exam] }
    });
  }

  const resolvedName = profile?.display_name?.trim() || displayName.trim() || "Gastprofil";
  const initials = resolvedName
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const email = user?.email || "Fortschritt lokal auf diesem Gerät";
  const activeSemester = semesterConfig(settings.semester, settings.studyYear);
  const draftSemester = semesterConfig(draftSettings.semester, draftSettings.studyYear);
  const selectedExam = draftSettings.examPreparation.mode === "singleExam"
    ? draftSettings.examPreparation.selectedExams[0]
    : "all";
  const activeExamLabel = settings.semester
    ? settings.examPreparation.mode === "singleExam"
      ? examLabel(settings.examPreparation.selectedExams[0])
      : `Alle (${examsForSemester(settings.semester, settings.studyYear).map(examLabel).join(", ")})`
    : "Nicht festgelegt";

  return (
    <main className="shell settings-page-shell">
      <section className="settings-page-hero">
        <div>
          <p className="eyebrow">Profileinstellungen</p>
          <h1>Mein Profil</h1>
          <p>Persönliche Angaben, Lernphase und ATLAS-Präferenzen.</p>
          {showSemesterAccess && <Link href="/abo">Semesterzugang</Link>}
        </div>
      </section>

      <section className="settings-profile-card" aria-label="Profil">
        <div className="settings-profile-avatar">{initials || "A"}</div>
        <div className="settings-profile-copy">
          <strong>{resolvedName}</strong>
          <span>{email}</span>
          <small>{isAdmin ? "ADMIN · Alle Studienjahre" : semesterHeading(settings)}</small>
        </div>
        <button
          className="btn-secondary settings-profile-edit"
          onClick={(event) => {
            if (editingProfile) {
              closeEditor(event.detail > 0);
              setStatus("");
              return;
            }
            openEditor(event.detail > 0);
          }}
          ref={profileEditButtonRef}
          type="button"
        >
          <AtlasIcon name="pencil" />
          {editingProfile ? "Schliessen" : "Bearbeiten"}
        </button>
        {status && <p className="settings-status" role="status">{status}</p>}
      </section>

      <section className="settings-page-card" aria-label="Lernprofil">
        <div className="settings-section-head">
          <div>
            <h2>Lernprofil</h2>
            <p>{isAdmin ? "Dein Admin-Profil zeigt alle verfügbaren Studienjahre, Fachsemester und Prüfungen." : "ATLAS filtert Übungen, Fortschritt und Lernphase anhand dieser Auswahl."}</p>
          </div>
        </div>
        {!editingProfile ? (
          <div
            className={`settings-summary-list ${styles.profileContent}`}
            data-pointer-entry={pointerEntry || undefined}
            key="profile-summary"
          >
            <div className="settings-summary-row">
              <span>Studienjahr</span>
              <strong>{isAdmin ? "Alle Studienjahre" : STUDY_YEARS.find((year) => year.id === settings.studyYear)?.label || "Nicht festgelegt"}</strong>
            </div>
            <div className="settings-summary-row">
              <span>Fachsemester / Lernphase</span>
              <strong>{isAdmin ? "Alle Fachsemester" : activeSemester ? `${activeSemester.label} · ${activeSemester.shortLabel}` : "Nicht festgelegt"}</strong>
            </div>
            <div className="settings-summary-row">
              <span>Prüfungsvorbereitung</span>
              <strong>{isAdmin ? "Alle Prüfungen" : activeExamLabel}</strong>
            </div>
          </div>
        ) : (
          <div
            aria-label="Lernprofil bearbeiten"
            className={`settings-edit-submenu ${styles.profileContent}`}
            data-pointer-entry={pointerEntry || undefined}
            key="profile-editor"
          >
            <div className="settings-submenu-head">
              <h3>Profil bearbeiten</h3>
              <p>{isAdmin ? "Ändere hier deinen Profilnamen. Als Admin kannst du jederzeit alle Inhalte sehen." : "Ändere hier Name, Studienjahr, Fachsemester und Prüfungsfilter."}</p>
            </div>

            <label className="settings-edit-field">
              <span>Profilname</span>
              <input
                className="input"
                ref={nameInputRef}
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void saveProfileChanges();
                }}
                placeholder="Vorname Nachname"
              />
            </label>

            {isAdmin ? (
              <div className="study-placeholder">
                <strong>ADMIN · Alle Studienjahre</strong>
                <span>Fachsemester und Prüfungen lassen sich direkt in den Inhaltsbereichen auswählen.</span>
              </div>
            ) : (
              <>
            <label className="settings-edit-field">
              <span>Studienjahr</span>
              <AtlasDropdown
                ariaLabel="Studienjahr auswählen"
                value={draftSettings.studyYear || ""}
                onChange={(value) => setYear((value || null) as StudyYear | null)}
                options={[
                  { value: "", label: "Noch nicht festgelegt" },
                  ...STUDY_YEARS.map((year) => ({
                    value: year.id,
                    label: `${year.label}${year.available ? "" : " · Inhalte folgen"}`
                  }))
                ]}
              />
            </label>

            {draftSettings.studyYear && semestersForStudyYear(draftSettings.studyYear).length > 0 && (
              <>
                <div className="settings-edit-field">
                  <span>Fachsemester / Lernphase</span>
                  <div className="settings-option-list">
                    {semestersForStudyYear(draftSettings.studyYear).map((value) => {
                      const config = semesterConfig(value, draftSettings.studyYear);
                      const active = draftSettings.semester === value;
                      return (
                        <button
                          className={active ? "settings-option-row is-selected" : "settings-option-row"}
                          key={value}
                          onClick={() => setSemester(value)}
                          type="button"
                        >
                          <span>
                            <strong>{config?.label}</strong>
                            <small>{config?.shortLabel}</small>
                          </span>
                          <em>{active ? "Ausgewählt" : "Wählen"}</em>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {draftSemester && (
                  <div className="settings-edit-field">
                    <span>Prüfungsvorbereitung</span>
                    <div className="settings-option-list settings-option-list--compact">
                      <button
                        className={selectedExam === "all" ? "settings-option-row is-selected" : "settings-option-row"}
                        onClick={() => setExam("all")}
                        type="button"
                      >
                        <span>
                          <strong>Alle Prüfungen</strong>
                          <small>{draftSemester.defaultExamGroup.map(examLabel).join(", ")}</small>
                        </span>
                        <em>{selectedExam === "all" ? "Ausgewählt" : "Wählen"}</em>
                      </button>
                      {draftSemester.defaultExamGroup.map((exam) => (
                        <button
                          className={selectedExam === exam ? "settings-option-row is-selected" : "settings-option-row"}
                          key={exam}
                          onClick={() => setExam(exam)}
                        type="button"
                      >
                        <span>
                            <strong>{examLabel(exam)}</strong>
                            <small>Nur Inhalte dieser Prüfung anzeigen</small>
                          </span>
                        <em>{selectedExam === exam ? "Ausgewählt" : "Wählen"}</em>
                      </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

              </>
            )}

            <div className="settings-edit-actions">
              <button className="btn-secondary" disabled={busy} onClick={(event) => closeEditor(event.detail > 0)} type="button">
                Abbrechen
              </button>
              <button className="btn-primary" disabled={busy} onClick={(event) => void saveProfileChanges(event.detail > 0)} type="button">
                {busy ? "Speichert..." : "Änderungen speichern"}
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
