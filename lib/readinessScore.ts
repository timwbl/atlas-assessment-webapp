// Round only display values. The floor is a starting marker, not earned credit.
export function readinessScore(points: number) {
  return Math.max(1, Math.min(100, Math.round(points)));
}
