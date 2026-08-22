import { startSaml } from "@/lib/sso";

export async function GET(request: Request) {
  return startSaml(request);
}
