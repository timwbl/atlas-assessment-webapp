import { registeredBlock } from "@/lib/blockRegistry";
import Link from "next/link";
import { termQuery, type Term } from "@/lib/learningLocation";

export function DownloadSections({active,term}:{active:"summaries"|"anki";term:Term & {params?:Pick<URLSearchParams,"get">}}) {
  const params=termQuery(term);
  const block=registeredBlock(term.params?.get("focus"));
  if (block && block.term===term.semester) params.set("focus",block.id);
  const exam=term.params?.get("exam");
  if (exam) params.set("exam",exam);
  const query=term.year?"?"+params:"";
  return <nav aria-label="Unterlagen">
    <Link prefetch={false} href={"/downloads"+query} aria-current={active==="summaries"?"page":undefined}>Zusammenfassungen</Link>
    <Link prefetch={false} href={"/downloads/anki"+query} aria-current={active==="anki"?"page":undefined}>Anki-Stapel</Link>
  </nav>;
}
