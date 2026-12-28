// The registration preference is never an access grant. Only the database
// trigger can set this field on the identity returned by Supabase Auth.
export function psychologyUser(user?: { app_metadata?: Record<string, unknown> } | null) {
  return user?.app_metadata?.atlas_area === "psychology";
}
export const psychologyId = (id: string) => /^psy_[a-z0-9_-]{1,100}$/.test(id);
