import { TERMS_VERSION } from "./legal";
import { academicSemester, PLUS_START } from "./semesterBilling";

export const SALE_CAPACITY = 50;
export const SALE_START = Date.parse("2026-12-23T22:23:00+01:00");
export const SALE_END = Date.parse("2027-01-01T00:00:00+01:00");
export const inSale = (now: number) => now >= SALE_START && now < SALE_END;
const spring = academicSemester(new Date(PLUS_START));
export const offer = {
  semesterId: spring.id, startsAt: PLUS_START, accessEndsAt: spring.accessEndsAt,
  priceRappen: 400, termsVersion: TERMS_VERSION
};

export type DealStatus = {
  now: number;
  automatic?: boolean;
  closed?: boolean;
  available?: boolean;
  receipt?: "paid" | "refunded" | "processing";
  returned?: number;
  email?: string;
  address?: string;
  test?: boolean;
};

export function remaining(now: number, short: boolean) {
  const minutes = Math.ceil((SALE_END - now) / 60000);
  if (minutes <= 0) return "";
  if (minutes <= 1440) return short
    ? `${Math.floor(minutes / 60)} h ${minutes % 60} min`
    : `${Math.floor(minutes / 60)} Std. ${minutes % 60} Min.`;
  const days = Math.ceil(minutes / 1440);
  return short ? `${days} T.` : `Noch ${days} Tage`;
}
