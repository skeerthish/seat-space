import { samlMetadata } from "@/lib/sso";

export async function GET(request: Request) {
  return samlMetadata(request);
}
