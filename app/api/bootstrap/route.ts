import { requireViewer, jsonError, canManageWorkplace } from "@/lib/auth";
import { completeElapsedBookings, database, todayInPerth } from "@/lib/database";
import { analyticsFromBookings } from "@/lib/analytics.mjs";
import { isIsoCalendarDate } from "@/lib/booking-rules.mjs";

type SeatRow = {
  id: string; label: string; x: number; y: number; status: string; deskType: string;
  accessible: number; monitorCount: number; dockingStation: number; standingDesk: number;
  windowSeat: number; quietArea: number; notes: string; zoneId: string; zone: string; favourite: number;
};
type BookingRow = {
  id: string; userId: string; seatId: string; bookingDate: string; startHour: number; endHour: number;
  period: string; status: string; createdBy: string; adminNote: string | null; createdAt: string;
  userName: string; email: string; avatarColour: string; privacyMode: string; departmentId: string | null;
  department: string | null; team: string | null; seatLabel: string; zone: string; creatorName: string;
};
type BlockRow = { id: string; seatId: string; reason: string; startsOn: string; endsOn: string };
type MaintenanceRow = { id: string; seatId: string; seatLabel: string; description: string; status: string; reportedBy: string; reporterName: string; createdAt: string };
type AnalyticsBooking = BookingRow & { zoneId: string };
type PersonRow = { id: string; name: string; email: string; role: string; jobTitle: string; avatarColour: string; privacyMode: string; departmentId: string | null; department: string | null; team: string | null; disabledAt: string | null };

function safeName(row: BookingRow, viewer: Awaited<ReturnType<typeof requireViewer>>) {
  if (row.userId === viewer.id || canManageWorkplace(viewer) || row.privacyMode === "visible") return row.userName;
  if (row.privacyMode === "team_only" && row.departmentId === viewer.departmentId) return row.userName;
  return "Reserved";
}

