import { z } from "zod";
import { assertSameOrigin, enforceRateLimit, isAdmin, jsonError, requireViewer } from "@/lib/auth";
import { completeElapsedBookings, database, makeId, todayInPerth } from "@/lib/database";
import { hourlySlots, periodLabel, validateBookingWindow } from "@/lib/booking-rules.mjs";

const bookingSchema = z.object({
  seatId: z.string().min(1).max(100),
  userId: z.string().min(1).max(100).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startHour: z.number().int().min(0).max(23),
  endHour: z.number().int().min(1).max(24),
  adminNote: z.string().trim().max(500).optional(),
  overrideReason: z.string().trim().max(500).optional(),
});

const updateSchema = bookingSchema.extend({ id: z.string().min(1).max(120) });
const cancelSchema = z.object({ id: z.string().min(1).max(120), reason: z.string().trim().min(3).max(500) });

type Policy = { maxDurationHours: number; maxDaysAdvance: number; maxActiveBookings: number; openingHour: number; closingHour: number; cancellationDeadlineHours: number; allowWeekends: number };
type ExistingBooking = { id: string; userId: string; seatId: string; status: string; bookingDate: string; startHour: number; endHour: number; userName: string; seatLabel: string };

async function validateBooking(input: z.infer<typeof bookingSchema>, viewer: Awaited<ReturnType<typeof requireViewer>>, excludeBookingId?: string) {
  const db = await database();
  await completeElapsedBookings(db);
  const userId = input.userId ?? viewer.id;
  if (userId !== viewer.id && !isAdmin(viewer)) throw new Response("You are not authorised to book for another employee.", { status: 403 });
  const target = await db.prepare("SELECT id,name,disabled_at AS disabledAt,archived_at AS archivedAt FROM users WHERE id=?").bind(userId).first<{ id: string; name: string; disabledAt: string | null; archivedAt: string | null }>();
  if (!target || target.archivedAt) throw new Response("The selected employee could not be found.", { status: 404 });
  if (target.disabledAt) throw new Response("Bookings cannot be created for a disabled account.", { status: 409 });
  const policy = await db.prepare(`SELECT max_duration_hours AS maxDurationHours,max_days_advance AS maxDaysAdvance,max_active_bookings AS maxActiveBookings,opening_hour AS openingHour,closing_hour AS closingHour,cancellation_deadline_hours AS cancellationDeadlineHours,allow_weekends AS allowWeekends FROM booking_policies WHERE organisation_id='org-uwa' LIMIT 1`).first<Policy>();
  if (!policy) throw new Error("Booking policy is unavailable");
  const windowError = validateBookingWindow({ date: input.date, today: todayInPerth(), startHour: input.startHour, endHour: input.endHour, policy });
  if (windowError === "invalid_date") throw new Response("Choose a valid booking date.", { status: 400 });
  if (windowError === "outside_office_hours") throw new Response(`Bookings must fall within office hours (${policy.openingHour}:00–${policy.closingHour}:00).`, { status: 400 });
  if (windowError === "duration_exceeded") throw new Response(`Bookings are limited to ${policy.maxDurationHours} hours.`, { status: 400 });
  if (windowError === "past_date") throw new Response("Past dates cannot be booked.", { status: 400 });
  if (windowError === "advance_limit") throw new Response(`Bookings open ${policy.maxDaysAdvance} days in advance.`, { status: 400 });
  if (windowError === "weekend_disabled") throw new Response("Weekend bookings are not enabled for this office.", { status: 400 });
  const startsAt = new Date(`${input.date}T${String(input.startHour).padStart(2, "0")}:00:00+08:00`).getTime();
  if (startsAt <= Date.now()) throw new Response("Choose a booking time that has not already started.", { status: 400 });
  const seat = await db.prepare("SELECT id,label,status,archived_at AS archivedAt FROM seats WHERE id=?").bind(input.seatId).first<{ id: string; label: string; status: string; archivedAt: string | null }>();
  if (!seat || seat.archivedAt) throw new Response("That seat is no longer available.", { status: 404 });
  if (seat.status !== "available" && !(isAdmin(viewer) && input.overrideReason?.trim())) throw new Response(`Seat ${seat.label} is currently ${seat.status}.`, { status: 409 });
  const block = await db.prepare("SELECT reason FROM seat_blocks WHERE seat_id=? AND archived_at IS NULL AND starts_on<=? AND ends_on>=? LIMIT 1").bind(input.seatId, input.date, input.date).first<{ reason: string }>();
  if (block && !(isAdmin(viewer) && input.overrideReason?.trim())) throw new Response(`Seat ${seat.label} is blocked: ${block.reason}.`, { status: 409 });
  const active = await db.prepare("SELECT COUNT(*) AS count FROM bookings WHERE user_id=? AND status='confirmed' AND booking_date>=? AND id<>?").bind(userId, todayInPerth(), excludeBookingId ?? "").first<{ count: number }>();
  if ((active?.count ?? 0) >= policy.maxActiveBookings && !(isAdmin(viewer) && input.overrideReason?.trim())) throw new Response(`This employee already has the maximum of ${policy.maxActiveBookings} active bookings.`, { status: 409 });
  return { db, userId, target, seat };
}

