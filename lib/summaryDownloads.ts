"use client";

import { getCurrentProfile } from "./cloudProgress";
import { ensureSession, getStoredSession, getSupabaseConfig, isSupabaseConfigured, publicStorageUrl, restRequest, storageRequest } from "./supabaseClient";

export type SemesterId = "HS2025" | "FS2026" | "HS2026" | "FS2027";

export type SummaryBlock = {
  id: string;
  semester: SemesterId;
  title: string;
  subtitle?: string;
  canonicalBlockId?: string;
  order: number;
  matchTerms?: string[];
  assessmentOnly?: boolean;
};

export type SummaryDownload = {
  id: string;
  title: string;
  semester: SemesterId;
  blockId: string;
  blockTitle: string;
  description: string;
  version: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  uploadDate: string;
  copyrightOwner: "Tim Weibel";
  fileData?: string;
  filePath?: string;
  downloadUrl?: string;
  createdAt: string;
  updatedAt: string;
};

export type AltfragenDocument = SummaryDownload & {
  blockIds?: string[];
};

type SummaryDownloadRow = {
  id: string;
  title: string;
  semester: SemesterId;
  block_id: string;
  block_title: string;
  description: string | null;
  version: string | null;
  file_name: string;
  file_type: string;
  file_size: number;
  upload_date: string;
  copyright_owner: "Tim Weibel";
  file_data?: string | null;
  file_path?: string | null;
  download_url?: string | null;
  created_at: string;
  updated_at: string;
};

export const SUMMARY_DOWNLOADS_CHANGED_EVENT = "atlas-summary-downloads-changed";
export const COPYRIGHT_OWNER = "Tim Weibel" as const;
export const MAX_SUMMARY_FILE_SIZE = 300 * 1024 * 1024;

const STORAGE_BUCKET = "summary-downloads";
const STORAGE_KEY = "atlas-summary-downloads-v1";
const ALTFRAGEN_DOCUMENT_PREFIX = "altfragen-";
const ALTFRAGEN_BLOCK_SEPARATOR = "::";
const STORAGE_CHUNK_SIZE = 4 * 1024 * 1024;
const CHUNK_MANIFEST_PREFIX = "atlas-chunks-v1:";
const ALLOWED_EXTENSIONS = new Set(["pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "txt", "md", "zip"]);
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/markdown",
  "application/zip",
  "application/x-zip-compressed"
]);

type ChunkManifest = {
  kind: "chunks";
  parts: string[];
  fileName: string;
  fileType: string;
  fileSize: number;
};

export const DOWNLOAD_SEMESTERS: Array<{ id: SemesterId; title: string; order: number }> = [
  { id: "HS2025", title: "1. Fachsemester", order: 1 },
  { id: "FS2026", title: "2. Fachsemester", order: 2 },
  { id: "HS2026", title: "3. Fachsemester", order: 3 },
  { id: "FS2027", title: "4. Fachsemester", order: 4 }
];

const SUMMARY_BLOCK_CONFIG: Record<SemesterId, Array<Omit<SummaryBlock, "semester">>> = {
  HS2025: [1, 2, 3, 4].map((blockNumber, index) => ({
    id: `HS2025-block-${blockNumber}`,
    title: `Block ${blockNumber}`,
    order: index + 1
  })),
  FS2026: [
    ...[5, 6, 7, 8, 9].map((blockNumber, index) => ({
      id: `FS2026-block-${blockNumber}`,
      title: `Block ${blockNumber}`,
      order: index + 1
    })),
    {
      id: "FS2026-altfragen",
      title: "Altfragen",
      order: 6,
      assessmentOnly: true,
      matchTerms: ["altfragen", "altfrage", "alte fragen"]
    }
  ],
  HS2026: [
    {
      id: "HS2026-block-1",
      title: "Block 1",
      subtitle: "Herz-Kreislauf, Gastransport, Atmung",
      canonicalBlockId: "j2-block1",
      order: 1,
      matchTerms: ["j2 block 1", "herz kreislauf", "gastransport", "atmung"]
    },
    {
      id: "HS2026-block-2",
      title: "Block 2",
      subtitle: "Verdauung, Metabolismus",
      canonicalBlockId: "j2-block2",
      order: 2,
      matchTerms: ["j2 block 2", "verdauung", "metabolismus"]
    },
    {
      id: "HS2026-block-3",
      title: "Block 3",
      subtitle: "Niere, Wasser- und Elektrolythaushalt, Säure-Basen-Haushalt",
      canonicalBlockId: "j2-block3",
      order: 3,
      matchTerms: ["j2 block 3", "niere", "elektrolyt", "saure basen", "säure basen"]
    }
  ],
  FS2027: [
    {
      id: "FS2027-block-4",
      title: "Block 4",
      subtitle: "Blut und Abwehr",
      canonicalBlockId: "j2-block4",
      order: 1,
      matchTerms: ["j2 block 4", "blut", "abwehr"]
    },
    {
      id: "FS2027-block-5",
      title: "Block 5",
      subtitle: "Endokrinologie, Reproduktionsorgane, Sexualität",
      canonicalBlockId: "j2-block5",
      order: 2,
      matchTerms: ["j2 block 5", "endokrinologie", "reproduktion", "sexualitat", "sexualität"]
    },
    {
      id: "FS2027-block-6",
      title: "Block 6",
      subtitle: "ZNS, Sinnesorgane, Verhalten",
      canonicalBlockId: "j2-block6",
      order: 3,
      matchTerms: ["j2 block 6", "zns", "sinnesorgane", "verhalten"]
    }
  ]
};

