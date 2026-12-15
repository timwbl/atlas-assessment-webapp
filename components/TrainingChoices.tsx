import Link from "next/link";

export function TrainingChoices({id, includeRandom=false}: {id:string; includeRandom?:boolean}) {
  const choices = [
    ...(includeRandom ? [["random","Zufällig","Aus dem ganzen Katalog"]] : []),
    ["unseen","Ungesehen","Nur bisher unbeantwortete Fragen"],
    ["weak","Schwachstellen","Fehler, geratene und unsichere Antworten"],
    ["adaptive","Adaptiv","8 neue, 6 unsichere oder falsche, 4 fällige und 2 gefestigte Fragen. Je nach Vorrat angepasst."]
  ];
  return <details className="learn-choices">
    <summary>Weitere Runden · bis zu 20 Fragen</summary>
    {choices.map(([key,title,hint]) => <Link key={key} prefetch={false}
      href={`/quiz/${encodeURIComponent(id)}?mode=training&quick=${key}&limit=20`}>
      <strong>{title}</strong><small>{hint}</small>
    </Link>)}
  </details>;
}
