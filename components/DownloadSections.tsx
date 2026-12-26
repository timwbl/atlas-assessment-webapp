import Link from "next/link";
import { termQuery, type Term } from "@/lib/learningLocation";

export function DownloadSections({active,term}:{active:"summaries"|"anki";term:Term}) {
  const query=term.year?"?"+termQuery(term):"";
  return <nav aria-label="Unterlagen">
    <Link prefetch={false} href={"/downloads"+query} aria-current={active==="summaries"?"page":undefined}>Zusammenfassungen</Link>
    <Link prefetch={false} href={"/downloads/anki"+query} aria-current={active==="anki"?"page":undefined}>Anki-Stapel</Link>
  </nav>;
}