export const SUMMARY_BLOCKS: SummaryBlock[] = DOWNLOAD_SEMESTERS.flatMap((semester) => (
  SUMMARY_BLOCK_CONFIG[semester.id].map((block) => ({
    ...block,
    semester: semester.id
  }))
));

export function blocksForSemester(semester: SemesterId): SummaryBlock[] {
  return SUMMARY_BLOCKS
    .filter((block) => block.semester === semester)
    .sort((a, b) => a.order - b.order);
}

export function downloadBlocksForSemester(semester: SemesterId): SummaryBlock[] {
  return blocksForSemester(semester)
    .filter((block) => !block.assessmentOnly);
}

export function altfragenDocumentBlocksForSemester(semester: SemesterId): SummaryBlock[] {
  return downloadBlocksForSemester(semester).map((block) => ({
    ...block,
    id: `${ALTFRAGEN_DOCUMENT_PREFIX}${block.id}`
  }));
}

export function semesterTitle(semester: string): string {
  return DOWNLOAD_SEMESTERS.find((item) => item.id === semester)?.title || semester;
}

export function getSummaryBlock(blockId: string): SummaryBlock | null {
  return SUMMARY_BLOCKS.find((block) => block.id === blockId) || null;
}

export function getAltfragenDocumentBlock(blockId: string): SummaryBlock | null {
  for (const semester of DOWNLOAD_SEMESTERS) {
    const block = altfragenDocumentBlocksForSemester(semester.id)
      .find((candidate) => candidate.id === blockId);
    if (block) return block;
  }
  return null;
}

export function isAltfragenDocument(download: Pick<SummaryDownload, "blockId">): boolean {
  return altfragenDocumentBlockIds(download).length > 0;
}

export function altfragenDocumentBlockIds(
  download: Pick<SummaryDownload, "blockId"> & { blockIds?: string[] }
): string[] {
  const source = download.blockIds?.length
    ? download.blockIds
    : String(download.blockId || "").split(ALTFRAGEN_BLOCK_SEPARATOR);
  return [...new Set(source.filter((id) => id.startsWith(ALTFRAGEN_DOCUMENT_PREFIX)))];
}

export function altfragenDocumentBlocks(
  download: Pick<SummaryDownload, "blockId"> & { blockIds?: string[] }
): SummaryBlock[] {
  return altfragenDocumentBlockIds(download)
    .map(getAltfragenDocumentBlock)
    .filter((block): block is SummaryBlock => !!block)
    .sort((a, b) => a.order - b.order);
}

