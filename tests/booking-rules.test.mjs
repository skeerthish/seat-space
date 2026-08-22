import assert from "node:assert/strict";
import test from "node:test";
import { hourlySlots, isIsoCalendarDate, periodLabel, periodsOverlap, validateBookingWindow } from "../lib/booking-rules.mjs";

const policy = { openingHour: 8, closingHour: 18, maxDurationHours: 10, maxDaysAdvance: 30, allowWeekends: 0 };

test("expands a reservation into unique hourly lock slots", () => {
  assert.deepEqual(hourlySlots(8, 13), [8, 9, 10, 11, 12]);
  assert.deepEqual(hourlySlots(13, 13), []);
});

test("labels standard and custom booking periods", () => {
  assert.equal(periodLabel(8, 18), "Full day");
  assert.equal(periodLabel(8, 13), "Morning");
  assert.equal(periodLabel(10, 15), "10:00–15:00");
});

test("detects overlapping seat and employee booking windows", () => {
  assert.equal(periodsOverlap(8, 13, 12, 18), true);
  assert.equal(periodsOverlap(8, 13, 13, 18), false);
});

test("enforces office hours, past dates, advance limit and weekend policy", () => {
  assert.equal(validateBookingWindow({ date: "2026-07-27", today: "2026-07-26", startHour: 8, endHour: 13, policy }), null);
  assert.equal(validateBookingWindow({ date: "2026-07-25", today: "2026-07-26", startHour: 8, endHour: 13, policy }), "past_date");
  assert.equal(validateBookingWindow({ date: "2026-09-01", today: "2026-07-26", startHour: 8, endHour: 13, policy }), "advance_limit");
  assert.equal(validateBookingWindow({ date: "2026-08-01", today: "2026-07-26", startHour: 8, endHour: 13, policy }), "weekend_disabled");
  assert.equal(validateBookingWindow({ date: "2026-07-27", today: "2026-07-26", startHour: 7, endHour: 13, policy }), "outside_office_hours");
});

test("rejects calendar dates that JavaScript would otherwise normalise", () => {
  assert.equal(isIsoCalendarDate("2026-02-28"), true);
  assert.equal(isIsoCalendarDate("2026-02-29"), false);
  assert.equal(isIsoCalendarDate("2026-04-31"), false);
  assert.equal(validateBookingWindow({ date: "2026-02-31", today: "2026-02-01", startHour: 8, endHour: 13, policy }), "invalid_date");
});
