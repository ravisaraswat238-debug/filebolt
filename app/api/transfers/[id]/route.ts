import type { NextRequest } from "next/server";
import { getCurrentSession } from "@/lib/auth/session";
import { pushUserEvent } from "@/lib/presence";
import {
  getTransferById,
  updateTransferStatus,
  type TransferStatus,
} from "@/lib/store";

const ALLOWED_STATUSES: TransferStatus[] = [
  "accepted",
  "declined",
  "completed",
  "cancelled",
];

const ALLOWED_TRANSITIONS: Record<TransferStatus, TransferStatus[]> = {
  pending: ["accepted", "declined", "cancelled"],
  accepted: ["completed", "cancelled"],
  declined: [],
  completed: [],
  cancelled: [],
};

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || id.length > 64) {
    return Response.json({ error: "Invalid transfer ID." }, { status: 400 });
  }

  const existing = await getTransferById(id);
  if (!existing) {
    return Response.json({ error: "Transfer not found." }, { status: 404 });
  }
  if (
    existing.senderId !== session.userId &&
    existing.receiverId !== session.userId
  ) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }
  return Response.json({ transfer: existing });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || id.length > 64) {
    return Response.json({ error: "Invalid transfer ID." }, { status: 400 });
  }

  let body: { status?: TransferStatus };
  try {
    body = (await request.json()) as { status?: TransferStatus };
  } catch {
    return Response.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (!body.status || !ALLOWED_STATUSES.includes(body.status)) {
    return Response.json({ error: "Invalid transfer status." }, { status: 400 });
  }

  const existing = await getTransferById(id);
  if (!existing) {
    return Response.json({ error: "Transfer not found." }, { status: 404 });
  }

  if (
    existing.senderId !== session.userId &&
    existing.receiverId !== session.userId
  ) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  if (
    (body.status === "accepted" || body.status === "declined") &&
    existing.receiverId !== session.userId
  ) {
    return Response.json(
      { error: "Only the recipient can accept or decline this transfer." },
      { status: 403 },
    );
  }

  const allowedNext = ALLOWED_TRANSITIONS[existing.status] ?? [];
  if (!allowedNext.includes(body.status)) {
    return Response.json(
      {
        error: `Cannot transition transfer from '${existing.status}' to '${body.status}'.`,
      },
      { status: 409 },
    );
  }

  const updated = await updateTransferStatus({
    transferId: id,
    actorUserId: session.userId,
    status: body.status,
  });

  if (!updated) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  const otherUserId =
    updated.senderId === session.userId ? updated.receiverId : updated.senderId;
  pushUserEvent(otherUserId, "transfer-status", updated);

  return Response.json({ transfer: updated });
}
