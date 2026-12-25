import {
  getCurrentSession,
  isGoogleOAuthConfigured,
  isLocalAuthEnabled,
} from "@/lib/auth/session";
import { hasDatabaseUrl } from "@/lib/store";

export async function GET() {
  const session = await getCurrentSession();
  return Response.json({
    user: session,
    googleOAuthEnabled: isGoogleOAuthConfigured(),
    localAuthEnabled: isLocalAuthEnabled(),
    storageMode: hasDatabaseUrl() ? "postgresql" : "memory-fallback",
  });
}