function responseForError(error: unknown) {
  if (error instanceof Response) return Response.json({ error: "" }, { status: error.status, statusText: error.statusText });
  const message = error instanceof Error ? error.message : "";
  if (message.includes("booking_cancellations.booking_id")) return Response.json({ error: "That booking is already closed." }, { status: 409 });
  if (message.includes("UNIQUE constraint failed") || message.includes("SQLITE_CONSTRAINT")) return Response.json({ error: "That seat or employee is already booked during this period. Refresh the map and choose another option." }, { status: 409 });
  return jsonError(error);
}

async function readResponseMessage(response: Response) {
  const text = await response.text();
  return text || response.statusText || "We couldn’t complete that booking.";
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const viewer = await requireViewer(request);
    await enforceRateLimit(request, "booking-mutation", 90, 60, viewer.id);
    const parsed = bookingSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Review the booking date, time, and seat." }, { status: 400 });
    const { db, userId, target, seat } = await validateBooking(parsed.data, viewer);
    const bookingId = makeId("booking");
    const auditId = makeId("audit");
    const notificationId = makeId("notification");
    const period = periodLabel(parsed.data.startHour, parsed.data.endHour);
    const statements = [
      db.prepare("INSERT INTO bookings (id,user_id,seat_id,booking_date,start_hour,end_hour,period,status,created_by,admin_note,override_reason) VALUES (?,?,?,?,?,?,?,?,?,?,?)").bind(bookingId, userId, parsed.data.seatId, parsed.data.date, parsed.data.startHour, parsed.data.endHour, period, "confirmed", viewer.id, parsed.data.adminNote ?? null, parsed.data.overrideReason ?? null),
    ];
    for (const hour of hourlySlots(parsed.data.startHour, parsed.data.endHour)) statements.push(db.prepare("INSERT INTO booking_slots (booking_id,seat_id,user_id,booking_date,hour) VALUES (?,?,?,?,?)").bind(bookingId, parsed.data.seatId, userId, parsed.data.date, hour));
    statements.push(
      db.prepare("INSERT INTO notifications (id,user_id,type,title,message) VALUES (?,?,?,?,?)").bind(notificationId, userId, userId === viewer.id ? "booking_confirmation" : "admin_booking", `Seat ${seat.label} is booked`, `${period} on ${parsed.data.date}${userId === viewer.id ? "" : ` · arranged by ${viewer.name}`}`),
      db.prepare("INSERT INTO audit_logs (id,acting_user_id,affected_user_id,action,entity_type,entity_id,new_values,reason) VALUES (?,?,?,?,?,?,?,?)").bind(auditId, viewer.id, userId, userId === viewer.id ? "booking.created" : "booking.created_on_behalf", "Booking", bookingId, JSON.stringify({ seatId: seat.id, seatLabel: seat.label, date: parsed.data.date, startHour: parsed.data.startHour, endHour: parsed.data.endHour, employee: target.name }), parsed.data.overrideReason ?? null),
    );
    await db.batch(statements);
    return Response.json({ booking: { id: bookingId, userId, seatId: seat.id, seatLabel: seat.label, date: parsed.data.date, startHour: parsed.data.startHour, endHour: parsed.data.endHour, period }, message: `${seat.label} is yours for ${period.toLowerCase()}.` }, { status: 201 });
  } catch (error) {
    if (error instanceof Response) return Response.json({ error: await readResponseMessage(error) }, { status: error.status });
    return responseForError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const viewer = await requireViewer(request);
    await enforceRateLimit(request, "booking-mutation", 90, 60, viewer.id);
    const parsed = updateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Review the updated booking details." }, { status: 400 });
    const db = await database();
    const existing = await db.prepare(`SELECT b.id,b.user_id AS userId,b.seat_id AS seatId,b.status,b.booking_date AS bookingDate,b.start_hour AS startHour,b.end_hour AS endHour,u.name AS userName,s.label AS seatLabel FROM bookings b JOIN users u ON u.id=b.user_id JOIN seats s ON s.id=b.seat_id WHERE b.id=?`).bind(parsed.data.id).first<ExistingBooking>();
    if (!existing) return Response.json({ error: "That booking could not be found." }, { status: 404 });
    if (existing.userId !== viewer.id && !isAdmin(viewer)) return Response.json({ error: "You are not authorised to modify this booking." }, { status: 403 });
    if (existing.status !== "confirmed") return Response.json({ error: "Only confirmed bookings can be modified." }, { status: 409 });
    if (!isAdmin(viewer)) {
      const policy = await db.prepare("SELECT cancellation_deadline_hours AS cancellationDeadlineHours FROM booking_policies WHERE organisation_id='org-uwa' LIMIT 1").first<{ cancellationDeadlineHours: number }>();
      const currentStart = new Date(`${existing.bookingDate}T${String(existing.startHour).padStart(2, "0")}:00:00+08:00`).getTime();
      if (currentStart - Date.now() < (policy?.cancellationDeadlineHours ?? 0) * 3_600_000) return Response.json({ error: `Bookings cannot be modified within ${policy?.cancellationDeadlineHours ?? 0} hours of their start time. Contact a workplace administrator if you need help.` }, { status: 409 });
    }
    const validated = await validateBooking({ ...parsed.data, userId: existing.userId }, viewer, existing.id);
    const period = periodLabel(parsed.data.startHour, parsed.data.endHour);
    const statements = [db.prepare("DELETE FROM booking_slots WHERE booking_id=?").bind(existing.id)];
    statements.push(db.prepare("UPDATE bookings SET seat_id=?,booking_date=?,start_hour=?,end_hour=?,period=?,admin_note=?,override_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(parsed.data.seatId, parsed.data.date, parsed.data.startHour, parsed.data.endHour, period, parsed.data.adminNote ?? null, parsed.data.overrideReason ?? null, existing.id));
    for (const hour of hourlySlots(parsed.data.startHour, parsed.data.endHour)) statements.push(db.prepare("INSERT INTO booking_slots (booking_id,seat_id,user_id,booking_date,hour) VALUES (?,?,?,?,?)").bind(existing.id, parsed.data.seatId, existing.userId, parsed.data.date, hour));
    statements.push(
      db.prepare("INSERT INTO notifications (id,user_id,type,title,message) VALUES (?,?,?,?,?)").bind(makeId("notification"), existing.userId, "booking_modified", "Booking updated", `${validated.seat.label} · ${parsed.data.date} · ${period}`),
      db.prepare("INSERT INTO audit_logs (id,acting_user_id,affected_user_id,action,entity_type,entity_id,previous_values,new_values,reason) VALUES (?,?,?,?,?,?,?,?,?)").bind(makeId("audit"), viewer.id, existing.userId, "booking.modified", "Booking", existing.id, JSON.stringify(existing), JSON.stringify({ seatId: parsed.data.seatId, date: parsed.data.date, startHour: parsed.data.startHour, endHour: parsed.data.endHour }), parsed.data.overrideReason ?? null),
    );
    await db.batch(statements);
    return Response.json({ message: `Booking moved to ${validated.seat.label}.` });
  } catch (error) {
    if (error instanceof Response) return Response.json({ error: await readResponseMessage(error) }, { status: error.status });
    return responseForError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const viewer = await requireViewer(request);
    await enforceRateLimit(request, "booking-mutation", 90, 60, viewer.id);
    const parsed = cancelSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Choose a valid booking to cancel." }, { status: 400 });
    const db = await database();
    const existing = await db.prepare(`SELECT b.id,b.user_id AS userId,b.seat_id AS seatId,b.status,b.booking_date AS bookingDate,b.start_hour AS startHour,b.end_hour AS endHour,u.name AS userName,s.label AS seatLabel FROM bookings b JOIN users u ON u.id=b.user_id JOIN seats s ON s.id=b.seat_id WHERE b.id=?`).bind(parsed.data.id).first<ExistingBooking>();
    if (!existing) return Response.json({ error: "That booking could not be found." }, { status: 404 });
    if (existing.userId !== viewer.id && !isAdmin(viewer)) return Response.json({ error: "You are not authorised to cancel this booking." }, { status: 403 });
    if (existing.status !== "confirmed") return Response.json({ error: "That booking is already closed." }, { status: 409 });
    const policy = await db.prepare("SELECT cancellation_deadline_hours AS cancellationDeadlineHours FROM booking_policies WHERE organisation_id='org-uwa' LIMIT 1").first<{ cancellationDeadlineHours: number }>();
    const startsAt = new Date(`${existing.bookingDate}T${String(existing.startHour).padStart(2, "0")}:00:00+08:00`).getTime();
    if (!isAdmin(viewer) && startsAt - Date.now() < (policy?.cancellationDeadlineHours ?? 0) * 3_600_000) return Response.json({ error: `Bookings cannot be cancelled within ${policy?.cancellationDeadlineHours ?? 0} hours of their start time. Contact a workplace administrator if you need help.` }, { status: 409 });
    await db.batch([
      db.prepare("INSERT INTO booking_cancellations (booking_id,cancelled_by) VALUES (?,?)").bind(existing.id, viewer.id),
      db.prepare("UPDATE bookings SET status='cancelled',cancelled_at=CURRENT_TIMESTAMP,cancelled_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='confirmed'").bind(viewer.id, existing.id),
      db.prepare("DELETE FROM booking_slots WHERE booking_id=?").bind(existing.id),
      db.prepare("INSERT INTO notifications (id,user_id,type,title,message) VALUES (?,?,?,?,?)").bind(makeId("notification"), existing.userId, "booking_cancelled", "Booking cancelled", `${existing.seatLabel} on ${existing.bookingDate} is now available to others.`),
      db.prepare("INSERT INTO audit_logs (id,acting_user_id,affected_user_id,action,entity_type,entity_id,previous_values,reason) VALUES (?,?,?,?,?,?,?,?)").bind(makeId("audit"), viewer.id, existing.userId, "booking.cancelled", "Booking", existing.id, JSON.stringify(existing), parsed.data.reason ?? null),
    ]);
    return Response.json({ message: `${existing.seatLabel} has been released.` });
  } catch (error) {
    if (error instanceof Response) return Response.json({ error: await readResponseMessage(error) }, { status: error.status });
    return responseForError(error);
  }
}
