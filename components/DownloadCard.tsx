"use client";

import { useState } from "react";
import {
  formatFileSize,
  formatUploadDate,
  triggerSummaryDownload,
  type SummaryBlock,
  type SummaryDownload
} from "@/lib/summaryDownloads";
import { AtlasIcon } from "./AtlasIcon";
import styles from "./StudyFiles.module.css";

type Props = {
  file: SummaryDownload;
  block: SummaryBlock;
  anki: boolean;
  showCopyright?: boolean;
};

export function DownloadCard({ file, block, anki, showCopyright = false }: Props) {
  const [progress, setProgress] = useState<number | null>(null);
  const [delivered,setDelivered]=useState(false);
  const [error, setError] = useState("");
  const fileType = file.fileName.match(/\.([^.]+)$/)?.[1].toUpperCase() || "Datei";
  const sizeAndVersion = [formatFileSize(file.fileSize), file.version].filter(Boolean).join(" · ");
  const dateAndOwner = [
    formatUploadDate(file.uploadDate),
    showCopyright && `© ${file.copyrightOwner}`
  ].filter(Boolean).join(" · ");

  async function download() {
    if (progress!==null) return;
    setDelivered(false);
    setError("");
    setProgress(0);
    try {
      await triggerSummaryDownload(file, (fraction) => setProgress(Math.round(fraction * 100)), "library");
      setDelivered(true);
    } catch (cause) {
      setError(cause instanceof TypeError ? "Verbindung unterbrochen. Prüfe das Netz und lade die Datei erneut." : cause instanceof Error ? cause.message : "Download nicht verfügbar. Bitte versuche es erneut.");
    } finally {
      setProgress(null);
    }
  }

  return (
    <article className={styles.file}>
      <AtlasIcon name={anki ? "layers" : "fileText"}/>
      <div>
        <strong>{file.title}</strong>
        {file.description && file.description!==block.subtitle && <p>{file.description}</p>}
        <small>{[fileType,sizeAndVersion,dateAndOwner].filter(Boolean).join(" · ")}</small>
      </div>
      <button
          aria-label={`${file.title} herunterladen`}
          className={styles.action}
          aria-busy={progress !== null}
          disabled={progress !== null}
          onClick={() => void download()}
          title={file.fileName}
          type="button"
        >
          {progress === null ? error?"Erneut laden":"Laden" : `${progress} %`}
          <AtlasIcon name="download" size={14} />
      </button>
      {progress!==null && <progress className="w-full" value={progress} max={100} aria-label={file.title+" herunterladen"}/>}
      {delivered&&<p role="status" className="text-sm">Datei vollständig geladen und an den Browser übergeben.</p>}
      {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
    </article>
  );
}
