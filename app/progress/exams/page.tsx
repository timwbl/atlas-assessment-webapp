import { ExamDashboard } from "@/components/ExamDashboard";

export default async function ExamsPage({searchParams}:{
  searchParams:Promise<{term?:string;exam?:string}>
}) {
  const {term,exam} = await searchParams;
  return <ExamDashboard key={`${term}-${exam}`} initialTerm={term} initialExam={exam}/>;
}
