import { AtlasPageLoading } from "@/components/AtlasPageLoading";
import { Suspense } from "react";
import type { Metadata } from "next";
import { AnkiDownloads } from "@/components/AnkiDownloads";

export const metadata: Metadata = {
  title: "Anki-Stapel · ATLAS",
  description: "Anki-Stapel der Berner Humanmedizin nach Fachsemester und Block herunterladen."
};

export default function AnkiDownloadsPage() {
  return <Suspense fallback={<AtlasPageLoading title="Anki-Stapel laden"/>}><AnkiDownloads /></Suspense>;
}
