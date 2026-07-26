import { getViewer, type Viewer } from "./database";

const COOKIE_NAME = "seatspace_session";

export function sessionUserId(request: Request) {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export async function requireViewer(request: Request): Promise<Viewer> {
  const viewer = await getViewer(sessionUserId(request));
  if (!viewer) throw new Response("Authentication required", { status: 401 });
  if (viewer.disabledAt) throw new Response("This account has been disabled", { status: 403 });
  return viewer;
}

export function sessionCookie(userId: string) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE_NAME}=${encodeURIComponent(userId)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800${secure}`;
}

export function clearSessionCookie() {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const requestOrigin = new URL(request.url).origin;
  if (origin !== requestOrigin) throw new Response("Invalid request origin", { status: 403 });
}

export function canManageWorkplace(viewer: Viewer) {
  return viewer.role === "admin" || viewer.role === "workplace_manager";
}

export function isAdmin(viewer: Viewer) {
  return viewer.role === "admin";
}

export function jsonError(error: unknown) {
  if (error instanceof Response) return error;
  console.error("SeatSpace request failed", error);
  return Response.json({ error: "We couldn’t complete that request. Please try again." }, { status: 500 });
}
