import { z } from "zod";
import { assertSameOrigin, createSession, enforceRateLimit, isDevelopmentAuthEnabled, jsonError, sessionCookie } from "@/lib/auth";
import { devUsers, getViewer } from "@/lib/database";

const loginSchema = z.object({ userId: z.string().min(1).max(80) });

export async function GET(request: Request) {
  try {
    if (!isDevelopmentAuthEnabled(request)) return Response.json({ error: "Local development sign-in is disabled." }, { status: 404 });
    const result = await devUsers();
    return Response.json({ users: result.results }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    if (!isDevelopmentAuthEnabled(request)) return Response.json({ error: "Local development sign-in is disabled." }, { status: 404 });
    await enforceRateLimit(request, "development-login", 10, 600);
    const parsed = loginSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Select a development account." }, { status: 400 });
    const viewer = await getViewer(parsed.data.userId);
    if (!viewer) return Response.json({ error: "That development account does not exist." }, { status: 404 });
    if (viewer.disabledAt) return Response.json({ error: "This account has been disabled." }, { status: 403 });
    const dbModule = await import("@/lib/database");
    const db = await dbModule.database();
    await db.batch([
      db.prepare("UPDATE authentication_identities SET last_login_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND provider='development'").bind(viewer.id),
      db.prepare("INSERT INTO audit_logs (id,acting_user_id,affected_user_id,action,entity_type,entity_id,new_values) VALUES (?,?,?,?,?,?,?)").bind(dbModule.makeId("audit"), viewer.id, viewer.id, "user.login", "User", viewer.id, JSON.stringify({ provider: "development" })),
    ]);
    const token = await createSession(viewer.id, "development");
    return Response.json({ viewer }, { headers: { "Set-Cookie": sessionCookie(token, request), "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