export function createAltfragenBlockAssignment(blockIds: string[]): {
  blockId: string;
  blockTitle: string;
  blockIds: string[];
} {
  const blocks = [...new Set(blockIds)]
    .map(getAltfragenDocumentBlock)
    .filter((block): block is SummaryBlock => !!block)
    .sort((a, b) => a.order - b.order);
  if (!blocks.length) throw new Error("Bitte wähle mindestens einen Block aus.");
  const semester = blocks[0].semester;
  if (blocks.some((block) => block.semester !== semester)) {
    throw new Error("Alle gewählten Blöcke müssen zum gleichen Semester gehören.");
  }
  const normalizedIds = blocks.map((block) => block.id);
  return {
    blockId: normalizedIds.join(ALTFRAGEN_BLOCK_SEPARATOR),
    blockTitle: blocks.map((block) => block.title).join(" · "),
    blockIds: normalizedIds
  };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function formatUploadDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function validateSummaryFile(file: File, kind: "document" | "anki" = "document"): string | null {
  if (!file) return "Bitte wähle eine Datei aus.";
  if (file.size > MAX_SUMMARY_FILE_SIZE) {
    return `Die Datei ist zu gross. Maximal erlaubt sind ${formatFileSize(MAX_SUMMARY_FILE_SIZE)}.`;
  }

  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  if (kind === "anki") {
    if (extension !== "apkg" || !file.size) return "Bitte wähle ein Anki-Paket (.apkg) mit Inhalt aus.";
    return null;
  }
  if (extension === "apkg") return "Anki-Pakete gehören in den Bereich Anki-Stapel.";
  if (!ALLOWED_EXTENSIONS.has(extension) && !ALLOWED_TYPES.has(file.type)) {
    return "Dieser Dateityp wird für Downloads nicht unterstützt.";
  }

  return null;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Datei konnte nicht gelesen werden."));
    reader.readAsDataURL(file);
  });
}

export async function loadSummaryDownloads(options?:boolean | {strict:boolean; blocks?:string[]}): Promise<SummaryDownload[]> {
  const ids = typeof options === "object" ? options.blocks : undefined;
  const blocks = ids && SUMMARY_BLOCKS.filter(block => ids.includes(block.id)).map(block=>block.id);
  if (blocks && !blocks.length) return [];
  const downloads = await loadAllDownloads(typeof options === "boolean" ? options : options?.strict,
    blocks ? "&block_id=in.("+blocks.map(encodeURIComponent).join(",")+")" : "&block_id=not.like.altfragen-*&file_name=not.ilike.*.apkg");
  return downloads.filter(item => !isAltfragenDocument(item) && !isAnkiPackage(item) && (!blocks || blocks.includes(item.blockId)));
}

function isAnkiPackage(download: Pick<SummaryDownload, "fileName">): boolean {
  return /\.apkg$/i.test(download.fileName);
}

export async function loadAnkiDownloads(): Promise<SummaryDownload[]> {
  const downloads = await loadCloudDownloads("&file_name=ilike.*.apkg&block_id=not.like.altfragen-*");
  return downloads.filter((item) => !isAltfragenDocument(item) && isAnkiPackage(item));
}

export async function loadAltfragenDocuments(options?:boolean | {strict:boolean}): Promise<AltfragenDocument[]> {
  const downloads = await loadAllDownloads(typeof options === "boolean" ? options : options?.strict,"&block_id=like.*altfragen-*");
  return downloads.filter(isAltfragenDocument);
}

async function loadCloudDownloads(filter = ""): Promise<SummaryDownload[]> {
  const rows = await restRequest<SummaryDownloadRow[]>(
    "summary_downloads?select=id,title,semester,block_id,block_title,description,version,file_name,file_type,file_size,upload_date,copyright_owner,file_path,download_url,created_at,updated_at&order=semester.asc,block_id.asc,created_at.desc" + filter, {signal:AbortSignal.timeout(20_000)}
  );
  return sortSummaryDownloads(rows.map(fromRow));
}

async function loadAllDownloads(strict=false, filter=""): Promise<SummaryDownload[]> {
  if (isSupabaseConfigured()) {
    try {
      return await loadCloudDownloads(filter);
    } catch (error) {
      // A failed access check must not look like an empty student library.
      // Existing editor callers retain the local fallback.
      if (strict) throw error;
      return readLocalDownloads();
    }
  }

  return sortSummaryDownloads(readLocalDownloads());
}

export async function loadSummaryDownloadFile(id: string): Promise<SummaryDownload | null> {
  if (isSupabaseConfigured()) {
    try {
      const rows = await restRequest<SummaryDownloadRow[]>(
        `summary_downloads?select=*&id=eq.${encodeURIComponent(id)}`
      );
      return rows[0] ? fromRow(rows[0]) : null;
    } catch {
      return readLocalDownloads().find((item) => item.id === id) || null;
    }
  }

  return readLocalDownloads().find((item) => item.id === id) || null;
}

