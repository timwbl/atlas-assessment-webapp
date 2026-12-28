import type { MemberStatus } from "./memberSession";

export const ATLAS_LOGO_SRC = "/atlas-logo.svg?v=3";
export const PSYCHOLOGY_LOGO_SRC = "/atlas-logo-green.svg";

export type BrandVariant = "standard" | "admin" | "plus" | "circle" | "heart";

export function brandVariant(member: MemberStatus | null | undefined, plus: boolean): BrandVariant {
  if (member?.role === "admin") return "admin";
  if (member?.closeCircle) return member.heartBadge ? "heart" : "circle";
  return plus || member?.freePlus === true ? "plus" : "standard";
}
