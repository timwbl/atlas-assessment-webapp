import { readFile } from "node:fs/promises";
import path from "node:path";
import { isQuestionImageSource } from "./questionImages";
import type { AssessmentQuestion } from "./types";

export type Figure = { bytes: ArrayBuffer; width: number; height: number };
export type Figures = Map<string, Figure>;

// PDF exports never fetch third-party URLs. Only the locally shipped diagrams
// and validated embedded files can be resolved on the server.
async function localImage(src: string) {
  if (/^\/(?:question-images|images\/assessments)\/[a-zA-Z0-9_.-]+\.(?:png|jpe?g|webp)$/i.test(src)) {
    return readFile(path.join(process.cwd(), "public", src));
  }
  if (src.startsWith("data:") && isQuestionImageSource(src)) {
    return Buffer.from(src.slice(src.indexOf(",") + 1), "base64");
  }
  return null;
}

export async function pdfFigures(questions: AssessmentQuestion[], compactPhotos = false): Promise<Figures> {
  const result: Figures = new Map();
  const sources = new Set(questions.flatMap(question => question.images?.map(image => image.src) ?? []));
  for (const src of sources) {
    try {
      const file = await localImage(src);
      if (!file) continue;
      // Next provides sharp for image optimisation. Convert WebP and bound
      // memory for the PDF one diagram at a time, preserving the aspect ratio.
      const { default: sharp } = await import("sharp");
      const { data, info } = await sharp(file, { limitInputPixels: 36_000_000 })
        .rotate().resize(1360, 850, { fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" }).png().toBuffer({ resolveWithObject: true });
      // Large microscopy and radiology photos inflate when converted to PNG.
      // Prefer PNG for diagrams. Only compress dense images if this saves at least 25%.
      let bytes = data;
      if (compactPhotos && data.length > 200_000 && data.length > info.width * info.height * 0.5) {
        const photo = await sharp(data).jpeg({ quality: 93, chromaSubsampling: "4:4:4" }).toBuffer();
        if (photo.length < data.length * 0.75) bytes = photo;
      }
      const scale = Math.min(475 / info.width, 230 / info.height, 1);
      // The standalone PDFKit build uses its own Buffer implementation.
      result.set(src, { bytes: Uint8Array.from(bytes).buffer, width: info.width * scale, height: info.height * scale });
    } catch {
      // The PDF will identify a missing illustration explicitly.
    }
  }
  return result;
}