export async function saveSummaryDownload(download: SummaryDownload): Promise<SummaryDownload> {
  const normalized = normalizeDownload(download);

  if (isSupabaseConfigured()) {
    const profile = await getCurrentProfile().catch(() => null);
    if (profile?.role === "admin") {
      const rows = await restRequest<SummaryDownloadRow[]>("summary_downloads?on_conflict=id&select=*", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify([toRow(normalized)])
      });
      notifyDownloadsChanged();
      return rows[0] ? fromRow(rows[0]) : normalized;
    }
  }

  if (isAnkiPackage(normalized)) throw new Error("Zum Veröffentlichen eines Anki-Stapels ist ein Supabase-Admin-Konto erforderlich.");
  const items = readLocalDownloads();
  const existingIndex = items.findIndex((item) => item.id === normalized.id);
  const next = existingIndex >= 0
    ? items.map((item, index) => index === existingIndex ? normalized : item)
    : [normalized, ...items];
  writeLocalDownloads(next);
  notifyDownloadsChanged();
  return normalized;
}

export async function saveAltfragenDocument(document: AltfragenDocument): Promise<AltfragenDocument> {
  if (!isAltfragenDocument(document)) {
    throw new Error("Altfragen-Dokumente benötigen eine gültige Altfragen-Blockzuordnung.");
  }
  return saveSummaryDownload(document);
}

