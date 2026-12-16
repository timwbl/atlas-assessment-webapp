"use client";

import Link from "next/link";
import { useMemo } from "react";
import { catalogInsights } from "@/lib/examInsights";
import { practiceHref, practiceScope, practiceTitle } from "@/lib/practicePool";
import type { AssessmentProgress, AssessmentSummary } from "@/lib/types";
import { ExamCounts, ExamScore, readinessStatus, useExamClock } from "./ExamProgress";
import { AtlasIcon } from "./AtlasIcon";
import styles from "./Practice.module.css";

type Data = ReturnType<typeof catalogInsights>;

export function ReadinessCaption({data}:{data:Data}) {
  const {seen} = data.totals;
  return <span>{seen>0 && `${seen} ${seen===1 ? "Frage" : "Fragen"} bearbeitet · `}{readinessStatus(data)}</span>;
}

export function ReadinessSummary({data,title,entryKey}:{data:Data; title:string;entryKey?:string}) {
  return <div className={styles.summary}>
    {data.totals.total>0 && <ExamScore data={data} entryKey={entryKey}/>}
    <div className={styles.copy}><strong>{title}</strong><ReadinessCaption data={data}/></div>
    <ExamCounts data={data}/>
  </div>;
}

type Props = {
  id:string;
  catalogs:AssessmentSummary[];
  progress:Record<string,AssessmentProgress>;
  label?:string;
};
export function BlockReadinessCard({id,catalogs,progress,label}:Props) {
  const scope=practiceScope(id);
  const now=useExamClock();
  const data=useMemo(()=>catalogInsights(catalogs,progress,now),[catalogs,progress,now]);
  if (!scope || !data.totals.total) return null;
  const title=label || practiceTitle(scope);
  const active=progress[id]?.activeSession;
  return <Link className={styles.row} href={practiceHref(id)+(active?.questionOrder.length?"?resume=1":"")} prefetch={false}>
    <ReadinessSummary entryKey={id} data={data} title={`${title} · Readiness`}/>
    <span className={styles.action}>{active?.questionOrder.length ? "Fortsetzen" : "Kurztraining"}<AtlasIcon name="chevronRight" size={17}/></span>
  </Link>;
}
