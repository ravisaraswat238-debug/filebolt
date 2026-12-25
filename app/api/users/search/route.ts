import type { NextRequest } from "next/server";
import { getCurrentSession } from "@/lib/auth/session";
import { checkRateLimit, rateLimitResponse } from "@/lib/security";
import { searchUsersByEmail } from "@/lib/store";

export async function GET(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limit = checkRateLimit(`user-search:${session.userId}`, 60, 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  const rawQuery = request.nextUrl.searchParams.get("q") ?? "";
  const query = rawQuery.trim().slice(0, 100);
  if (query.length < 2) {
    return Response.json({ users: [] });
  }

  const users = await searchUsersByEmail(query, session.userId);
  return Response.json({ users });
}
