import { createHash } from "node:crypto";

// Server only. Bind exactly two verified Auth identities independently of
// presentation, role, e-mail and editable profile data.
const pilotAccounts = new Set([
  "bf50a609ef6b07263ac992be659007bf3709b978408067375fa131c6bb0bad1b",
  "ad57b5cd97b9294ef95e5af6b22e9762dc87627d8c26fe0e422c7e56b2ab1574"
]);
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export function evaluateAriAccess(id: string, mode: string, accounts: ReadonlySet<string>) {
  if (!uuid.test(id)) return null;
  if (mode === "all") return { defaultOn: false };
  if (mode !== "pilot") return null;
  const digest = createHash("sha256").update(id.toLowerCase()).digest("hex");
  return accounts.has(digest) ? { defaultOn: true } : null;
}

// This release allows the operator to disable the pilot, never to broaden it.
export function ariAccess(id: string) {
  const mode = process.env.ATLAS_ARI_MODE ?? "pilot";
  return mode === "pilot" ? evaluateAriAccess(id, mode, pilotAccounts) : null;
}
