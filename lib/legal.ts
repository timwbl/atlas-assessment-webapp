// Change the version whenever the terms shown before checkout change.
export const TERMS_VERSION = "2026-12-15.2";
export const LEGAL_DATE = "15. Dezember 2026";
export const CONTACT_EMAIL = "tim.nick.weibel@icloud.com";
export const PROVIDER = "Tim Weibel";

export function publicContactAddress() {
  return process.env.ATLAS_PUBLIC_CONTACT_ADDRESS?.trim() || "";
}
