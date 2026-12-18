import type { NextRequest } from "next/server";
import { getCurrentSession } from "@/lib/auth/session";
import { searchUsersByEmail } from "@/lib/store";

export async function GET(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const query = request.nextUrl.searchParams.get("q") ?? "";
  if (query.trim().length < 2) {
    return Response.json({ users: [] });
  }

  const users = await searchUsersByEmail(query, session.userId);
  return Response.json({ users });
}
