import { sameContent } from "./roundContent";
import type { Assessment, ActiveQuizSession } from "./types";

// A partial match is not a valid resume. Never drop a question, remap a
// selected option by its displayed letter, or silently replace the old round.
export function canRestore(assessment: Assessment, saved: ActiveQuizSession) {
  if (
    !sameContent(assessment, saved) ||
    saved.assessmentId !== assessment.id ||
    !saved.questionOrder?.length ||
    new Set(saved.questionOrder).size !== saved.questionOrder.length ||
    !Number.isInteger(saved.currentQuestionIndex) ||
    !saved.questionOrder[saved.currentQuestionIndex]
  )
    return false;
  const byId = new Map(assessment.questions.map((q) => [q.id, q]));
  return saved.questionOrder.every((id) => {
    const question = byId.get(id);
    if (!question) return false;
    const keys = new Set(question.options.map((o) => o.originalId || o.id));
    const order = saved.optionOrder?.[id] || [];
    if (
      order.length &&
      (new Set(order).size !== keys.size || order.length !== keys.size || order.some((key) => !keys.has(key)))
    )
      return false;
    const answer = saved.answers?.[id];
    return (
      (!answer?.selected || keys.has(answer.selected)) &&
      Object.keys(answer?.kprim || {}).every((key) => keys.has(key))
    );
  });
}
