import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { getCurrentSession } from "@/lib/auth/session";
import { registerUserStream } from "@/lib/presence";
import {
  getUserById,
  listPendingIncomingTransfers,
  touchUserLastSeen,
  upsertUser,
} from "@/lib/store";

export async function GET(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const existing = await getUserById(session.userId);
  if (!existing) {
    await upsertUser({
      id: session.userId,
      email: session.email,
      name: session.name,
      avatarUrl: session.avatarUrl,
      authProvider: session.authProvider,
    });
  } else {
    await touchUserLastSeen(session.userId);
  }

  const pending = await listPendingIncomingTransfers(session.userId);
  const connectionId = crypto.randomUUID();
  const encoder = new TextEncoder();
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let closed = false;
  let unregister: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        unregister?.();
        unregister = null;
        try {
          controller.close();
        } catch {
          // Stream may already be closed.
        }
      };

      const sendEvent = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          cleanup();
        }
      };

      unregister = registerUserStream({
        connectionId,
        userId: session.userId,
        send: sendEvent,
        close: cleanup,
      });

      sendEvent("snapshot", {
        userId: session.userId,
        pendingTransfers: pending,
      });

      heartbeatTimer = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": keepalive\n\n"));
        } catch {
          cleanup();
        }
      }, 15_000);

      request.signal.addEventListener("abort", cleanup, { once: true });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
