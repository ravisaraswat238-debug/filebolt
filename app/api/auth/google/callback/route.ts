import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import {
  isAuthSecretConfigured,
  isGoogleOAuthConfigured,
  setSessionCookie,
} from "@/lib/auth/session";
import { getAppOrigin } from "@/lib/security";
import { upsertUser } from "@/lib/store";

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(request: NextRequest) {
  const origin = getAppOrigin(request);

  if (!isGoogleOAuthConfigured()) {
    return Response.redirect(new URL("/login?error=oauth-unconfigured", origin));
  }

  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  if (oauthError || !code || !state) {
    return Response.redirect(new URL("/login?error=oauth-denied", origin));
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("filebolt_oauth_state")?.value;
  cookieStore.delete("filebolt_oauth_state");

  if (!expectedState || !safeEqual(expectedState, state)) {
    return Response.redirect(new URL("/login?error=invalid-state", origin));
  }

  const redirectUri = `${origin}/api/auth/google/callback`;
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      return Response.redirect(new URL("/login?error=token-exchange", origin));
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      return Response.redirect(new URL("/login?error=missing-token", origin));
    }

    const profileRes = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (!profileRes.ok) {
      return Response.redirect(new URL("/login?error=profile-fetch", origin));
    }

    const profile = (await profileRes.json()) as {
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!profile.email || profile.email_verified === false) {
      return Response.redirect(new URL("/login?error=unverified-email", origin));
    }

    const user = await upsertUser({
      email: profile.email,
      name: (profile.name || profile.email.split("@")[0] || "Google User").slice(
        0,
        80,
      ),
      avatarUrl: profile.picture ?? null,
      authProvider: "google-oauth",
    });

    if (process.env.NODE_ENV === "production" && !isAuthSecretConfigured()) {
      console.error(
        "FileBolt: AUTH_SECRET environment variable is missing in production.",
      );
      return Response.redirect(
        new URL("/login?error=missing-auth-secret", origin),
      );
    }

    await setSessionCookie({
      userId: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      authProvider: user.authProvider,
    });

    return Response.redirect(new URL("/", origin));
  } catch (err) {
    console.error("Google OAuth callback failed:", err);
    return Response.redirect(new URL("/login?error=oauth-network", origin));
  }
}
