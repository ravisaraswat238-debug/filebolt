import {
  getCurrentSession,
  isGoogleOAuthConfigured,
} from "@/lib/auth/session";
import { hasDatabaseUrl } from "@/lib/store";

export async function GET() {
  const session = await getCurrentSession();
  return Response.json({
    user: session,
    googleOAuthEnabled: isGoogleOAuthConfigured(),
    storageMode: hasDatabaseUrl() ? "postgresql" : "memory-fallback",
  });
}
