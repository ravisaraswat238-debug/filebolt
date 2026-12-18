import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import {
  isGoogleOAuthConfigured,
  setSessionCookie,
} from "@/lib/auth/session";
import { upsertUser } from "@/lib/store";

export async function GET(request: NextRequest) {
  if (!isGoogleOAuthConfigured()) {
    return Response.redirect(new URL("/login?error=oauth-unconfigured", request.url));
  }

  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  if (oauthError || !code || !state) {
    return Response.redirect(new URL("/login?error=oauth-denied", request.url));
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("filebolt_oauth_state")?.value;
  cookieStore.delete("filebolt_oauth_state");

  if (!expectedState || expectedState !== state) {
    return Response.redirect(new URL("/login?error=invalid-state", request.url));
  }

  const redirectUri = `${url.origin}/api/auth/google/callback`;
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    return Response.redirect(new URL("/login?error=token-exchange", request.url));
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    return Response.redirect(new URL("/login?error=missing-token", request.url));
  }

  const profileRes = await fetch(
    "https://openidconnect.googleapis.com/v1/userinfo",
    {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    },
  );

  if (!profileRes.ok) {
    return Response.redirect(new URL("/login?error=profile-fetch", request.url));
  }

  const profile = (await profileRes.json()) as {
    email?: string;
    name?: string;
    picture?: string;
  };

  if (!profile.email) {
    return Response.redirect(new URL("/login?error=missing-email", request.url));
  }

  const user = await upsertUser({
    email: profile.email,
    name: profile.name || profile.email.split("@")[0] || "Google User",
    avatarUrl: profile.picture ?? null,
    authProvider: "google-oauth",
  });

  await setSessionCookie({
    userId: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    authProvider: user.authProvider,
  });

  return Response.redirect(new URL("/", request.url));
}