export async function deleteSummaryDownload(id: string, cloudOnly = false): Promise<void> {
  if (isSupabaseConfigured()) {
    const profile = await getCurrentProfile().catch(() => null);
    if (profile?.role === "admin") {
      const existing = await loadSummaryDownloadFile(id).catch(() => null);
      await restRequest(`summary_downloads?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
      if (existing?.filePath) {
        await deleteSummaryStorageObject(existing.filePath).catch(() => undefined);
      }
      notifyDownloadsChanged();
      return;
    }
  }

  if (cloudOnly) throw new Error("Zum Entfernen eines veröffentlichten Stapels ist ein Supabase-Admin-Konto erforderlich.");
  writeLocalDownloads(readLocalDownloads().filter((item) => item.id !== id));
  notifyDownloadsChanged();
}

// Only the two user-facing libraries opt in. Previews and admin tests never send events.
async function recordLibraryDownload(file: SummaryDownload, account: string) {
  const body = JSON.stringify({
    event_key: crypto.randomUUID(), document_id: file.id,
    document_updated_at: file.updatedAt, received_bytes: file.fileSize
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    const session = await ensureSession();
    if (session?.user.id !== account) return;
    try {
      await restRequest("rpc/atlas_record_download", {
        method: "POST", body, cache: "no-store", keepalive: true
      }, session.access_token);
      return;
    } catch {
      // A temporary reporting failure must never prevent the download or count it twice.
      if (!attempt) await new Promise(resolve => window.setTimeout(resolve, 800));
    }
  }
}

export async function triggerSummaryDownload(
  summary: SummaryDownload, onProgress?: (fraction: number) => void, origin?: "library"
): Promise<void> {
  const account = origin === "library" && isSupabaseConfigured() ? getStoredSession()?.user.id : null;
  const complete = summary.fileData || summary.filePath || summary.downloadUrl ? summary : await loadSummaryDownloadFile(summary.id);
  if (!complete?.fileData && !complete?.downloadUrl && !complete?.filePath) {
    throw new Error("Download ist nicht verfügbar.");
  }

  const link = document.createElement("a");
  const chunkManifest = decodeChunkManifest(complete.filePath);
  if (chunkManifest) {
    if (origin === "library" && complete.fileSize !== chunkManifest.fileSize) {
      throw new Error("Die Dateigrösse stimmt nicht überein. Bitte lade die Seite neu.");
    }
    link.href = await createChunkDownloadUrl(chunkManifest, onProgress);
  } else if (origin === "library") {
    const url = complete.filePath ? await storageDownloadUrl(complete.filePath) : complete.fileData || complete.downloadUrl!;
    const response = await fetch(url);
    if (!response.ok) throw new Error("Die Datei konnte nicht geladen werden. Bitte versuche es erneut.");
    const blob = await response.blob();
    if (!blob.size || blob.size !== complete.fileSize) {
      throw new Error("Der Download ist unvollständig. Bitte versuche es erneut.");
    }
    link.href = URL.createObjectURL(blob);
    onProgress?.(1);
  } else if (complete.filePath && privateDownloadLinks()) {
    const url = new URL(await storageDownloadUrl(complete.filePath));
    url.searchParams.set("download", complete.fileName);
    link.href = url.href;
  } else if (isAnkiPackage(complete) && complete.filePath) {
    link.href = publicStorageUrl(STORAGE_BUCKET, complete.filePath) + "?download=" + encodeURIComponent(complete.fileName);
  } else {
    link.href = complete.fileData || complete.downloadUrl || (complete.filePath ? publicStorageUrl(STORAGE_BUCKET, complete.filePath) : "");
  }
  link.download = complete.fileName || `${complete.title}.pdf`;
  document.body.appendChild(link);
  try {
    link.click();
    if (account) void recordLibraryDownload(complete, account).catch(() => undefined);
  } finally {
    if (link.href.startsWith("blob:")) window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    link.remove();
  }
}

export async function openSummaryDownload(summary: SummaryDownload, options: { page?: number } = {}): Promise<void> {
  const complete = summary.fileData ? summary : await loadSummaryDownloadFile(summary.id);
  if (!complete?.fileData && !complete?.downloadUrl && !complete?.filePath) {
    throw new Error("Zusammenfassung ist nicht verfügbar.");
  }

  const chunkManifest = decodeChunkManifest(complete.filePath);
  let revokeUrl = "";
  let href = "";
  if (chunkManifest) {
    href = await createChunkDownloadUrl(chunkManifest);
    revokeUrl = href;
  } else if (complete.fileData?.startsWith("data:")) {
    href = dataUrlToObjectUrl(complete.fileData);
    revokeUrl = href;
  } else if (complete.filePath && privateDownloadLinks()) {
    href = await storageDownloadUrl(complete.filePath);
  } else {
    href = complete.fileData || complete.downloadUrl || (complete.filePath ? publicStorageUrl(STORAGE_BUCKET, complete.filePath) : "");
  }

  openSummaryTargetWithLink(withPdfPageFragment(href, options.page));
  if (revokeUrl) window.setTimeout(() => URL.revokeObjectURL(revokeUrl), 60_000);
}

function openSummaryTargetWithLink(target: string): void {
  const link = document.createElement("a");
  link.href = target;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export async function uploadSummaryFileToStorage(file: File, summaryId: string): Promise<{ filePath: string; downloadUrl?: string }> {
  const profile = await getCurrentProfile().catch(() => null);
  if (!isSupabaseConfigured() || profile?.role !== "admin") {
    throw new Error("Supabase Storage ist nur mit Admin-Account verfügbar.");
  }

  const extension = file.name.split(".").pop()?.toLowerCase() || "file";
  const safeName = file.name
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70) || "zusammenfassung";
  const filePath = `${summaryId}/${safeName}-${crypto.randomUUID()}.${extension}`;

  if (file.size > STORAGE_CHUNK_SIZE) {
    const parts = await uploadSummaryFileInChunks(file, summaryId, safeName, extension);
    return {
      filePath: encodeChunkManifest({
        kind: "chunks",
        parts,
        fileName: file.name,
        fileType: file.type || "application/octet-stream",
        fileSize: file.size
      })
    };
  }

  await storageRequest(`object/${STORAGE_BUCKET}/${filePath}`, {
    method: "PUT",
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      "Cache-Control": "3600",
      "x-upsert": "true"
    },
    body: file
  });

  return {
    filePath,
    downloadUrl: publicStorageUrl(STORAGE_BUCKET, filePath)
  };
}

export function storageModeLabel(): string {
  return isSupabaseConfigured()
    ? "Supabase Storage, falls dein Account Admin-Rechte hat. Sonst lokaler Browser-Speicher."
    : "Lokaler Browser-Speicher.";
}

export async function canUseSummaryStorage(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const profile = await getCurrentProfile().catch(() => null);
  return profile?.role === "admin";
}

function readLocalDownloads(): SummaryDownload[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]") as SummaryDownload[];
    return Array.isArray(parsed) ? sortSummaryDownloads(parsed.map(normalizeDownload)) : [];
  } catch {
    return [];
  }
}

function writeLocalDownloads(items: SummaryDownload[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.map(normalizeDownload)));
  } catch {
    throw new Error("Der lokale Browser-Speicher reicht für diese Datei nicht aus. Nutze Supabase oder eine kleinere Datei.");
  }
}

function notifyDownloadsChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SUMMARY_DOWNLOADS_CHANGED_EVENT));
}

function withPdfPageFragment(href: string, page?: number): string {
  const safePage = Math.floor(Number(page) || 0);
  if (!safePage || safePage < 1) return href;
  return `${href.split("#")[0]}#page=${safePage}`;
}

function dataUrlToObjectUrl(dataUrl: string): string {
  const [header, payload = ""] = dataUrl.split(",");
  const mime = header.match(/^data:([^;]+)/)?.[1] || "application/octet-stream";
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}

function normalizeDownload(download: SummaryDownload): SummaryDownload {
  const documentBlocks = altfragenDocumentBlocks(download);
  const block = getSummaryBlock(download.blockId) || documentBlocks[0];
  const now = new Date().toISOString();
  return {
    ...download,
    ...(documentBlocks.length ? { blockIds: documentBlocks.map((item) => item.id) } : {}),
    title: download.title.trim(),
    semester: download.semester,
    blockTitle: documentBlocks.length
      ? documentBlocks.map((item) => item.title).join(" · ")
      : block?.title || download.blockTitle || "Block",
    description: download.description || "",
    version: download.version || "",
    fileType: download.fileType || "application/octet-stream",
    fileSize: Number(download.fileSize) || 0,
    uploadDate: download.uploadDate || now,
    copyrightOwner: COPYRIGHT_OWNER,
    createdAt: download.createdAt || now,
    updatedAt: download.updatedAt || now
  };
}

function fromRow(row: SummaryDownloadRow): SummaryDownload {
  return normalizeDownload({
    id: row.id,
    title: row.title,
    semester: row.semester,
    blockId: row.block_id,
    blockTitle: row.block_title,
    description: row.description || "",
    version: row.version || "",
    fileName: row.file_name,
    fileType: row.file_type,
    fileSize: row.file_size,
    uploadDate: row.upload_date,
    copyrightOwner: row.copyright_owner,
    fileData: row.file_data || undefined,
    filePath: row.file_path || undefined,
    downloadUrl: row.download_url || (row.file_path && !decodeChunkManifest(row.file_path) ? publicStorageUrl(STORAGE_BUCKET, row.file_path) : undefined),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  });
}

function toRow(download: SummaryDownload): SummaryDownloadRow {
  const blockAssignment = isAltfragenDocument(download)
    ? createAltfragenBlockAssignment(altfragenDocumentBlockIds(download))
    : null;
  return {
    id: download.id,
    title: download.title,
    semester: download.semester,
    block_id: blockAssignment?.blockId || download.blockId,
    block_title: blockAssignment?.blockTitle || download.blockTitle,
    description: download.description || null,
    version: download.version || null,
    file_name: download.fileName,
    file_type: download.fileType,
    file_size: download.fileSize,
    upload_date: download.uploadDate,
    copyright_owner: COPYRIGHT_OWNER,
    file_data: download.fileData || null,
    file_path: download.filePath || null,
    download_url: download.downloadUrl || null,
    created_at: download.createdAt,
    updated_at: download.updatedAt
  };
}

async function deleteSummaryStorageObject(filePath: string): Promise<void> {
  const chunkManifest = decodeChunkManifest(filePath);
  const prefixes = chunkManifest?.parts.length ? chunkManifest.parts : [filePath];
  await storageRequest(`object/${STORAGE_BUCKET}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes })
  });
}

async function uploadSummaryFileInChunks(file: File, summaryId: string, safeName: string, extension: string): Promise<string[]> {
  const uploadedParts: string[] = [];
  const totalChunks = Math.ceil(file.size / STORAGE_CHUNK_SIZE);
  const stamp = crypto.randomUUID();

  try {
    for (let index = 0; index < totalChunks; index += 1) {
      const start = index * STORAGE_CHUNK_SIZE;
      const end = Math.min(start + STORAGE_CHUNK_SIZE, file.size);
      const chunk = file.slice(start, end, "application/octet-stream");
      const partPath = `${summaryId}/chunks/${safeName}-${stamp}.part-${String(index + 1).padStart(4, "0")}-of-${String(totalChunks).padStart(4, "0")}.${extension}`;

      await storageRequest(`object/${STORAGE_BUCKET}/${partPath}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/octet-stream",
          "Cache-Control": "3600",
          "x-upsert": "true"
        },
        body: chunk
      });
      uploadedParts.push(partPath);
    }
  } catch (error) {
    await deleteSummaryStorageParts(uploadedParts).catch(() => undefined);
    throw error;
  }

  return uploadedParts;
}

