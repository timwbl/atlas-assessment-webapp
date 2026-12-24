import type { Area, Format, Round } from "./tracker";

export type Period = "today" | "yesterday" | "week" | "month" | "custom";
export type Filters = {
  period: Period; start?: string; end?: string; includeStaff?: boolean;
  year?: string; semester?: string; block?: string; kind?: string; mode?: string; exam?: string; catalog?: string; exercise?: string;
};
export type Metric = "concurrent" | "active" | "starts" | "finishes" | "registrations";
export type HeatMetric = "concurrent" | "active" | "starts";
export type Drill = {
  label: string; summary?: string; metric: Metric; from?: string; to?: string; weekday?: number; hour?: number;
  catalog?: string; format?: string; year?: string; block?: string; exam?: string;
};
export type Point = Record<Metric,number|null> & {
  at: string; end: string; peakAt: string | null; peakEnd: string | null; partial: boolean;
};
export type Series = {
  lo: string; hi: string; partial: boolean;
  peak: { value: number; at: string; end: string } | null;
  active: number | null; starts: number | null; finishes: number | null;
  registrations: number; points: Point[];
};
export type Cell = Record<HeatMetric,number> & { day: number; hour: number; samples: number; partial: boolean };
export type Headline = {
  now: number; day: number | null; week: number | null; priorDay: number | null; priorWeek: number | null;
  dayStart: string; weekStart: string; dayPartial: boolean; weekPartial: boolean;
};
export type Group = { by: "year"|"block"|"exam"|"kind"; label: string; n: number };
export type Popular = { id: string; title: string; kind: Format; starts: number; finishes: number };
export type Day = { day: string; at: string; end: string; partial: boolean };
export type Insight = {
  mean: number|null; median: number|null; sessions: number; cohort: number; closed: number;
  accounts: number; regular: number; new: number; returning: number;
  groups: Group[]; popular: Popular[];
  daily: (Day & {active: number|null; registered: number})[];
};
export type Report = {
  now: string; since: string|null; coverage: string|null; from: string; to: string;
  idle: number; grace: number; gap: number; excluded?: boolean;
};
export type Usage = Report & {
  headline: Headline; series: Series; previous: Series; insights: Insight; heat: Cell[];
  month: number|null; monthStart: string;
};
export type Status = "active" | "idle" | "recent";
export type Person = {
  id: string; name: string; year: number|null;
};
export type Context = Partial<Omit<Round,"id"|"year">> & { area?: Area | "account" };
export type LivePerson = Person & Context & { since: string; last: string|null; seconds: number; status: Status };
export type Entry = Context & {
  person: string; name: string; id: string; at: string;
  event: "open"|"start"|"restart"|"resume"|"finish"|"estimated";
};
export type Feed = { items: Entry[]; more: boolean };
export type Live = Report & {
  live: { total: number; items: LivePerson[]; counts: Record<Status,number> }; feed: Feed;
};
export type CalendarDay = Day & { seconds: number|null };
export type Profile = Report & {
  profile: {
    id: string; test: boolean; current: LivePerson|null; lastSignIn: string|null;
    days: number; sessions: number; seconds: number; learning: number | null; starts: number; finishes: number;
    calendar: CalendarDay[]; areas: { label: Area | Format; seconds: number }[]; hours: { hour: number; seconds: number }[];
    legacy: { id: string; catalog: string; started: string; completed: string|null }[];
  };
};
export type Detail = Person & Context & {
  at: string; roundId: string|null; started: string|null; completed: string|null;
  restart: boolean; resumes: number; seconds: number|null;
};
export type Details = Report & { rows: { total: number; items: Detail[] } };
export type Views = {
  overview: Usage; history: Usage; live: Live; person: Profile; timeline: Report & {feed: Feed}; details: Details;
};
export type Parameters = Filters & Partial<Omit<Drill,"label"|"summary">> & { page?: number; profileHour?: number; target?: string; status?: Status };
export type OpenPerson = (person: Person, input: "keyboard"|"pointer") => void;
export type OpenDrill = (detail: Drill) => void;
