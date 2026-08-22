export function periodLabel(start, end) {
  if (start === 8 && end === 18) return "Full day";
  if (start === 8 && end === 13) return "Morning";
  if (start === 13 && end === 18) return "Afternoon";
  return `${String(start).padStart(2, "0")}:00–${String(end).padStart(2, "0")}:00`;
}

export function hourlySlots(start, end) {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start >= end) return [];
  return Array.from({ length: end - start }, (_, index) => start + index);
}

export function periodsOverlap(firstStart, firstEnd, secondStart, secondEnd) {
  return firstStart < secondEnd && secondStart < firstEnd;
}

export function isIsoCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateBookingWindow({ date, today, startHour, endHour, policy }) {
  if (!isIsoCalendarDate(date) || !isIsoCalendarDate(today)) return "invalid_date";
  const selected = new Date(`${date}T12:00:00+08:00`);
  const current = new Date(`${today}T12:00:00+08:00`);
  if (startHour >= endHour || startHour < policy.openingHour || endHour > policy.closingHour) return "outside_office_hours";
  if (endHour - startHour > policy.maxDurationHours) return "duration_exceeded";
  const daysAhead = Math.round((selected.getTime() - current.getTime()) / 86_400_000);
  if (daysAhead < 0) return "past_date";
  if (daysAhead > policy.maxDaysAdvance) return "advance_limit";
  if (!policy.allowWeekends && [0, 6].includes(selected.getDay())) return "weekend_disabled";
  return null;
}
