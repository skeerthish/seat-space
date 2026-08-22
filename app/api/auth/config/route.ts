import { providerConfiguration } from "@/lib/sso";

export async function GET(request: Request) {
  return Response.json(providerConfiguration(request), { headers: { "Cache-Control": "no-store" } });
}
