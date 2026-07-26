import { assertSameOrigin, clearSessionCookie } from "@/lib/auth";

export async function POST(request: Request) {
  assertSameOrigin(request);
  return Response.json({ ok: true }, { headers: { "Set-Cookie": clearSessionCookie(), "Cache-Control": "no-store" } });
}
