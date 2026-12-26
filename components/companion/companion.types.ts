export type Reaction = "correct" | "partial" | "encourage" | "paw" | "review" | "wave";
export type Pose = Reaction | "idle" | "blink" | "ear" | "walk" | "jump" | "balloon" | "lie" | "sleep" | "wake" | "pet" | "look";
export type Point = { x: number; y: number };
export type QuizScene = {
  owner?: string;
  path: string;
  state: "blocked" | "training" | "result";
  reaction?: Reaction;
  at: number;
};
export type AriChoice = { version: 1; ariEnabled: boolean };
export type Anchor = Point | null;
