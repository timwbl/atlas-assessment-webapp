"use client";

import { Pending, ActionLabel } from "@/components/ui/Pending";
import {AssetVersions} from "./admin/editorial/Operations";
import {memory,remember} from "./admin/editorial/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AtlasIcon } from "./AtlasIcon";
import { AtlasDropdown } from "./ui/AtlasDropdown";
import {
  altfragenDocumentBlockIds,
  altfragenDocumentBlocksForSemester,
  canUseSummaryStorage,
  COPYRIGHT_OWNER,
  createAltfragenBlockAssignment,
  deleteSummaryDownload,
  DOWNLOAD_SEMESTERS,
  fileToDataUrl,
  formatFileSize,
  formatUploadDate,
  loadAltfragenDocuments,
  loadSummaryDownloadFile,
  MAX_SUMMARY_FILE_SIZE,
  saveAltfragenDocument,
  semesterTitle,
  storageModeLabel,
  SUMMARY_DOWNLOADS_CHANGED_EVENT,
  triggerSummaryDownload,
  uploadSummaryFileToStorage,
  validateSummaryFile,
  type AltfragenDocument,
  type SemesterId
} from "@/lib/summaryDownloads";

type Draft = {
  title: string;
  semester: SemesterId;
  blockIds: string[];
  description: string;
  version: string;
  file: File | null;
};

function emptyDraft(): Draft {
  const semester: SemesterId = "HS2025";
  return {
    title: "",
    semester,
    blockIds: [],
    description: "",
    version: "",
    file: null
  };
}

