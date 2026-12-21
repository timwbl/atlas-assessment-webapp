import { createHash } from "node:crypto";

// Presentation only. Never infer permissions from a badge, a name or an email.
export function isHeartProfile(id: string, role: string, closeCircle: boolean) {
  return closeCircle && role === "student" && createHash("sha256").update(id).digest("hex") ===
    "bf50a609ef6b07263ac992be659007bf3709b978408067375fa131c6bb0bad1b";
}
