import { redirect } from "next/navigation";
import { retiredSimulationExam } from "@/lib/studyProgram";
import { practiceExamId, practiceHref } from "@/lib/practicePool";
import { FastQuizClient } from "@/components/FastQuizClient";
import { practiceScope } from "@/lib/practicePool";
import { QuizPageClient } from "@/components/QuizPageClient";
import type { QuickTrainingType, QuizMode } from "@/lib/types";

export default async function QuizPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ focus?:string; mode?: string; resume?: string; quick?: string; question?: string | string[]; limit?: string }>;
}) {
  const { id } = await params;
  const retired = retiredSimulationExam(id);
  if (retired) redirect(practiceHref(practiceExamId("year1", retired)));
  if (/^altfragen_j2_mc1_mischserie_[ab]$/.test(id)) redirect("/altfragen?year=year2&exam=eMC1");
  const { mode, resume, quick, limit, question, focus } = await searchParams;
  const parsedMode: QuizMode = mode === "exam" || mode === "review" ? mode : "training";
  const parsedQuick: QuickTrainingType = quick === "wrong" || quick === "marked" || quick === "random" || quick === "adaptive" || quick === "unseen" || quick === "weak" || quick === "single"
    ? quick
    : "";
  const parsedLimit = Math.max(0, Math.min(80, Number(limit) || 0));

  const scope=practiceScope(id);
  if (scope) {
    const kind=parsedQuick==="wrong" || parsedQuick==="marked" || parsedQuick==="weak" || parsedQuick==="unseen" || parsedQuick==="random" || parsedQuick==="adaptive" ? parsedQuick : "";
    return <FastQuizClient key={[id,kind,parsedLimit,parsedMode,resume,focus].join("/")} scope={scope}
      unsureOnly={kind==="weak" && focus==="unsure"} quick={kind} mode={parsedMode} limit={parsedLimit} resume={resume==="1"}/>;
  }
  return (
    <QuizPageClient
      key={JSON.stringify([id,parsedMode,parsedQuick,parsedLimit,resume,focus,question])}
      unsureOnly={parsedQuick==="weak" && focus==="unsure"}
      id={id}
      limit={parsedLimit}
      mode={parsedMode}
      selectedIds={Array.isArray(question) ? question.slice(0,20) : question ? [question] : undefined}
      quick={parsedQuick}
      resume={resume === "1"}
    />
  );
}
