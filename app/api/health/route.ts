import { database } from "@/lib/database";

export async function GET() {
  try {
    const db = await database();
    const workspace = await db.prepare("SELECT f.level,(SELECT COUNT(*) FROM seats s WHERE s.floor_id=f.id AND s.archived_at IS NULL) AS seats FROM floors f WHERE f.id='floor-03' AND f.archived_at IS NULL").first<{ level: number; seats: number }>();
    if (workspace?.level !== 2 || workspace.seats !== 144) {
      return Response.json({ status: "degraded" }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("SeatSpace health check failed", error);
    return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
