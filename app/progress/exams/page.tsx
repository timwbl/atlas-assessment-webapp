import { ExamDashboard } from "@/components/ExamDashboard";

export default async function ExamsPage({searchParams}:{
  searchParams:Promise<{term?:string;exam?:string;focus?:string}>
}) {
  const {term,exam,focus} = await searchParams;
  return <ExamDashboard key={`${term}-${exam}`} initialTerm={term} initialExam={exam} initialFocus={focus}/>;
}
