const format = new Intl.NumberFormat("de-CH", {style: "currency", currency: "CHF"});

export const supportAmountLabel = (rappen: number) => format.format(rappen / 100);

export function validSupportAmount(amount: unknown): amount is number {
  return typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 50 && amount <= 99999999;
}

export function parseSupportAmount(raw: string): number | null {
  const parts = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(raw.trim());
  if (!parts) return null;
  const amount = Number(parts[1]) * 100 + Number((parts[2] || "").padEnd(2, "0"));
  return validSupportAmount(amount) ? amount : null;
}
