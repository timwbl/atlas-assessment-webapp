import { publicContactAddress, TERMS_VERSION } from "./legal";

export const SEMESTER_PRICE_RAPPEN = 500;

export type BillingMode = "off" | "test" | "live";

export function billingMode(): BillingMode {
  const mode = process.env.ATLAS_BILLING_MODE;
  return mode === "test" || mode === "live" ? mode : "off";
}

export const PLUS_START = Date.parse("2027-02-01T00:00:00+01:00");

export function plusActive(now = Date.now()): boolean {
  if (billingMode() === "test") return process.env.ATLAS_PLUS_PREVIEW === "true";
  // No public live charge or quota before both the deadline and an explicitly released address.
  return billingMode() === "live" && now >= PLUS_START && !!publicContactAddress() &&
    process.env.ATLAS_PLUS_PAUSED !== "true" &&
    process.env.ATLAS_BILLING_ORIGIN === "https://atlas-app.ch" &&
    !!process.env.STRIPE_SEMESTER_PRICE_ID?.startsWith("price_") &&
    !!process.env.STRIPE_SECRET_KEY?.match(/^(sk|rk)_live_/) &&
    !!process.env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_") &&
    !!(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function semesterAccessRequired(): boolean {
  return plusActive() ||
    (billingMode() === "test" && process.env.NEXT_PUBLIC_ATLAS_SEMESTER_PAYWALL === "true");
}

export function publicSemesterCheckoutAvailable(): boolean {
  return billingMode() === "test" || semesterAccessRequired();
}

export function canUseSemesterCheckout(userId: string): boolean {
  return !!userId && publicSemesterCheckoutAvailable();
}

const schoolCalendar = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Zurich", year: "numeric", month: "numeric", day: "numeric"
});

const zurichOffset = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Zurich", timeZoneName: "longOffset"
});

function zurichMidnight(year: number, month: number): number {
  const iso = `${year}-${String(month).padStart(2, "0")}-01`;
  const offset = zurichOffset.formatToParts(new Date(`${iso}T00:00:00Z`))
    .find((part) => part.type === "timeZoneName")!.value.slice(3);
  return Date.parse(`${iso}T00:00:00${offset}`);
}

export function academicSemester(now = new Date()) {
  const local = Object.fromEntries(schoolCalendar.formatToParts(now).map((part) => [part.type, part.value]));
  const month = Number(local.month);
  const calendarYear = Number(local.year);
  const autumn = month >= 8 || month === 1;
  const year = month === 1 ? calendarYear - 1 : calendarYear;
  return {
    id: `${autumn ? "HS" : "FS"}${year}`,
    label: `${autumn ? "Herbstsemester" : "Frühjahrssemester"} ${year}`,
    endsAt: autumn ? zurichMidnight(year + 1, 2) : zurichMidnight(year, 8),
    accessEndsAt: autumn ? zurichMidnight(year + 1, 2) : zurichMidnight(year, 9),
    acceptedIds: month === 8 ? [`HS${year}`, `FS${year}`] : [`${autumn ? "HS" : "FS"}${year}`]
  };
}

export function checkoutOffer() {
  const { id, label, accessEndsAt } = academicSemester();
  return {
    semesterId: id, label, accessEndsAt, priceRappen: SEMESTER_PRICE_RAPPEN,
    termsVersion: TERMS_VERSION, test: billingMode() === "test"
  };
}

export function requiresSemesterAccess(pathname: string): boolean {
  return pathname === "/" || [
    "/assessments", "/assessment", "/quiz", "/blocks", "/train", "/altfragen", "/downloads",
    "/progress", "/api/assessments", "/api/altfragen"
  ].some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

const semesterEndFormat = new Intl.DateTimeFormat("de-CH", {
  dateStyle: "long", timeZone: "Europe/Zurich"
});

export function formatSemesterEnd(endsAt: number): string {
  return semesterEndFormat.format(endsAt - 1);
}