function isoOffset(date: string, amount: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  try {
    const viewer = await requireViewer(request);
    const url = new URL(request.url);
    const today = todayInPerth();
    const date = url.searchParams.get("date") ?? today;
    const startHour = Number(url.searchParams.get("start") ?? 8);
    const endHour = Number(url.searchParams.get("end") ?? 18);
    if (!isIsoCalendarDate(date) || !Number.isInteger(startHour) || !Number.isInteger(endHour) || startHour < 0 || endHour > 24 || startHour >= endHour) {
      return Response.json({ error: "Choose a valid date and booking period." }, { status: 400 });
    }
    const db = await database();
    await completeElapsedBookings(db);
    const [seatResult, dateBookingsResult, blocksResult, ownBookingsResult, peopleResult, notificationsResult, analyticsResult, policy, location, floor, zonesResult] = await Promise.all([
      db.prepare(`SELECT s.id,s.label,s.x,s.y,s.status,s.desk_type AS deskType,s.accessible,s.monitor_count AS monitorCount,s.docking_station AS dockingStation,s.standing_desk AS standingDesk,s.window_seat AS windowSeat,s.quiet_area AS quietArea,s.notes,s.zone_id AS zoneId,z.name AS zone,CASE WHEN fs.user_id IS NULL THEN 0 ELSE 1 END AS favourite FROM seats s JOIN zones z ON z.id=s.zone_id LEFT JOIN favourite_seats fs ON fs.seat_id=s.id AND fs.user_id=? WHERE s.floor_id='floor-03' AND s.archived_at IS NULL ORDER BY s.label`).bind(viewer.id).all<SeatRow>(),
      db.prepare(`SELECT b.id,b.user_id AS userId,b.seat_id AS seatId,b.booking_date AS bookingDate,b.start_hour AS startHour,b.end_hour AS endHour,b.period,b.status,b.created_by AS createdBy,b.admin_note AS adminNote,b.created_at AS createdAt,u.name AS userName,u.email,u.avatar_colour AS avatarColour,u.privacy_mode AS privacyMode,u.department_id AS departmentId,d.name AS department,t.name AS team,s.label AS seatLabel,z.name AS zone,c.name AS creatorName FROM bookings b JOIN users u ON u.id=b.user_id JOIN users c ON c.id=b.created_by JOIN seats s ON s.id=b.seat_id JOIN zones z ON z.id=s.zone_id LEFT JOIN departments d ON d.id=u.department_id LEFT JOIN teams t ON t.id=u.team_id WHERE b.booking_date=? AND b.status='confirmed' AND b.start_hour < ? AND b.end_hour > ? ORDER BY b.start_hour,u.name`).bind(date, endHour, startHour).all<BookingRow>(),
      db.prepare(`SELECT id,seat_id AS seatId,reason,starts_on AS startsOn,ends_on AS endsOn FROM seat_blocks WHERE archived_at IS NULL AND starts_on<=? AND ends_on>=?`).bind(date, date).all<BlockRow>(),
      db.prepare(`SELECT b.id,b.user_id AS userId,b.seat_id AS seatId,b.booking_date AS bookingDate,b.start_hour AS startHour,b.end_hour AS endHour,b.period,b.status,b.created_by AS createdBy,b.admin_note AS adminNote,b.created_at AS createdAt,u.name AS userName,u.email,u.avatar_colour AS avatarColour,u.privacy_mode AS privacyMode,u.department_id AS departmentId,d.name AS department,t.name AS team,s.label AS seatLabel,z.name AS zone,c.name AS creatorName FROM bookings b JOIN users u ON u.id=b.user_id JOIN users c ON c.id=b.created_by JOIN seats s ON s.id=b.seat_id JOIN zones z ON z.id=s.zone_id LEFT JOIN departments d ON d.id=u.department_id LEFT JOIN teams t ON t.id=u.team_id WHERE b.user_id=? ORDER BY b.booking_date DESC,b.start_hour DESC LIMIT 120`).bind(viewer.id).all<BookingRow>(),
      db.prepare(`SELECT u.id,u.name,u.email,u.role,u.job_title AS jobTitle,u.avatar_colour AS avatarColour,u.privacy_mode AS privacyMode,u.department_id AS departmentId,u.disabled_at AS disabledAt,d.name AS department,t.name AS team FROM users u LEFT JOIN departments d ON d.id=u.department_id LEFT JOIN teams t ON t.id=u.team_id WHERE u.archived_at IS NULL ORDER BY u.name`).all<PersonRow>(),
      db.prepare(`SELECT id,type,title,message,read_at AS readAt,created_at AS createdAt FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 60`).bind(viewer.id).all(),
      db.prepare(`SELECT b.id,b.user_id AS userId,b.seat_id AS seatId,b.booking_date AS bookingDate,b.start_hour AS startHour,b.end_hour AS endHour,b.period,b.status,b.created_by AS createdBy,b.admin_note AS adminNote,b.created_at AS createdAt,u.name AS userName,u.email,u.avatar_colour AS avatarColour,u.privacy_mode AS privacyMode,u.department_id AS departmentId,d.name AS department,t.name AS team,s.label AS seatLabel,s.zone_id AS zoneId,z.name AS zone,c.name AS creatorName FROM bookings b JOIN users u ON u.id=b.user_id JOIN users c ON c.id=b.created_by JOIN seats s ON s.id=b.seat_id JOIN zones z ON z.id=s.zone_id LEFT JOIN departments d ON d.id=u.department_id LEFT JOIN teams t ON t.id=u.team_id WHERE b.booking_date>=? AND b.booking_date<=? ORDER BY b.booking_date`).bind(isoOffset(today, -89), today).all<AnalyticsBooking>(),
      db.prepare(`SELECT max_duration_hours AS maxDurationHours,max_days_advance AS maxDaysAdvance,max_active_bookings AS maxActiveBookings,opening_hour AS openingHour,closing_hour AS closingHour,cancellation_deadline_hours AS cancellationDeadlineHours,allow_weekends AS allowWeekends,allow_recurring AS allowRecurring,updated_at AS updatedAt FROM booking_policies WHERE organisation_id='org-uwa' LIMIT 1`).first(),
      db.prepare(`SELECT l.id,l.name,l.city,l.timezone,b.name AS building,b.address FROM office_locations l JOIN buildings b ON b.location_id=l.id WHERE l.id='loc-crawley'`).first(),
      db.prepare(`SELECT id,name,level,floor_plan_url AS floorPlanUrl,map_width AS mapWidth,map_height AS mapHeight FROM floors WHERE id='floor-03'`).first(),
      db.prepare(`SELECT id,name,type,department_id AS departmentId FROM zones WHERE floor_id='floor-03' ORDER BY name`).all(),
    ]);

    const dateBookings = dateBookingsResult.results;
    const bookingBySeat = new Map(dateBookings.map((booking) => [booking.seatId, booking]));
    const blockBySeat = new Map(blocksResult.results.map((block) => [block.seatId, block]));
    const seats = seatResult.results.map((seat) => {
      const booking = bookingBySeat.get(seat.id);
      const block = blockBySeat.get(seat.id);
      const computedStatus = block ? "blocked" : booking ? "booked" : seat.status;
      return {
        ...seat,
        accessible: Boolean(seat.accessible), dockingStation: Boolean(seat.dockingStation), standingDesk: Boolean(seat.standingDesk),
        windowSeat: Boolean(seat.windowSeat), quietArea: Boolean(seat.quietArea), favourite: Boolean(seat.favourite), status: computedStatus,
        booking: booking ? { id: booking.id, userId: booking.userId, name: safeName(booking, viewer), avatarColour: booking.avatarColour, period: booking.period, startHour: booking.startHour, endHour: booking.endHour } : null,
        block: block ?? null,
      };
    });
    const people = peopleResult.results.filter((person) => viewer.role === "admin" || !person.disabledAt).map((person) => {
      const personBooking = dateBookings.find((booking) => booking.userId === person.id);
      const visible = person.id === viewer.id || canManageWorkplace(viewer) || person.privacyMode === "visible" || (person.privacyMode === "team_only" && person.departmentId === viewer.departmentId);
      return { ...person, booking: personBooking && visible ? { seatId: personBooking.seatId, seatLabel: personBooking.seatLabel, zone: personBooking.zone, period: personBooking.period } : personBooking ? { private: true } : null };
    });
    const analytics = analyticsFromBookings(analyticsResult.results, seats.length, today, Boolean((policy as { allowWeekends?: number } | null)?.allowWeekends));
    const bookedSeatIds = new Set(dateBookings.map((booking) => booking.seatId));
    const allBookings = canManageWorkplace(viewer)
      ? await db.prepare(`SELECT b.id,b.user_id AS userId,b.booking_date AS bookingDate,b.start_hour AS startHour,b.end_hour AS endHour,b.period,b.status,b.created_by AS createdBy,b.admin_note AS adminNote,u.name AS userName,u.email,s.label AS seatLabel,z.name AS zone,c.name AS creatorName FROM bookings b JOIN users u ON u.id=b.user_id JOIN users c ON c.id=b.created_by JOIN seats s ON s.id=b.seat_id JOIN zones z ON z.id=s.zone_id ORDER BY b.booking_date DESC,b.start_hour DESC LIMIT 240`).all()
      : { results: [] };
    const audit = canManageWorkplace(viewer)
      ? await db.prepare(`SELECT a.id,a.action,a.entity_type AS entityType,a.entity_id AS entityId,a.reason,a.created_at AS createdAt,u.name AS actingUser,au.name AS affectedUser FROM audit_logs a JOIN users u ON u.id=a.acting_user_id LEFT JOIN users au ON au.id=a.affected_user_id ORDER BY a.created_at DESC LIMIT 100`).all()
      : { results: [] };
    const maintenance = canManageWorkplace(viewer)
      ? await db.prepare(`SELECT m.id,m.seat_id AS seatId,s.label AS seatLabel,m.description,m.status,m.reported_by AS reportedBy,u.name AS reporterName,m.created_at AS createdAt FROM maintenance_reports m JOIN seats s ON s.id=m.seat_id JOIN users u ON u.id=m.reported_by WHERE m.status='open' ORDER BY m.created_at DESC LIMIT 100`).all<MaintenanceRow>()
      : { results: [] };
    const unavailable = seats.filter((seat) => ["unavailable", "maintenance", "blocked"].includes(seat.status)).length;
    return Response.json({
      viewer, today, selectedDate: date, selectedPeriod: { startHour, endHour }, location, floor, zones: zonesResult.results, policy,
      seats, bookings: ownBookingsResult.results, allBookings: allBookings.results, people, notifications: notificationsResult.results,
      analytics, audit: audit.results, maintenance: maintenance.results,
      overview: { bookedNow: bookedSeatIds.size, capacity: seats.length, available: seats.filter((seat) => seat.status === "available").length, unavailable, occupancy: seats.length ? Math.round((bookedSeatIds.size / seats.length) * 100) : 0 },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
