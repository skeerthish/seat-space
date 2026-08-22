import { finishMicrosoft } from "@/lib/sso";

export async function GET(request: Request) {
  return finishMicrosoft(request);
}