export function AdminAltfragenDocumentsManager() {
  const [documents, setDocuments] = useState<AltfragenDocument[]>([]);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft());
  const [editing, setEditing] = useState<AltfragenDocument | null>(null);
  const [query, setQuery] = useState("");
  const [order,sort]=useState("recent");
  const [focus,choose]=useState(()=>memory("download",{id:""}).id);
  useEffect(()=>{remember("download",null)},[]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    window.addEventListener(SUMMARY_DOWNLOADS_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SUMMARY_DOWNLOADS_CHANGED_EVENT, onChange);
  }, []);

  const blockOptions = useMemo(
    () => altfragenDocumentBlocksForSemester(draft.semester),
    [draft.semester]
  );
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const sorted=[...documents].sort((a,b)=>order==="recent"?Date.parse(b.updatedAt)-Date.parse(a.updatedAt):order==="title"?a.title.localeCompare(b.title,"de"):b.version.localeCompare(a.version,"de",{numeric:true}));
    if(focus)return sorted.filter(item=>item.id===focus);
    if (!needle) return sorted;
    return sorted.filter((item) => [
      item.title,
      item.fileName,
      item.blockTitle,
      item.description,
      semesterTitle(item.semester)
    ].join(" ").toLowerCase().includes(needle));
  }, [documents, query,focus,order]);

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      setDocuments(await loadAltfragenDocuments(true));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Altfragen-Dokumente konnten nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }

  function resetForm() {
    setDraft(emptyDraft());
    setEditing(null);
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function edit(item: AltfragenDocument) {
    setEditing(item);
    setDraft({
      title: item.title,
      semester: item.semester,
      blockIds: altfragenDocumentBlockIds(item),
      description: item.description,
      version: item.version,
      file: null
    });
    setError("");
    setMessage("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function save() {
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const title = draft.title.trim();
      if (!title) throw new Error("Bitte gib einen Titel ein.");
      const blockAssignment = createAltfragenBlockAssignment(draft.blockIds);
      if (!editing && !draft.file) throw new Error("Bitte wähle eine Datei aus.");

      const id = editing?.id || crypto.randomUUID();
      let fileData = editing?.fileData;
      let filePath = editing?.filePath;
      let downloadUrl = editing?.downloadUrl;
      let fileName = editing?.fileName || "";
      let fileType = editing?.fileType || "";
      let fileSize = editing?.fileSize || 0;

      if (draft.file) {
        const validationError = validateSummaryFile(draft.file);
        if (validationError) throw new Error(validationError);
        fileName = draft.file.name;
        fileType = draft.file.type || "application/octet-stream";
        fileSize = draft.file.size;
        if (await canUseSummaryStorage()) {
          const uploaded = await uploadSummaryFileToStorage(draft.file, id);
          filePath = uploaded.filePath;
          downloadUrl = uploaded.downloadUrl;
          fileData = undefined;
        } else {
          fileData = await fileToDataUrl(draft.file);
          filePath = undefined;
          downloadUrl = undefined;
        }
      } else if (editing && !fileData) {
        const complete = await loadSummaryDownloadFile(editing.id);
        fileData = complete?.fileData;
        filePath = complete?.filePath;
        downloadUrl = complete?.downloadUrl;
      }

      if (!fileData && !filePath && !downloadUrl) {
        throw new Error("Die bestehende Datei konnte nicht geladen werden. Bitte lade sie erneut hoch.");
      }

      const now = new Date().toISOString();
      await saveAltfragenDocument({
        id,
        title,
        semester: draft.semester,
        blockId: blockAssignment.blockId,
        blockTitle: blockAssignment.blockTitle,
        blockIds: blockAssignment.blockIds,
        description: draft.description.trim(),
        version: draft.version.trim(),
        fileName,
        fileType,
        fileSize,
        uploadDate: editing?.uploadDate || now,
        copyrightOwner: COPYRIGHT_OWNER,
        fileData,
        filePath,
        downloadUrl,
        createdAt: editing?.createdAt || now,
        updatedAt: now
      });

      await refresh();
      resetForm();
      setMessage("Altfragen-Dokument gespeichert und dem geschützten Bereich zugeordnet.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Speichern fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(item: AltfragenDocument) {
    if (!confirm(`"${item.title}" wirklich löschen?`)) return;
    setError("");
    try {
      await deleteSummaryDownload(item.id);
      setDocuments((current) => current.filter((document) => document.id !== item.id));
      if (editing?.id === item.id) resetForm();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Datei konnte nicht gelöscht werden.");
    }
  }

  return (
    <section className="card admin-panel">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="eyebrow">Geschützte Downloads</div>
          <h2 className="mt-1 text-2xl font-black">Altfragen-Dokumente verwalten</h2>
          <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
            Noch nicht digitalisierte Altfragen als Dokument bereitstellen. Speicher: {storageModeLabel()}
          </p>
        </div>
        <a className="btn-secondary inline-flex items-center" href="/altfragen">Altfragen öffnen</a>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div className="rounded-[22px] border border-[var(--line)] bg-[var(--surface-strong)] p-4">
          <h3 className="font-black">{editing ? "Dokument bearbeiten" : "Neues Altfragen-Dokument"}</h3>
          <div className="mt-4 grid gap-3">
            <label>
              <span className="eyebrow">Titel</span>
              <input className="input mt-2" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
            </label>
            <div className="grid gap-3">
              <label className="max-w-sm">
                <span className="eyebrow">Semester</span>
                <AtlasDropdown
                  className="mt-2"
                  ariaLabel="Semester auswählen"
                  value={draft.semester}
                  onChange={(semester) => {
                    setDraft({
                      ...draft,
                      semester,
                      blockIds: []
                    });
                  }}
                  options={DOWNLOAD_SEMESTERS.map((item) => ({ value: item.id, label: item.title }))}
                />
              </label>
              <fieldset>
                <legend className="eyebrow">Blöcke</legend>
                <p className="mt-2 text-sm text-[var(--muted)]">
                  Wähle alle Blöcke aus, zu denen dieses Dokument gehört.
                </p>
                <div className="altfragen-block-checks mt-3">
                  {blockOptions.map((block) => {
                    const checked = draft.blockIds.includes(block.id);
                    return (
                      <label className={checked ? "is-selected" : ""} key={block.id}>
                        <input
                          checked={checked}
                          onChange={() => setDraft({
                            ...draft,
                            blockIds: checked
                              ? draft.blockIds.filter((id) => id !== block.id)
                              : [...draft.blockIds, block.id]
                          })}
                          type="checkbox"
                        />
                        <span aria-hidden="true" className="atlas-checkbox-mark">
                          <AtlasIcon name="check" size={14} />
                        </span>
                        <span>{block.title}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </div>
            <label>
              <span className="eyebrow">Beschreibung optional</span>
              <textarea className="input mt-2 min-h-24 py-3" value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
            </label>
            <label>
              <span className="eyebrow">Version / Jahr optional</span>
              <input className="input mt-2" placeholder="z. B. FS 2024" value={draft.version} onChange={(event) => setDraft({ ...draft, version: event.target.value })} />
            </label>
            <label>
              <span className="eyebrow">Datei {editing ? "optional ersetzen" : "hochladen"}</span>
              <input
                ref={fileInputRef}
                className="input mt-2 py-2"
                type="file"
                accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.zip"
                onChange={(event) => setDraft({ ...draft, file: event.target.files?.[0] || null })}
              />
              <span className="mt-2 block text-xs text-[var(--muted)]">
                Maximal {formatFileSize(MAX_SUMMARY_FILE_SIZE)}. Sichtbar nur nach Altfragen-Freigabe.
              </span>
            </label>

            {error && <p className="rounded-2xl border border-red-300 bg-red-500/10 p-3 text-sm text-red-600">{error}</p>}
            {message && <p className="rounded-2xl border border-green-300 bg-green-500/10 p-3 text-sm text-green-700">{message}</p>}

            <div className="grid gap-2 md:grid-cols-2">
              <button aria-busy={saving} className="btn-primary" disabled={saving} onClick={() => void save()} type="button">
                <ActionLabel busy={saving}>{editing ? "Änderungen speichern" : "Dokument speichern"}</ActionLabel>
              </button>
              <button className="btn-secondary" onClick={resetForm} type="button">Reset</button>
            </div>
          </div>
        </div>

        <div className="rounded-[22px] border border-[var(--line)] bg-[var(--surface-strong)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-black">Hochgeladene Altfragen-Dokumente</h3>
            <span className="pill">{documents.length}</span>
          </div>
          <input
            className="input mt-3"
            type="search"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Titel, Datei oder Block suchen"
          />

          <div className="mt-3 flex flex-wrap gap-2"><select aria-label="Sortierung" className="input" value={order} onChange={e=>sort(e.target.value)}><option value="recent">Zuletzt geändert</option><option value="title">Titel</option><option value="version">Version</option></select>
           {focus&&<button className="learn-link" onClick={()=>choose("")}>Alle Dateien zeigen</button>}</div>
          <div className="mt-4 grid max-h-[620px] gap-3 overflow-y-auto pr-1">
            {loading ? (
              <Pending label="Dokumente laden" shape="list"/>
            ) : filtered.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--line)] p-4 text-sm text-[var(--muted)]">
                {documents.length ? "Keine passenden Dokumente gefunden." : "Noch keine Altfragen-Dokumente hochgeladen."}
              </div>
            ) : (
              filtered.map((item) => (
                <article className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4" key={item.id}>
                  <div className="eyebrow">{semesterTitle(item.semester)} · {item.blockTitle}</div>
                  <h4 className="mt-1 font-black leading-tight">{item.title}</h4>
                  <p className="mt-2 text-sm text-[var(--muted)]">
                    {item.fileName} · {formatFileSize(item.fileSize)} · {formatUploadDate(item.uploadDate)}
                  </p>
                  <p className="mt-1 text-sm">Version {item.version||"–"} · {item.filePath?"Speicherpfad hinterlegt":item.downloadUrl?"Verweis hinterlegt":"Datei beim Abruf prüfen"}</p>
                  <AssetVersions id={item.id} area="download" audience={"Altfragen · persönliche Freigabe"} refresh={refresh}/>
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    <button className="btn-secondary" onClick={() => edit(item)} type="button">Bearbeiten</button>
                    <button className="btn-secondary" onClick={() => void triggerSummaryDownload(item)} type="button">Testdownload</button>
                    <button className="btn-danger" onClick={() => void remove(item)} type="button">Löschen</button>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
