import type { NextRequest } from "next/server";
import { getCurrentSession } from "@/lib/auth/session";
import { pushUserEvent } from "@/lib/presence";
import {
  createTransferRecord,
  getUserById,
  listPendingIncomingTransfers,
  touchUserLastSeen,
  upsertUser,
  type TransferFileSummary,
} from "@/lib/store";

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

  let body: {
    receiverId?: string;
    roomCode?: string;
    totalBytes?: number;
    files?: TransferFileSummary[];
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const receiverId = body.receiverId?.trim();
  const roomCode = body.roomCode?.trim().toUpperCase();
  const files = Array.isArray(body.files) ? body.files : [];
  const totalBytes = Number(body.totalBytes ?? 0);

  if (!receiverId || !roomCode || files.length === 0) {
    return Response.json(
      { error: "receiverId, roomCode, and at least one file are required." },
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

  const transfer = await createTransferRecord({
    roomCode,
    senderId: session.userId,
    receiverId,
    totalBytes,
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
}
