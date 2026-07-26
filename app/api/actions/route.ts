import { z } from "zod";
import { assertSameOrigin, canManageWorkplace, isAdmin, jsonError, requireViewer } from "@/lib/auth";
import { database, makeId } from "@/lib/database";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("favourite.toggle"), seatId: z.string().min(1).max(100) }),
  z.object({ action: z.literal("notifications.read") }),
  z.object({ action: z.literal("maintenance.report"), seatId: z.string().min(1).max(100), description: z.string().trim().min(5).max(500) }),
  z.object({ action: z.literal("seat.status"), seatId: z.string().min(1).max(100), status: z.enum(["available", "unavailable", "maintenance", "assigned"]), reason: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("seat.block"), seatId: z.string().min(1).max(100), startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("employee.disabled"), userId: z.string().min(1).max(100), disabled: z.boolean(), reason: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("employee.role"), userId: z.string().min(1).max(100), role: z.enum(["employee", "workplace_manager", "admin"]), reason: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("policy.update"), maxDaysAdvance: z.number().int().min(1).max(365), maxActiveBookings: z.number().int().min(1).max(60), cancellationDeadlineHours: z.number().int().min(0).max(72), allowWeekends: z.boolean() }),
]);

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const viewer = await requireViewer(request);
    const parsed = actionSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "Review the form and try again." }, { status: 400 });
    const data = parsed.data;
    const db = await database();
    if (data.action === "favourite.toggle") {
      const existing = await db.prepare("SELECT 1 AS found FROM favourite_seats WHERE user_id=? AND seat_id=?").bind(viewer.id, data.seatId).first();
      if (existing) await db.prepare("DELETE FROM favourite_seats WHERE user_id=? AND seat_id=?").bind(viewer.id, data.seatId).run();
      else await db.prepare("INSERT INTO favourite_seats (user_id,seat_id) VALUES (?,?)").bind(viewer.id, data.seatId).run();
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
    if (data.action === "seat.status") {
      const seat = await db.prepare("SELECT label,status FROM seats WHERE id=?").bind(data.seatId).first<{ label: string; status: string }>();
      if (!seat) return Response.json({ error: "That seat could not be found." }, { status: 404 });
      await db.batch([
        db.prepare("UPDATE seats SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(data.status, data.seatId),
        db.prepare("INSERT INTO audit_logs (id,acting_user_id,action,entity_type,entity_id,previous_values,new_values,reason) VALUES (?,?,?,?,?,?,?,?)").bind(makeId("audit"), viewer.id, "seat.status_changed", "Seat", data.seatId, JSON.stringify({ status: seat.status }), JSON.stringify({ status: data.status }), data.reason),
      ]);
      return Response.json({ message: `${seat.label} is now ${data.status}.` });
    }
    if (data.action === "seat.block") {
      if (data.endsOn < data.startsOn) return Response.json({ error: "The block end date must be on or after the start date." }, { status: 400 });
      const seat = await db.prepare("SELECT label FROM seats WHERE id=?").bind(data.seatId).first<{ label: string }>();
      if (!seat) return Response.json({ error: "That seat could not be found." }, { status: 404 });
      const blockId = makeId("block");
      await db.batch([
        db.prepare("INSERT INTO seat_blocks (id,seat_id,starts_on,ends_on,reason,created_by) VALUES (?,?,?,?,?,?)").bind(blockId, data.seatId, data.startsOn, data.endsOn, data.reason, viewer.id),
        db.prepare("INSERT INTO audit_logs (id,acting_user_id,action,entity_type,entity_id,new_values,reason) VALUES (?,?,?,?,?,?,?)").bind(makeId("audit"), viewer.id, "seat.blocked", "SeatBlock", blockId, JSON.stringify({ seatId: data.seatId, startsOn: data.startsOn, endsOn: data.endsOn }), data.reason),
      ]);
      return Response.json({ message: `${seat.label} is blocked for the selected dates.` });
    }
    if (!isAdmin(viewer)) return Response.json({ error: "Administrator permission is required." }, { status: 403 });
    if (data.action === "employee.disabled") {
      if (data.userId === viewer.id && data.disabled) return Response.json({ error: "You cannot disable your own account." }, { status: 409 });
      const target = await db.prepare("SELECT name,disabled_at AS disabledAt FROM users WHERE id=?").bind(data.userId).first<{ name: string; disabledAt: string | null }>();
      if (!target) return Response.json({ error: "That employee could not be found." }, { status: 404 });
      await db.batch([
        db.prepare(`UPDATE users SET disabled_at=${data.disabled ? "CURRENT_TIMESTAMP" : "NULL"},updated_at=CURRENT_TIMESTAMP WHERE id=?`).bind(data.userId),
        db.prepare("INSERT INTO audit_logs (id,acting_user_id,affected_user_id,action,entity_type,entity_id,previous_values,new_values,reason) VALUES (?,?,?,?,?,?,?,?,?)").bind(makeId("audit"), viewer.id, data.userId, data.disabled ? "user.disabled" : "user.enabled", "User", data.userId, JSON.stringify({ disabled: Boolean(target.disabledAt) }), JSON.stringify({ disabled: data.disabled }), data.reason),
      ]);
      return Response.json({ message: `${target.name} has been ${data.disabled ? "disabled" : "enabled"}.` });
    }
    if (data.action === "employee.role") {
      const target = await db.prepare("SELECT name,role FROM users WHERE id=?").bind(data.userId).first<{ name: string; role: string }>();
      if (!target) return Response.json({ error: "That employee could not be found." }, { status: 404 });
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
    return jsonError(error);
  }
}
