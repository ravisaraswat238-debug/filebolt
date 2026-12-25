import type { NextRequest } from "next/server";
import {
  isAuthSecretConfigured,
  isLocalAuthEnabled,
  normalizeGmailAddress,
  setSessionCookie,
} from "@/lib/auth/session";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/security";
import { AuthProviderConflictError, upsertUser } from "@/lib/store";

export async function POST(request: NextRequest) {
  if (!isLocalAuthEnabled()) {
    return Response.json(
      {
        error:
          "Local Gmail sign-in is disabled in production. Please sign in with Google.",
      },
      { status: 403 },
    );
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`auth-local:${ip}`, 15, 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  let body: { email?: unknown; name?: unknown };
  try {
    body = (await request.json()) as { email?: unknown; name?: unknown };
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const email =
    typeof body.email === "string" ? normalizeGmailAddress(body.email) : null;
  if (!email) {
    return Response.json(
      {
        error:
          "Please enter a valid Gmail address (ending in @gmail.com or @googlemail.com).",
      },
      { status: 400 },
    );
  }

  const rawName = typeof body.name === "string" ? body.name.trim() : "";
  const displayName = (rawName || email.split("@")[0] || "Gmail User").slice(
    0,
    80,
  );

  if (process.env.NODE_ENV === "production" && !isAuthSecretConfigured()) {
    return Response.json(
      {
        error:
          "Server configuration is missing AUTH_SECRET. Add it in your hosting environment variables and redeploy.",
      },
      { status: 503 },
    );
  }

  try {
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
  } catch (err) {
    if (err instanceof AuthProviderConflictError) {
      return Response.json({ error: err.message }, { status: 403 });
    }
    console.error("Local sign-in error:", err);
    return Response.json(
      { error: "Unable to sign in right now. Please try again." },
      { status: 500 },
    );
  }
}
