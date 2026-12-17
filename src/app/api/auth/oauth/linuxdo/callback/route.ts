import { LINUXDO_CLOSED_MESSAGE } from "@/lib/auth/access-policy";
import { jsonError } from "@/lib/server/http";

export async function GET() {
  return jsonError(LINUXDO_CLOSED_MESSAGE, 403);
}
