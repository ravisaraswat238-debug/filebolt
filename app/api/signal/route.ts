import type { NextRequest } from "next/server";
import type {
  PeerRole,
  RoomPeer,
  SignalEnvelope,
  SignalMessageType,
} from "@/lib/p2p/types";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/security";
import { listSignalMessagesSince, saveSignalMessage } from "@/lib/store";

const ALLOWED_SIGNAL_TYPES = new Set<SignalMessageType>([
  "offer",
  "answer",
  "ice-candidate",
  "ready",
  "bye",
]);
const MAX_SIGNAL_BODY_BYTES = 32 * 1024;

interface PeerRegistration {
  peerId: string;
  role: PeerRole;
  joinedAt: number;
  send: (event: string, data: unknown) => void;
  close: () => void;
}

type RoomMap = Map<string, Map<string, PeerRegistration>>;

const globalForSignal = globalThis as typeof globalThis & {
  __fileboltRooms?: RoomMap;
};

function getRooms(): RoomMap {
  if (!globalForSignal.__fileboltRooms) {
    globalForSignal.__fileboltRooms = new Map();
  }
  return globalForSignal.__fileboltRooms;
}

function normalizeRoomCode(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (cleaned.length < 4 || cleaned.length > 24) return null;
  return cleaned;
}

function listRoomPeers(roomPeers: Map<string, PeerRegistration>): RoomPeer[] {
  return Array.from(roomPeers.values()).map((peer) => ({
    peerId: peer.peerId,
    role: peer.role,
    joinedAt: peer.joinedAt,
  }));
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const room = normalizeRoomCode(url.searchParams.get("room"));
  const peerId = url.searchParams.get("peerId")?.trim();
  const mode = url.searchParams.get("mode");
  const roleParam = url.searchParams.get("role");
  const role: PeerRole = roleParam === "receiver" ? "receiver" : "sender";

  if (!room || !peerId || peerId.length > 64) {
    return Response.json(
      { error: "Valid 'room' and 'peerId' query parameters are required." },
      { status: 400 },
    );
  }

  if (mode === "poll") {
    const afterId = Number(url.searchParams.get("afterId") ?? "0") || 0;
    const messages = await listSignalMessagesSince({
      roomCode: room,
      recipientPeerId: peerId,
      afterId,
    });
    return Response.json({ messages });
  }

  const rooms = getRooms();
  let roomPeers = rooms.get(room);
  if (!roomPeers) {
    roomPeers = new Map();
    rooms.set(room, roomPeers);
  }

  // Replace any stale connection for the same peerId before registering.
  const existing = roomPeers.get(peerId);
  if (existing) {
    existing.close();
    roomPeers.delete(peerId);
  }

  const encoder = new TextEncoder();
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        const currentRoom = rooms.get(room);
        if (currentRoom?.get(peerId)?.send === sendEvent) {
          currentRoom.delete(peerId);
          for (const other of currentRoom.values()) {
            other.send("peer-left", { peerId, role });
          }
          if (currentRoom.size === 0) {
            rooms.delete(room);
          }
        }
        try {
          controller.close();
        } catch {
          // Stream may already be closed by client abort.
        }
      };

      const sendEvent = (event: string, data: unknown) => {
        if (closed) return;
        try {
          const chunk = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      const registration: PeerRegistration = {
        peerId,
        role,
        joinedAt: Date.now(),
        send: sendEvent,
        close: cleanup,
      };

      roomPeers!.set(peerId, registration);

      sendEvent("joined", {
        room,
        peerId,
        role,
        peers: listRoomPeers(roomPeers!),
      });

      for (const other of roomPeers!.values()) {
        if (other.peerId !== peerId) {
          other.send("peer-joined", {
            peerId,
            role,
            joinedAt: registration.joinedAt,
          });
        }
      }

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

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const limit = checkRateLimit(`signal-post:${ip}`, 180, 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (rawBody.length > MAX_SIGNAL_BODY_BYTES) {
    return Response.json(
      { error: "Signaling payload exceeds size limit." },
      { status: 413 },
    );
  }

  let body: SignalEnvelope;
  try {
    body = JSON.parse(rawBody) as SignalEnvelope;
  } catch {
    return Response.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const room = normalizeRoomCode(typeof body.room === "string" ? body.room : null);
  const from = typeof body.from === "string" ? body.from.trim() : "";
  const to =
    typeof body.to === "string" && body.to.trim() ? body.to.trim() : null;
  const role: PeerRole = body.role === "receiver" ? "receiver" : "sender";

  if (
    !room ||
    !from ||
    from.length > 64 ||
    (to && to.length > 64) ||
    !body.type ||
    !ALLOWED_SIGNAL_TYPES.has(body.type)
  ) {
    return Response.json(
      { error: "Valid 'room', 'from', and 'type' fields are required." },
      { status: 400 },
    );
  }

  const saved = await saveSignalMessage({
    roomCode: room,
    fromPeer: from,
    toPeer: to,
    role,
    type: body.type,
    payload: body.payload,
  });

  const rooms = getRooms();
  const roomPeers = rooms.get(room);
  if (!roomPeers || roomPeers.size === 0) {
    return Response.json({ ok: true, delivered: 0, id: saved.id });
  }

  let delivered = 0;
  for (const peer of roomPeers.values()) {
    if (peer.peerId === from) continue;
    if (to && peer.peerId !== to) continue;
    peer.send("signal", {
      id: saved.id,
      room,
      from,
      to: peer.peerId,
      role,
      type: body.type,
      payload: body.payload,
    });
    delivered += 1;
  }

  return Response.json({ ok: true, delivered, id: saved.id });
}
