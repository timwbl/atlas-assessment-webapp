const zurichDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Zurich",
  month: "numeric",
  day: "numeric"
});

export function isChristmasSeason(date = new Date()): boolean {
  const parts = zurichDate.formatToParts(date);
  return parts.find((part) => part.type === "month")?.value === "12"
    && Number(parts.find((part) => part.type === "day")?.value) <= 26;
}
