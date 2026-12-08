import Link from "next/link";

export function DownloadSections({ active }: { active: "summaries" | "anki" }) {
  return (
    <nav aria-label="Downloadbereiche" className="download-sections">
      <Link href="/downloads" aria-current={active === "summaries" ? "page" : undefined}>Zusammenfassungen</Link>
      <Link href="/downloads/anki" aria-current={active === "anki" ? "page" : undefined}>Anki-Stapel</Link>
    </nav>
  );
}
