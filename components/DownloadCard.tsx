"use client";

import { useState, type CSSProperties } from "react";
import { blockColor } from "@/lib/blockColors";
import {
  formatFileSize,
  formatUploadDate,
  triggerSummaryDownload,
  type SummaryBlock,
  type SummaryDownload
} from "@/lib/summaryDownloads";
import { AtlasIcon, type AtlasIconName } from "./AtlasIcon";
import { CatalogCardHeader } from "./ui/CatalogCardHeader";

type Props = {
  file: SummaryDownload;
  block: SummaryBlock;
  icon: AtlasIconName;
  showCopyright?: boolean;
};

export function DownloadCard({ file, block, icon, showCopyright = false }: Props) {
  const [progress, setProgress] = useState<number | null>(null);
  const [delivered,setDelivered]=useState(false);
  const [error, setError] = useState("");
  const accent = blockColor(block.canonicalBlockId || block.title);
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
    <article className="catalog-card catalog-card--download" data-semester={block.semester} style={{ "--catalog-accent": accent } as CSSProperties}>
      <CatalogCardHeader
        badge={fileType}
        description={file.description || block.subtitle}
        icon={icon}
        label={block.title}
        title={file.title}
      />
      <div className="catalog-card-footer">
        <div className="catalog-card-file-meta">
          <span>{sizeAndVersion}</span>
          <span>{dateAndOwner}</span>
        </div>
        <button
          aria-label={`${file.title} herunterladen`}
          className="catalog-card-action catalog-card-download"
          aria-busy={progress !== null}
          disabled={progress !== null}
          onClick={() => void download()}
          title={file.fileName}
          type="button"
        >
          {progress === null ? error?"Erneut laden":"Laden" : `${progress} %`}
          <AtlasIcon name="download" size={14} />
        </button>
      </div>
      {progress!==null && <progress className="w-full" value={progress} max={100} aria-label={file.title+" herunterladen"}/>}
      {delivered&&<p role="status" className="text-sm">Datei vollständig geladen und an den Browser übergeben.</p>}
      {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
    </article>
  );
}
