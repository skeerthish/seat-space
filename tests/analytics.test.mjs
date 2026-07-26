import assert from "node:assert/strict";
import test from "node:test";
import { analyticsFromBookings } from "../lib/analytics.mjs";

const row = (overrides = {}) => ({ status: "completed", bookingDate: "2026-07-24", startHour: 8, endHour: 13, zone: "Focus Rooms", department: "Engineering", seatId: "seat-1", seatLabel: "S-001", userId: "user-1", ...overrides });

test("calculates occupancy, duration, no-show and cancellation metrics from booking rows", () => {
  const result = analyticsFromBookings([
    row(),
    row({ seatId: "seat-2", seatLabel: "S-002", userId: "user-2", startHour: 13, endHour: 18 }),
    row({ bookingDate: "2026-07-23", status: "no_show" }),
    row({ bookingDate: "2026-07-22", status: "cancelled" }),
  ], 10, "2026-07-26");
  assert.equal(result.totalBookings, 3);
  assert.equal(result.uniqueEmployees, 2);
  assert.equal(result.averageDailyOccupancy, 2);
  assert.equal(result.averageDuration, 5);
  assert.equal(result.noShowRate, 33.3);
  assert.equal(result.cancellationRate, 25);
  assert.equal(result.mostUsedZone, "Focus Rooms");
  assert.equal(result.zoneUtilisation[0].share, 100);
});

test("excludes bookings outside the trailing 90-day reporting window", () => {
  const result = analyticsFromBookings([row({ bookingDate: "2026-01-01" })], 100, "2026-07-26");
  assert.equal(result.totalBookings, 0);
  assert.equal(result.utilisation, 0);
});
