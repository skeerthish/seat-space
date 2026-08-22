import { z } from "zod";
import { assertSameOrigin, canManageWorkplace, enforceRateLimit, isAdmin, jsonError, requireViewer } from "@/lib/auth";
import { completeElapsedBookings, database, makeId, todayInPerth } from "@/lib/database";
import { isIsoCalendarDate } from "@/lib/booking-rules.mjs";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("favourite.toggle"), seatId: z.string().min(1).max(100) }),
  z.object({ action: z.literal("notifications.read") }),
  z.object({ action: z.literal("maintenance.report"), seatId: z.string().min(1).max(100), description: z.string().trim().min(5).max(500) }),
  z.object({ action: z.literal("maintenance.resolve"), reportId: z.string().min(1).max(120), reason: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("booking.status"), bookingId: z.string().min(1).max(120), status: z.enum(["completed", "no_show"]), reason: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("seat.status"), seatId: z.string().min(1).max(100), status: z.enum(["available", "unavailable", "maintenance", "assigned"]), reason: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("seat.block"), seatId: z.string().min(1).max(100), startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("seat.unblock"), seatId: z.string().min(1).max(100), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("employee.disabled"), userId: z.string().min(1).max(100), disabled: z.boolean(), reason: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("employee.role"), userId: z.string().min(1).max(100), role: z.enum(["employee", "workplace_manager", "admin"]), reason: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("policy.update"), maxDaysAdvance: z.number().int().min(1).max(365), maxActiveBookings: z.number().int().min(1).max(60), cancellationDeadlineHours: z.number().int().min(0).max(72), allowWeekends: z.boolean() }),
]);

