import { finishSaml } from "@/lib/sso";

export async function POST(request: Request) {
  return finishSaml(request);
}
