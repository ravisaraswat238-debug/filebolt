import {
  isAuthSecretConfigured,
  isGoogleOAuthConfigured,
} from "@/lib/auth/session";
import { checkDatabaseHealth } from "@/lib/store";

export async function GET() {
  const dbStatus = await checkDatabaseHealth();
  const authSecretReady =
    process.env.NODE_ENV !== "production" || isAuthSecretConfigured();
  const healthy = dbStatus !== "error" && authSecretReady;

  return Response.json(
    {
      status: healthy ? "ok" : "degraded",
      storage:
        dbStatus === "memory"
          ? "memory-fallback"
          : dbStatus === "ok"
            ? "postgresql"
            : "postgresql-unreachable",
      oauthConfigured: isGoogleOAuthConfigured(),
      authSecretConfigured: authSecretReady,
      timestamp: new Date().toISOString(),
    },
    {
      status: healthy ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
