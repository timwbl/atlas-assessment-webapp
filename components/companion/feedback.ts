import type { AnswerStatus, QuizMode } from "@/lib/types";
import type { QuizScene, Reaction } from "./companion.types";

export function feedback(complete: boolean, status: AnswerStatus, mode: QuizMode, previous: number):
  { errors: number; reaction?: Reaction } {
  if (mode === "exam" || !complete) return { errors: 0 };
  if (status === "correct") return { errors: 0, reaction: mode === "review" ? "review" : "correct" };
  if (status === "partial") return { errors: 0, reaction: "partial" };
  return { errors: previous + 1, reaction: previous === 2 ? "paw" : "encourage" };
}

export function sceneAllowed(path: string, owner: string, scene: QuizScene | null) {
  if (!owner || /^\/(admin|auth|maintenance|datenschutz|nutzungsbedingungen)(\/|$)/.test(path)) return false;
  if (!path.startsWith("/quiz/")) return true;
  return scene?.owner === owner && scene.path === path && scene.state !== "blocked";
}
