import type { NextRequest } from "next/server";
import { getCurrentSession } from "@/lib/auth/session";
import { pushUserEvent } from "@/lib/presence";
import { checkRateLimit, rateLimitResponse } from "@/lib/security";
import {
  createTransferRecord,
  getUserById,
  listPendingIncomingTransfers,
  touchUserLastSeen,
  upsertUser,
  type TransferFileSummary,
} from "@/lib/store";

const MAX_FILES_PER_TRANSFER = 500;
const ROOM_CODE_PATTERN = /^[A-Z0-9-]{4,24}$/;

function sanitizeFiles(raw: unknown): TransferFileSummary[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_FILES_PER_TRANSFER) {
    return null;
  }

  const cleaned: TransferFileSummary[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const candidate = item as Record<string, unknown>;
    const name = typeof candidate.name === "string" ? candidate.name.trim() : "";
    const relativePath =
      typeof candidate.relativePath === "string"
        ? candidate.relativePath.trim()
        : name;
    const size = Number(candidate.size);
    const mimeType =
      typeof candidate.mimeType === "string"
        ? candidate.mimeType.trim().slice(0, 128)
        : "application/octet-stream";

    if (
      !name ||
      name.length > 255 ||
      !relativePath ||
      relativePath.length > 1024 ||
      !Number.isFinite(size) ||
      size < 0 ||
      size > Number.MAX_SAFE_INTEGER
    ) {
      return null;
    }

    cleaned.push({
      name,
      relativePath,
      size: Math.trunc(size),
      mimeType: mimeType || "application/octet-stream",
    });
  }

  return cleaned;
}

export async function GET() {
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
  return Response.json({ pending });
}

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limit = checkRateLimit(`transfer-create:${session.userId}`, 30, 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  let body: {
    receiverId?: unknown;
    roomCode?: unknown;
    files?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const receiverId =
    typeof body.receiverId === "string" ? body.receiverId.trim() : "";
  const roomCode =
    typeof body.roomCode === "string"
      ? body.roomCode.trim().toUpperCase()
      : "";
  const files = sanitizeFiles(body.files);

  if (
    !receiverId ||
    receiverId.length > 64 ||
    !ROOM_CODE_PATTERN.test(roomCode) ||
    !files
  ) {
    return Response.json(
      {
        error:
          "Valid receiverId, roomCode, and between 1 and 500 valid files are required.",
      },
      { status: 400 },
    );
  }

  const computedTotalBytes = files.reduce((sum, file) => sum + file.size, 0);
  if (!Number.isSafeInteger(computedTotalBytes) || computedTotalBytes < 0) {
    return Response.json(
      { error: "Total payload size is invalid." },
      { status: 400 },
    );
  }

  if (receiverId === session.userId) {
    return Response.json(
      { error: "Select a different user to send files to." },
      { status: 400 },
    );
  }

  const receiver = await getUserById(receiverId);
  if (!receiver) {
    return Response.json(
      { error: "Selected recipient was not found." },
      { status: 404 },
    );
  }

  try {
    const transfer = await createTransferRecord({
      roomCode,
      senderId: session.userId,
      receiverId,
      totalBytes: computedTotalBytes,
      files,
    });

    const deliveredStreams = pushUserEvent(
      receiverId,
      "incoming-transfer",
      transfer,
    );

    return Response.json({
      transfer,
      recipientOnline: deliveredStreams > 0,
    });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "P2002") {
      return Response.json(
        { error: "Room code collision. Please try sending again." },
        { status: 409 },
      );
    }
    console.error("Failed to create transfer:", err);
    return Response.json(
      { error: "Failed to create transfer request. Please try again." },
      { status: 500 },
    );
  }
}
