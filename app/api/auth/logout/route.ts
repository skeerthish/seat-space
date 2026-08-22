import { assertSameOrigin, clearSessionCookie, jsonError, revokeSession } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await revokeSession(request);
    return Response.json({ ok: true }, { headers: { "Set-Cookie": clearSessionCookie(request), "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