async function deleteSummaryStorageParts(parts: string[]): Promise<void> {
  if (!parts.length) return;
  await storageRequest(`object/${STORAGE_BUCKET}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes: parts })
  });
}

function privateDownloadLinks(): boolean {
  return process.env.NEXT_PUBLIC_ATLAS_SEMESTER_PAYWALL === "true";
}

async function storageDownloadUrl(filePath: string): Promise<string> {
  if (!privateDownloadLinks()) return publicStorageUrl(STORAGE_BUCKET, filePath);
  const config = getSupabaseConfig();
  if (!config) throw new Error("Dateispeicher nicht verfügbar.");
  const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
  const { signedURL } = await storageRequest<{ signedURL: string }>(`object/sign/${STORAGE_BUCKET}/${encodedPath}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 300 })
  });
  return new URL(`/storage/v1${signedURL}`, config.url).href;
}

async function createChunkDownloadUrl(manifest: ChunkManifest, onProgress?: (fraction: number) => void): Promise<string> {
  const blobs: Blob[] = [];
  let received = 0;
  for (let start = 0; start < manifest.parts.length; start += 4) {
    const batch = await Promise.all(manifest.parts.slice(start, start + 4).map(async (partPath) => {
      const response = await fetch(await storageDownloadUrl(partPath));
      if (!response.ok) throw new Error("Ein Dateiteil konnte nicht geladen werden. Bitte versuche es erneut.");
      return response.blob();
    }));
    blobs.push(...batch);
    received += batch.reduce((bytes, part) => bytes + part.size, 0);
    if (manifest.fileSize > 0) onProgress?.(Math.min(received / manifest.fileSize, 1));
  }
  const file = new Blob(blobs, { type: manifest.fileType || "application/octet-stream" });
  if (file.size !== manifest.fileSize) throw new Error("Der Download ist unvollständig. Bitte versuche es erneut.");
  return URL.createObjectURL(file);
}

