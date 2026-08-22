import { canManageWorkplace, jsonError, requireViewer } from "@/lib/auth";
import { database } from "@/lib/database";
import { isIsoCalendarDate } from "@/lib/booking-rules.mjs";

function csvCell(value: unknown) {
  const original = String(value ?? "");
  const text = /^[=+\-@\t\r]/.test(original) ? `'${original}` : original;
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export async function GET(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (!canManageWorkplace(viewer)) return Response.json({ error: "Analytics permission is required." }, { status: 403 });
    const db = await database();
    const url = new URL(request.url);
    const from = url.searchParams.get("from") ?? "2000-01-01";
    const to = url.searchParams.get("to") ?? "2999-12-31";
    if (!isIsoCalendarDate(from) || !isIsoCalendarDate(to) || to < from) return Response.json({ error: "Choose a valid date range." }, { status: 400 });
    const rows = await db.prepare(`SELECT b.id,b.booking_date AS bookingDate,b.start_hour AS startHour,b.end_hour AS endHour,b.period,b.status,u.name AS employee,u.email,d.name AS department,t.name AS team,s.label AS seat,z.name AS zone,c.name AS createdBy FROM bookings b JOIN users u ON u.id=b.user_id JOIN users c ON c.id=b.created_by JOIN seats s ON s.id=b.seat_id JOIN zones z ON z.id=s.zone_id LEFT JOIN departments d ON d.id=u.department_id LEFT JOIN teams t ON t.id=u.team_id WHERE b.booking_date BETWEEN ? AND ? ORDER BY b.booking_date,b.start_hour`).bind(from, to).all<Record<string, unknown>>();
    const headers = ["Booking ID", "Date", "Start", "End", "Period", "Status", "Employee", "Email", "Department", "Team", "Seat", "Zone", "Created by"];
    const body = rows.results.map((row) => [row.id, row.bookingDate, row.startHour, row.endHour, row.period, row.status, row.employee, row.email, row.department, row.team, row.seat, row.zone, row.createdBy].map(csvCell).join(","));
    const csv = `\uFEFF${[headers.join(","), ...body].join("\r\n")}`;
    return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="seatspace-bookings-${from}-to-${to}.csv"`, "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
