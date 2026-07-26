export function periodLabel(start: number, end: number): string;
export function hourlySlots(start: number, end: number): number[];
export function periodsOverlap(firstStart: number, firstEnd: number, secondStart: number, secondEnd: number): boolean;
export function validateBookingWindow(input: {
  date: string;
  today: string;
  startHour: number;
  endHour: number;
  policy: { openingHour: number; closingHour: number; maxDurationHours: number; maxDaysAdvance: number; allowWeekends: number | boolean };
}): "invalid_date" | "outside_office_hours" | "duration_exceeded" | "past_date" | "advance_limit" | "weekend_disabled" | null;
