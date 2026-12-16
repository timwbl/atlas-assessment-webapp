import { redirect } from "next/navigation";
import { retiredSimulationExam } from "@/lib/studyProgram";
import { practiceExamId, practiceHref } from "@/lib/practicePool";
import { AssessmentDetailClient } from "@/components/AssessmentDetailClient";

export default async function AssessmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const retired = retiredSimulationExam(id);
  if (retired) redirect(practiceHref(practiceExamId("year1", retired)));
  if (/^altfragen_j2_mc1_mischserie_[ab]$/.test(id)) redirect("/altfragen?year=year2&exam=eMC1");
  return <AssessmentDetailClient id={id} />;
}
