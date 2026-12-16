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
  const [error, setError] = useState("");
  const accent = blockColor(block.canonicalBlockId || block.title);
  const fileType = file.fileName.match(/\.([^.]+)$/)?.[1].toUpperCase() || "Datei";
  const sizeAndVersion = [formatFileSize(file.fileSize), file.version].filter(Boolean).join(" · ");
  const dateAndOwner = [
    formatUploadDate(file.uploadDate),
    showCopyright && `© ${file.copyrightOwner}`
  ].filter(Boolean).join(" · ");

  async function download() {
    setError("");
    setProgress(0);
    try {
      await triggerSummaryDownload(file, (fraction) => setProgress(Math.round(fraction * 100)), "library");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Download nicht verfügbar.");
    } finally {
      setProgress(null);
    }
  }

  return (
    <article className="catalog-card catalog-card--download" style={{ "--catalog-accent": accent } as CSSProperties}>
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
          disabled={progress !== null}
          onClick={() => void download()}
          title={file.fileName}
          type="button"
        >
          {progress === null ? "Laden" : `Lädt … ${progress} %`}
          <AtlasIcon name="download" size={14} />
        </button>
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
    </article>
  );
}
