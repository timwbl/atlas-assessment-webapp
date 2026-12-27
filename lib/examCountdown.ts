import { selectedExamIds, semesterPeriod, semestersForStudyYear, type StudyYear, type UserStudySettings } from "./studyProgram";

type Schedule = Partial<Record<string, { date: string; label?: string }>>;

// Regular written exams only. Keys match semesterPeriod. Never repeat a date in a later year.
// ILIAS UniBE, Infos/News Human-/Zahnmedizin, checked on 20.12.2026.
export const exams: Record<StudyYear | "year5" | "year6", Schedule> = {
  // https://ilias.unibe.ch/go/fold/1360564 · Prüfungstermine, 19.11.2026
  year1: { "2026-hs": { date: "2027-01-14" }, "2027-fs": { date: "2027-06-21" } },
  // https://ilias.unibe.ch/go/fold/1362636 · Prüfungstermine, 21.09.2026
  year2: { "2026-hs": { date: "2027-01-25" }, "2027-fs": { date: "2027-06-07" } },
  // https://ilias.unibe.ch/go/fold/1363461 · Prüfungstermine 2027
  year3: { "2026-hs": { date: "2027-01-15", label: "MC1" }, "2027-fs": { date: "2027-06-19", label: "MC2" } },
  // https://ilias.unibe.ch/go/fold/1368090 · MC Prüfung EKP
  year4: { "2026-hs": { date: "2027-01-26", label: "EKP" } },
  year5: {},
  year6: {}
};

const swissDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit"
});
const examDate = new Intl.DateTimeFormat("de-CH", {
  timeZone: "UTC", weekday: "short", day: "numeric", month: "short"
});

export function examCountdown(settings: UserStudySettings, now: number) {
  const { studyYear, semester } = settings;
  if (!studyYear || !Number.isFinite(now)) return null;
  const today = swissDay.format(now);
  // semesterPeriod reads local date fields. Supply the Swiss calendar date even abroad.
  const period = semesterPeriod(new Date(today + "T12:00:00"));
  if (!period || (semester && semester !== period.semester)) return null;
  // Older third-year profiles stored only the year. Keep their current countdown.
  if (!semester && studyYear !== "year3" && semestersForStudyYear(studyYear).length) return null;

  const entry = exams[studyYear]?.[period.id];
  if (!entry || entry.date < today) return null;
  // In year 1 both papers share a date. Preserve a single-paper study focus.
  const label = entry.label ?? selectedExamIds(settings).join(" + ");
  if (!label) return null;
  // Subtract date-only UTC values so both daylight-saving transitions count as one day.
  const days = (Date.parse(entry.date) - Date.parse(today)) / 86_400_000;
  return {
    label, date: entry.date, dateLabel: examDate.format(Date.parse(entry.date)), days,
    remaining: days === 0 ? "Heute" : days === 1 ? "Morgen" : `Noch ${days} Tage`
  };
}
