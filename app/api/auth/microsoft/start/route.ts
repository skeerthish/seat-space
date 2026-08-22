import { startMicrosoft } from "@/lib/sso";

export async function GET(request: Request) {
  return startMicrosoft(request);
}
