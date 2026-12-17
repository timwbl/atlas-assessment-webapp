import { altfragenCatalogBlocks, blockMatchesExam, type AltfragenExamId } from "./altfragenCatalog";
import { READINESS_WEIGHTS } from "./examInsights";
import { practiceBlock, practiceHref, blockPoolId } from "./practicePool";
import { isAltfragenValue, type StudyYear } from "./studyProgram";
import type { AssessmentProgress, AssessmentSummary } from "./types";

// Editorial exclusions only affect recommendations. They never change a mark or an attempt.
const ambiguous = new Set([
  "block_1_h07","block_1_h31","block_1_h32","block_1_h35","block_2_v22","block_2_v31","block_2_v35",
  "block_3_n03","block_3_n17","mischserie_a_a31","mischserie_a_a34","mischserie_b_b05","mischserie_b_b32","mischserie_b_b35"
].map(s=>"altfragen_j2_mc1_"+s));

const DAY=86_400_000;
type Sample = { total:number; missed:number };
type Block = { practice:Sample; past:Sample; altId?:string; hasExercises:boolean };
export type ExamFocus = { block:string; total:number; missed:number; href:string; practice:boolean };
const empty=():Sample=>({total:0,missed:0});

// One recent observation per distinct question. Coverage, repeated attempts, overdue
// reviews and the size of an unseen catalogue cannot create a weakness.
export function examFocus(catalogs:AssessmentSummary[], all:Record<string,AssessmentProgress>,
  year:StudyYear, exam:AltfragenExamId, now=Date.now()):ExamFocus|null {
  const byBlock=new Map<string,Block>();
  const seen=new Set<string>();
  for (const c of catalogs) {
    if(c.active===false || seen.has(c.id)) continue;
    seen.add(c.id);
    const past=isAltfragenValue(c.block);
    const blocks=past ? altfragenCatalogBlocks(c) : [practiceBlock(c)];
    const block=blocks[0];
    if(blocks.length!==1 || !block || !blockMatchesExam(block,year,exam)) continue;
    const row:Block=byBlock.get(block) ?? {practice:empty(),past:empty(),hasExercises:false};
    byBlock.set(block,row);
    if(past) row.altId=c.id;
    else row.hasExercises=true;
    const stats=all[c.id]?.questionStats;
    if(!stats) continue;
    const sample=past ? row.past : row.practice;
    for(const id of new Set(c.questionIds)) {
      const stat=stats[id];
      if(!stat?.seen || typeof stat.lastCorrect!=="boolean" || !stat.lastAnsweredAt || ambiguous.has(id)
        || c.reviewQuestionIds?.includes(id)) continue;
      const age=now-Date.parse(stat.lastAnsweredAt);
      if(!Number.isFinite(age) || age<0 || age>30*DAY) continue;
      sample.total++;
      if(!stat.lastCorrect) sample.missed++;
    }
  }
  let result:ExamFocus|null=null;
  let highest=0;
  for(const [block,row] of byBlock) {
    // Require enough observations from each source before giving it equal weight.
    const {past,practice}=row;
    const total=past.total+practice.total, missed=past.missed+practice.missed;
    if(total<12 || missed<4) continue;
    const rate=past.total>=8 && practice.total>=8
      ? (READINESS_WEIGHTS.past*past.missed/past.total+READINESS_WEIGHTS.practice*practice.missed/practice.total)/100
      : missed/total;
    if(rate<0.35 || missed/total<0.30) continue;
    // Mild shrinkage dampens very small samples when choosing between blocks.
    const rank=(rate*total+1)/(total+5);
    if(rank<highest || (rank===highest && result && result.total>=total)) continue;
    highest=rank;
    const train=row.hasExercises && (!row.altId || practice.missed>=past.missed);
    result={block,total,missed,practice:train,href:train ? practiceHref(blockPoolId(block)) :
      "/assessment/"+encodeURIComponent(row.altId!)};
  }
  return result;
}