function datesBetween(start: string, end: string) {
  const dates: string[] = [];
  const cursor = new Date(`${start}T12:00:00Z`);
  const final = new Date(`${end}T12:00:00Z`);
  while (cursor <= final && dates.length <= 366) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const viewer = await requireViewer(request);
    await enforceRateLimit(request, "workplace-action", 120, 60, viewer.id);
    const parsed = actionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Review the form and try again." }, { status: 400 });
    const data = parsed.data;
    const db = await database();
    if (data.action === "favourite.toggle") {
      const seat = await db.prepare("SELECT id FROM seats WHERE id=? AND archived_at IS NULL").bind(data.seatId).first();
      if (!seat) return Response.json({ error: "That seat could not be found." }, { status: 404 });
      const existing = await db.prepare("SELECT 1 AS found FROM favourite_seats WHERE user_id=? AND seat_id=?").bind(viewer.id, data.seatId).first();
      if (existing) await db.prepare("DELETE FROM favourite_seats WHERE user_id=? AND seat_id=?").bind(viewer.id, data.seatId).run();
      else await db.prepare("INSERT OR IGNORE INTO favourite_seats (user_id,seat_id) VALUES (?,?)").bind(viewer.id, data.seatId).run();
      return Response.json({ message: existing ? "Removed from favourites." : "Added to favourites." });
    }
    if (data.action === "notifications.read") {
      await db.prepare("UPDATE notifications SET read_at=COALESCE(read_at,CURRENT_TIMESTAMP),updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(viewer.id).run();
      return Response.json({ message: "Notifications marked as read." });
    }
    if (data.action === "maintenance.report") {
      const seat = await db.prepare("SELECT label FROM seats WHERE id=? AND archived_at IS NULL").bind(data.seatId).first<{ label: string }>();
      if (!seat) return Response.json({ error: "That seat could not be found." }, { status: 404 });
      const reportId = makeId("report");
      await db.batch([
        db.prepare("INSERT INTO maintenance_reports (id,seat_id,reported_by,description,status) VALUES (?,?,?,?,?)").bind(reportId, data.seatId, viewer.id, data.description, "open"),
        db.prepare("INSERT INTO audit_logs (id,acting_user_id,affected_user_id,action,entity_type,entity_id,new_values) VALUES (?,?,?,?,?,?,?)").bind(makeId("audit"), viewer.id, viewer.id, "maintenance.reported", "MaintenanceReport", reportId, JSON.stringify({ seatId: data.seatId, description: data.description })),
      ]);
      return Response.json({ message: `Thanks — the workplace team has been notified about ${seat.label}.` });
    }
    if (!canManageWorkplace(viewer)) return Response.json({ error: "Workplace management permission is required." }, { status: 403 });
    if (data.action === "booking.status") {
      await completeElapsedBookings(db);
      const booking = await db.prepare("SELECT b.id,b.status,b.booking_date AS bookingDate,b.start_hour AS startHour,b.end_hour AS endHour,u.name AS userName,s.label AS seatLabel FROM bookings b JOIN users u ON u.id=b.user_id JOIN seats s ON s.id=b.seat_id WHERE b.id=?").bind(data.bookingId).first<{ id: string; status: string; bookingDate: string; startHour: number; endHour: number; userName: string; seatLabel: string }>();
      if (!booking) return Response.json({ error: "That booking could not be found." }, { status: 404 });
      if (booking.status === "cancelled") return Response.json({ error: "Cancelled bookings cannot be reclassified." }, { status: 409 });
      if (booking.status === data.status) return Response.json({ error: `That booking is already marked ${data.status.replace("_", " ")}.` }, { status: 409 });
      const thresholdHour = data.status === "no_show" ? booking.startHour : booking.endHour;
      const threshold = new Date(`${booking.bookingDate}T${String(thresholdHour).padStart(2, "0")}:00:00+08:00`).getTime();
      if (threshold > Date.now()) return Response.json({ error: data.status === "no_show" ? "A booking cannot be marked no-show before it starts." : "A booking cannot be completed before it ends." }, { status: 409 });
      const changed = await db.prepare("UPDATE bookings SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status=?").bind(data.status, booking.id, booking.status).run();
      if (Number(changed.meta.changes ?? 0) !== 1) return Response.json({ error: "That booking changed while you were reviewing it. Refresh and try again." }, { status: 409 });
      await db.batch([
        db.prepare("DELETE FROM booking_slots WHERE booking_id=?").bind(booking.id),
        db.prepare("INSERT INTO audit_logs (id,acting_user_id,action,entity_type,entity_id,previous_values,new_values,reason) VALUES (?,?,?,?,?,?,?,?)").bind(makeId("audit"), viewer.id, "booking.status_changed", "Booking", booking.id, JSON.stringify({ status: booking.status }), JSON.stringify({ status: data.status }), data.reason),
      ]);
      return Response.json({ message: `${booking.userName}'s ${booking.seatLabel} booking is marked ${data.status.replace("_", " ")}.` });
    }
    if (data.action === "maintenance.resolve") {
      const report = await db.prepare("SELECT m.id,m.status,s.label AS seatLabel FROM maintenance_reports m JOIN seats s ON s.id=m.seat_id WHERE m.id=?").bind(data.reportId).first<{ id: string; status: string; seatLabel: string }>();
      if (!report) return Response.json({ error: "That maintenance report could not be found." }, { status: 404 });
      if (report.status !== "open") return Response.json({ error: "That maintenance report is already resolved." }, { status: 409 });
      await db.batch([
        db.prepare("INSERT INTO maintenance_resolutions (report_id,resolved_by) VALUES (?,?)").bind(report.id, viewer.id),
        db.prepare("UPDATE maintenance_reports SET status='resolved',resolved_by=?,resolved_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='open'").bind(viewer.id, report.id),
        db.prepare("INSERT INTO audit_logs (id,acting_user_id,action,entity_type,entity_id,new_values,reason) VALUES (?,?,?,?,?,?,?)").bind(makeId("audit"), viewer.id, "maintenance.resolved", "MaintenanceReport", report.id, JSON.stringify({ status: "resolved" }), data.reason),
      ]);
      return Response.json({ message: `Maintenance report for ${report.seatLabel} resolved.` });
    }
    if (data.action === "seat.status") {
      const seat = await db.prepare("SELECT label,status FROM seats WHERE id=?").bind(data.seatId).first<{ label: string; status: string }>();
      if (!seat) return Response.json({ error: "That seat could not be found." }, { status: 404 });
      if (data.status !== "available") {
        const conflict = await db.prepare("SELECT COUNT(*) AS count FROM bookings WHERE seat_id=? AND status='confirmed' AND booking_date>=date('now','+8 hours')").bind(data.seatId).first<{ count: number }>();
        if ((conflict?.count ?? 0) > 0) return Response.json({ error: `${seat.label} has future bookings. Cancel or move them before changing its status.` }, { status: 409 });
      }
      await db.batch([
        db.prepare("UPDATE seats SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(data.status, data.seatId),
        db.prepare("INSERT INTO audit_logs (id,acting_user_id,action,entity_type,entity_id,previous_values,new_values,reason) VALUES (?,?,?,?,?,?,?,?)").bind(makeId("audit"), viewer.id, "seat.status_changed", "Seat", data.seatId, JSON.stringify({ status: seat.status }), JSON.stringify({ status: data.status }), data.reason),
      ]);
      return Response.json({ message: `${seat.label} is now ${data.status}.` });
    }
    if (data.action === "seat.block") {
      if (!isIsoCalendarDate(data.startsOn) || !isIsoCalendarDate(data.endsOn) || data.endsOn < data.startsOn || data.startsOn < todayInPerth()) return Response.json({ error: "Choose a current or future block date range." }, { status: 400 });
      const blockDates = datesBetween(data.startsOn, data.endsOn);
      if (!blockDates.length || blockDates.length > 366) return Response.json({ error: "Seat blocks cannot exceed 366 days." }, { status: 400 });
      const seat = await db.prepare("SELECT label FROM seats WHERE id=?").bind(data.seatId).first<{ label: string }>();
      if (!seat) return Response.json({ error: "That seat could not be found." }, { status: 404 });
      const conflict = await db.prepare("SELECT COUNT(*) AS count FROM bookings WHERE seat_id=? AND status='confirmed' AND booking_date BETWEEN ? AND ?").bind(data.seatId, data.startsOn, data.endsOn).first<{ count: number }>();
      if ((conflict?.count ?? 0) > 0) return Response.json({ error: `${seat.label} has confirmed bookings in that date range. Cancel or move them before blocking the seat.` }, { status: 409 });
      const overlappingBlock = await db.prepare("SELECT COUNT(*) AS count FROM seat_blocks WHERE seat_id=? AND archived_at IS NULL AND starts_on<=? AND ends_on>=?").bind(data.seatId, data.endsOn, data.startsOn).first<{ count: number }>();
      if ((overlappingBlock?.count ?? 0) > 0) return Response.json({ error: `${seat.label} is already blocked during that date range.` }, { status: 409 });
      const blockId = makeId("block");
      await db.batch([
        db.prepare("INSERT INTO seat_blocks (id,seat_id,starts_on,ends_on,reason,created_by) VALUES (?,?,?,?,?,?)").bind(blockId, data.seatId, data.startsOn, data.endsOn, data.reason, viewer.id),
        ...blockDates.map((date) => db.prepare("INSERT INTO seat_block_days (block_id,seat_id,block_date) VALUES (?,?,?)").bind(blockId, data.seatId, date)),
        db.prepare("INSERT INTO audit_logs (id,acting_user_id,action,entity_type,entity_id,new_values,reason) VALUES (?,?,?,?,?,?,?)").bind(makeId("audit"), viewer.id, "seat.blocked", "SeatBlock", blockId, JSON.stringify({ seatId: data.seatId, startsOn: data.startsOn, endsOn: data.endsOn }), data.reason),
      ]);
      return Response.json({ message: `${seat.label} is blocked for the selected dates.` });
    }
    if (data.action === "seat.unblock") {
      if (!isIsoCalendarDate(data.date)) return Response.json({ error: "Choose a valid block date." }, { status: 400 });
      const block = await db.prepare("SELECT b.id,s.label FROM seat_blocks b JOIN seats s ON s.id=b.seat_id WHERE b.seat_id=? AND b.archived_at IS NULL AND b.starts_on<=? AND b.ends_on>=? LIMIT 1").bind(data.seatId, data.date, data.date).first<{ id: string; label: string }>();
      if (!block) return Response.json({ error: "No active block was found for that seat and date." }, { status: 404 });
      await db.batch([
        db.prepare("UPDATE seat_blocks SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND archived_at IS NULL").bind(block.id),
        db.prepare("DELETE FROM seat_block_days WHERE block_id=?").bind(block.id),
        db.prepare("INSERT INTO audit_logs (id,acting_user_id,action,entity_type,entity_id,new_values,reason) VALUES (?,?,?,?,?,?,?)").bind(makeId("audit"), viewer.id, "seat.unblocked", "SeatBlock", block.id, JSON.stringify({ seatId: data.seatId, date: data.date }), data.reason),
      ]);
      return Response.json({ message: `${block.label} is no longer blocked.` });
    }
    if (!isAdmin(viewer)) return Response.json({ error: "Administrator permission is required." }, { status: 403 });
    if (data.action === "employee.disabled") {
      if (data.userId === viewer.id && data.disabled) return Response.json({ error: "You cannot disable your own account." }, { status: 409 });
      const target = await db.prepare("SELECT name,role,disabled_at AS disabledAt FROM users WHERE id=?").bind(data.userId).first<{ name: string; role: string; disabledAt: string | null }>();
      if (!target) return Response.json({ error: "That employee could not be found." }, { status: 404 });
      if (data.disabled && target.role === "admin") {
        const admins = await db.prepare("SELECT COUNT(*) AS count FROM users WHERE role='admin' AND disabled_at IS NULL AND archived_at IS NULL").first<{ count: number }>();
        if ((admins?.count ?? 0) <= 1) return Response.json({ error: "The final active administrator cannot be disabled." }, { status: 409 });
      }
      await db.batch([
        db.prepare(`UPDATE users SET disabled_at=${data.disabled ? "CURRENT_TIMESTAMP" : "NULL"},updated_at=CURRENT_TIMESTAMP WHERE id=?`).bind(data.userId),
        db.prepare("INSERT INTO audit_logs (id,acting_user_id,affected_user_id,action,entity_type,entity_id,previous_values,new_values,reason) VALUES (?,?,?,?,?,?,?,?,?)").bind(makeId("audit"), viewer.id, data.userId, data.disabled ? "user.disabled" : "user.enabled", "User", data.userId, JSON.stringify({ disabled: Boolean(target.disabledAt) }), JSON.stringify({ disabled: data.disabled }), data.reason),
      ]);
      return Response.json({ message: `${target.name} has been ${data.disabled ? "disabled" : "enabled"}.` });
    }
    if (data.action === "employee.role") {
      if (data.userId === viewer.id) return Response.json({ error: "You cannot change your own administrator role." }, { status: 409 });
      const target = await db.prepare("SELECT name,role FROM users WHERE id=?").bind(data.userId).first<{ name: string; role: string }>();
      if (!target) return Response.json({ error: "That employee could not be found." }, { status: 404 });
      if (target.role === "admin" && data.role !== "admin") {
        const admins = await db.prepare("SELECT COUNT(*) AS count FROM users WHERE role='admin' AND disabled_at IS NULL AND archived_at IS NULL").first<{ count: number }>();
        if ((admins?.count ?? 0) <= 1) return Response.json({ error: "The final active administrator cannot be demoted." }, { status: 409 });
      }
      await db.batch([
        db.prepare("UPDATE users SET role=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(data.role, data.userId),
        db.prepare("INSERT INTO audit_logs (id,acting_user_id,affected_user_id,action,entity_type,entity_id,previous_values,new_values,reason) VALUES (?,?,?,?,?,?,?,?,?)").bind(makeId("audit"), viewer.id, data.userId, "user.role_changed", "User", data.userId, JSON.stringify({ role: target.role }), JSON.stringify({ role: data.role }), data.reason),
      ]);
      return Response.json({ message: `${target.name} is now ${data.role.replace("_", " ")}.` });
    }
    if (data.action === "policy.update") {
      await db.batch([
        db.prepare("UPDATE booking_policies SET max_days_advance=?,max_active_bookings=?,cancellation_deadline_hours=?,allow_weekends=?,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE id='policy-default'").bind(data.maxDaysAdvance, data.maxActiveBookings, data.cancellationDeadlineHours, data.allowWeekends ? 1 : 0, viewer.id),
        db.prepare("INSERT INTO audit_logs (id,acting_user_id,action,entity_type,entity_id,new_values) VALUES (?,?,?,?,?,?)").bind(makeId("audit"), viewer.id, "policy.updated", "BookingPolicy", "policy-default", JSON.stringify(data)),
      ]);
      return Response.json({ message: "Booking policy updated." });
    }
    return Response.json({ error: "Unsupported action." }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("seat_block_days.seat_id") || message.includes("seat_block_day_uq")) return Response.json({ error: "That seat is already blocked on one or more selected dates." }, { status: 409 });
    if (message.includes("maintenance_resolutions.report_id")) return Response.json({ error: "That maintenance report is already resolved." }, { status: 409 });
    return jsonError(error);
  }
}
