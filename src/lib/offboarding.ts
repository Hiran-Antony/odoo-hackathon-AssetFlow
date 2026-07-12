const DAY_MS = 86400000;

export type OffboardingUrgency = "normal" | "urgent" | "overdue";

/** Days remaining until lastWorkingDay (negative once past it). */
export function daysUntil(lastWorkingDay: Date): number {
  return Math.ceil((lastWorkingDay.getTime() - Date.now()) / DAY_MS);
}

export function offboardingUrgency(lastWorkingDay: Date): OffboardingUrgency {
  const days = daysUntil(lastWorkingDay);
  if (days < 0) return "overdue";
  if (days <= 3) return "urgent";
  return "normal";
}
