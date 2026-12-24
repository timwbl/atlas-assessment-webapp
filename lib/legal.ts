// Change the version whenever the terms shown before checkout change.
export const TERMS_VERSION = "2026-12-24.1";
export const PRIVACY_DATE = "24. Dezember 2026";
export const LEGAL_DATE = "24. Dezember 2026";
export const CONTACT_EMAIL = "support@atlas-app.ch";
export const PROVIDER = "Tim Weibel";

export function publicContactAddress() {
  return process.env.ATLAS_PUBLIC_CONTACT_ADDRESS?.trim() || "";
}
