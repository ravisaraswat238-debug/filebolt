import type { NextRequest } from "next/server";
import {
  normalizeGmailAddress,
  setSessionCookie,
} from "@/lib/auth/session";
import { upsertUser } from "@/lib/store";

export async function POST(request: NextRequest) {
  let body: { email?: string; name?: string };
  try {
    body = (await request.json()) as { email?: string; name?: string };
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const email = normalizeGmailAddress(body.email ?? "");
  if (!email) {
    return Response.json(
      {
        error:
          "Please enter a valid Gmail address (ending in @gmail.com or @googlemail.com).",
      },
      { status: 400 },
    );
  }

  const rawName = (body.name ?? "").trim();
  const displayName = rawName || email.split("@")[0] || "Gmail User";

  const user = await upsertUser({
    email,
    name: displayName,
    authProvider: "gmail-local",
  });

  await setSessionCookie({
    userId: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    authProvider: user.authProvider,
  });

  return Response.json({ user });
}
