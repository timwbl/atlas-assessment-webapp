import { questionTopics, questionsAction } from "./assessmentAnalysis";
import type { Assessment, AssessmentProgress, QuestionHistory } from "./types";

// Use one observation per answered question. Repeated attempts don't inflate
// a topic or count a previously corrected mistake as an open one.
export function journalTopics(source:Assessment, progress:AssessmentProgress, history:QuestionHistory) {
  const objectives=new Map(source.learningObjectives.map(x=>[x.id,x.text]));
  const topics=new Map<string,{label:string;total:number;ids:string[];partial:number;numbers:number[]}>();
  source.questions.forEach((question,index)=>{
    const stat=progress.questionStats[question.id];
    if(!stat?.seen)return;
    for (const label of questionTopics(question,objectives.get(question.learningObjectiveId))) {
      const key=label.toLocaleLowerCase("de-CH");
      const topic=topics.get(key)||{label,total:0,ids:[],partial:0,numbers:[]};
      topic.total++;
      if(stat.lastCorrect===false && stat.wrong>0) {
        topic.ids.push(question.id);
        topic.numbers.push(index+1);
        if(history[question.id]?.[0]?.status==="partial")topic.partial++;
      }
      topics.set(key,topic);
    }
  });
  return [...topics.values()].filter(t=>t.ids.length)
    .sort((a,b)=>b.ids.length-a.ids.length || b.total-a.total || a.label.length-b.label.length)
    .filter((t,i,list)=>i===list.findIndex(other=>t.numbers.join()===other.numbers.join()))
    .slice(0,5).map(({label,total,ids,partial,numbers})=>{
      const wrong=ids.length-partial;
      const count=wrong ? wrong+" von "+total+" falsch"+(partial?", "+partial+" teilrichtig":"")
        : partial+" von "+total+" teilrichtig";
      return {label,count,ids,action:questionsAction(numbers)};
    });
}