function encodeChunkManifest(manifest: ChunkManifest): string {
  return `${CHUNK_MANIFEST_PREFIX}${JSON.stringify(manifest)}`;
}

function decodeChunkManifest(filePath?: string): ChunkManifest | null {
  if (!filePath?.startsWith(CHUNK_MANIFEST_PREFIX)) return null;
  try {
    const parsed = JSON.parse(filePath.slice(CHUNK_MANIFEST_PREFIX.length)) as ChunkManifest;
    return parsed?.kind === "chunks" && Array.isArray(parsed.parts) ? parsed : null;
  } catch {
    return null;
  }
}

function sortSummaryDownloads(items: SummaryDownload[]): SummaryDownload[] {
  const semesterOrder = new Map(DOWNLOAD_SEMESTERS.map((semester, index) => [semester.id, index]));
  const altfragenBlocks = DOWNLOAD_SEMESTERS.flatMap((semester) => altfragenDocumentBlocksForSemester(semester.id));
  const blockOrder = new Map([...SUMMARY_BLOCKS, ...altfragenBlocks].map((block) => [block.id, block.order]));

  return [...items].sort((a, b) => {
    const semesterDiff = (semesterOrder.get(a.semester) ?? 99) - (semesterOrder.get(b.semester) ?? 99);
    if (semesterDiff) return semesterDiff;

    const aBlockId = altfragenDocumentBlockIds(a)[0] || a.blockId;
    const bBlockId = altfragenDocumentBlockIds(b)[0] || b.blockId;
    const blockDiff = (blockOrder.get(aBlockId) ?? 99) - (blockOrder.get(bBlockId) ?? 99);
    if (blockDiff) return blockDiff;

    return b.uploadDate.localeCompare(a.uploadDate);
  });
}
