import { isGoogleOAuthConfigured } from "@/lib/auth/session";
import { checkDatabaseHealth } from "@/lib/store";

export async function GET() {
  const dbStatus = await checkDatabaseHealth();
  const healthy = dbStatus !== "error";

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
      timestamp: new Date().toISOString(),
    },
    {
      status: healthy ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
