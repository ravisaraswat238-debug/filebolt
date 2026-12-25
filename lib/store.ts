import crypto from "node:crypto";
import type { Prisma, PrismaClient } from "@/lib/generated/prisma";
import { isUserOnline } from "@/lib/presence";

export type AuthProviderKind = "google-oauth" | "gmail-local";
export type TransferStatus =
  | "pending"
  | "accepted"
  | "declined"
  | "completed"
  | "cancelled";

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  authProvider: AuthProviderKind;
  createdAt: string;
  lastSeenAt: string;
}

export interface UserSearchResult extends UserRecord {
  online: boolean;
}

export interface TransferFileSummary {
  name: string;
  relativePath: string;
  size: number;
  mimeType: string;
}

export interface TransferRequestRecord {
  id: string;
  roomCode: string;
  senderId: string;
  receiverId: string;
  status: TransferStatus;
  totalBytes: number;
  fileCount: number;
  files: TransferFileSummary[];
  createdAt: string;
  updatedAt: string;
  sender: {
    id: string;
    email: string;
    name: string;
    avatarUrl: string | null;
  };
  receiver: {
    id: string;
    email: string;
    name: string;
    avatarUrl: string | null;
  };
}

interface MemorySignalMessage {
  id: number;
  roomCode: string;
  fromPeer: string;
  toPeer: string | null;
  role: string;
  type: string;
  payload: unknown;
  createdAt: number;
}

interface MemoryDb {
  usersById: Map<string, UserRecord>;
  usersByEmail: Map<string, string>;
  transfersById: Map<string, TransferRequestRecord>;
  signalsByRoom: Map<string, MemorySignalMessage[]>;
  signalSeq: number;
}

const globalForDb = globalThis as typeof globalThis & {
  __fileboltPrisma?: PrismaClient;
  __fileboltMemoryDb?: MemoryDb;
};

export class AuthProviderConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthProviderConflictError";
  }
}

export function hasDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export async function checkDatabaseHealth(): Promise<"ok" | "error" | "memory"> {
  if (!hasDatabaseUrl()) return "memory";
  try {
    const prisma = await getPrisma();
    await prisma.$queryRaw`SELECT 1`;
    return "ok";
  } catch {
    return "error";
  }
}

const SIGNAL_TTL_MS = 60 * 60 * 1000; // 1 hour
let lastSignalPruneAt = 0;

async function getPrisma(): Promise<PrismaClient> {
  if (!globalForDb.__fileboltPrisma) {
    const { PrismaClient: ClientCtor } = await import("@/lib/generated/prisma");
    globalForDb.__fileboltPrisma = new ClientCtor();
  }
  return globalForDb.__fileboltPrisma;
}

function getMemoryDb(): MemoryDb {
  if (!globalForDb.__fileboltMemoryDb) {
    globalForDb.__fileboltMemoryDb = {
      usersById: new Map(),
      usersByEmail: new Map(),
      transfersById: new Map(),
      signalsByRoom: new Map(),
      signalSeq: 0,
    };
  }
  return globalForDb.__fileboltMemoryDb;
}

function mapPrismaUser(user: {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  authProvider: string;
  createdAt: Date;
  lastSeenAt: Date;
}): UserRecord {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    authProvider:
      user.authProvider === "google-oauth" ? "google-oauth" : "gmail-local",
    createdAt: user.createdAt.toISOString(),
    lastSeenAt: user.lastSeenAt.toISOString(),
  };
}

function mapPrismaTransfer(row: {
  id: string;
  roomCode: string;
  senderId: string;
  receiverId: string;
  status: string;
  totalBytes: bigint;
  fileCount: number;
  filesJson: Prisma.JsonValue;
  createdAt: Date;
  updatedAt: Date;
  sender: { id: string; email: string; name: string; avatarUrl: string | null };
  receiver: { id: string; email: string; name: string; avatarUrl: string | null };
}): TransferRequestRecord {
  const files = Array.isArray(row.filesJson)
    ? (row.filesJson as unknown as TransferFileSummary[])
    : [];

  return {
    id: row.id,
    roomCode: row.roomCode,
    senderId: row.senderId,
    receiverId: row.receiverId,
    status: row.status as TransferStatus,
    totalBytes: Number(row.totalBytes),
    fileCount: row.fileCount,
    files,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    sender: row.sender,
    receiver: row.receiver,
  };
}

export async function upsertUser(input: {
  id?: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  authProvider: AuthProviderKind;
}): Promise<UserRecord> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim() || email.split("@")[0] || "User";

  if (hasDatabaseUrl()) {
    const prisma = await getPrisma();
    if (input.authProvider === "gmail-local") {
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing && existing.authProvider === "google-oauth") {
        throw new AuthProviderConflictError(
          "This account is protected by Google sign-in. Please continue with Google.",
        );
      }
    }
    const row = await prisma.user.upsert({
      where: { email },
      update: {
        name,
        avatarUrl: input.avatarUrl ?? undefined,
        authProvider: input.authProvider,
        lastSeenAt: new Date(),
      },
      create: {
        ...(input.id ? { id: input.id } : {}),
        email,
        name,
        avatarUrl: input.avatarUrl ?? null,
        authProvider: input.authProvider,
      },
    });
    return mapPrismaUser(row);
  }

  const mem = getMemoryDb();
  const existingId = mem.usersByEmail.get(email);
  const now = new Date().toISOString();
  if (existingId) {
    const existing = mem.usersById.get(existingId)!;
    if (
      input.authProvider === "gmail-local" &&
      existing.authProvider === "google-oauth"
    ) {
      throw new AuthProviderConflictError(
        "This account is protected by Google sign-in. Please continue with Google.",
      );
    }
    const updated: UserRecord = {
      ...existing,
      name,
      avatarUrl: input.avatarUrl ?? existing.avatarUrl,
      authProvider: input.authProvider,
      lastSeenAt: now,
    };
    mem.usersById.set(existingId, updated);
    return updated;
  }

  const id = input.id || `usr_${crypto.randomUUID().slice(0, 12)}`;
  const created: UserRecord = {
    id,
    email,
    name,
    avatarUrl: input.avatarUrl ?? null,
    authProvider: input.authProvider,
    createdAt: now,
    lastSeenAt: now,
  };
  mem.usersById.set(id, created);
  mem.usersByEmail.set(email, id);
  return created;
}

export async function getUserById(id: string): Promise<UserRecord | null> {
  if (hasDatabaseUrl()) {
    const prisma = await getPrisma();
    const row = await prisma.user.findUnique({ where: { id } });
    return row ? mapPrismaUser(row) : null;
  }
  return getMemoryDb().usersById.get(id) ?? null;
}

export async function touchUserLastSeen(id: string): Promise<void> {
  if (hasDatabaseUrl()) {
    const prisma = await getPrisma();
    await prisma.user
      .update({
        where: { id },
        data: { lastSeenAt: new Date() },
      })
      .catch(() => {});
    return;
  }
  const existing = getMemoryDb().usersById.get(id);
  if (existing) {
    existing.lastSeenAt = new Date().toISOString();
  }
}

export async function searchUsersByEmail(
  query: string,
  excludeUserId: string,
): Promise<UserSearchResult[]> {
  const normalized = query.trim().toLowerCase();
  if (normalized.length < 2) return [];

  let rows: UserRecord[];
  if (hasDatabaseUrl()) {
    const prisma = await getPrisma();
    const dbRows = await prisma.user.findMany({
      where: {
        id: { not: excludeUserId },
        OR: [
          { email: { contains: normalized, mode: "insensitive" } },
          { name: { contains: normalized, mode: "insensitive" } },
        ],
      },
      orderBy: { lastSeenAt: "desc" },
      take: 12,
    });
    rows = dbRows.map(mapPrismaUser);
  } else {
    rows = Array.from(getMemoryDb().usersById.values())
      .filter(
        (u) =>
          u.id !== excludeUserId &&
          (u.email.toLowerCase().includes(normalized) ||
            u.name.toLowerCase().includes(normalized)),
      )
      .slice(0, 12);
  }

  const nowMs = Date.now();
  return rows
    .map((user) => ({
      ...user,
      online:
        isUserOnline(user.id) ||
        nowMs - Date.parse(user.lastSeenAt) < 45_000,
    }))
    .sort((a, b) => Number(b.online) - Number(a.online));
}

export async function createTransferRecord(input: {
  roomCode: string;
  senderId: string;
  receiverId: string;
  totalBytes: number;
  files: TransferFileSummary[];
}): Promise<TransferRequestRecord> {
  if (hasDatabaseUrl()) {
    const prisma = await getPrisma();
    const safeTotalBytes = Math.trunc(Math.max(0, input.totalBytes));
    const row = await prisma.transfer.create({
      data: {
        roomCode: input.roomCode,
        senderId: input.senderId,
        receiverId: input.receiverId,
        status: "pending",
        totalBytes: BigInt(safeTotalBytes),
        fileCount: input.files.length,
        filesJson: input.files as unknown as Prisma.InputJsonValue,
      },
      include: {
        sender: { select: { id: true, email: true, name: true, avatarUrl: true } },
        receiver: { select: { id: true, email: true, name: true, avatarUrl: true } },
      },
    });
    return mapPrismaTransfer(row);
  }

  const mem = getMemoryDb();
  const sender = mem.usersById.get(input.senderId);
  const receiver = mem.usersById.get(input.receiverId);
  if (!sender || !receiver) {
    throw new Error("Sender or receiver account was not found.");
  }

  const now = new Date().toISOString();
  const record: TransferRequestRecord = {
    id: `tx_${crypto.randomUUID().slice(0, 12)}`,
    roomCode: input.roomCode,
    senderId: input.senderId,
    receiverId: input.receiverId,
    status: "pending",
    totalBytes: input.totalBytes,
    fileCount: input.files.length,
    files: input.files,
    createdAt: now,
    updatedAt: now,
    sender: {
      id: sender.id,
      email: sender.email,
      name: sender.name,
      avatarUrl: sender.avatarUrl,
    },
    receiver: {
      id: receiver.id,
      email: receiver.email,
      name: receiver.name,
      avatarUrl: receiver.avatarUrl,
    },
  };
  mem.transfersById.set(record.id, record);
  return record;
}

export async function getTransferById(
  transferId: string,
): Promise<TransferRequestRecord | null> {
  if (hasDatabaseUrl()) {
    const prisma = await getPrisma();
    const row = await prisma.transfer.findUnique({
      where: { id: transferId },
      include: {
        sender: { select: { id: true, email: true, name: true, avatarUrl: true } },
        receiver: { select: { id: true, email: true, name: true, avatarUrl: true } },
      },
    });
    return row ? mapPrismaTransfer(row) : null;
  }

  return getMemoryDb().transfersById.get(transferId) ?? null;
}

export async function updateTransferStatus(input: {
  transferId: string;
  actorUserId: string;
  status: TransferStatus;
}): Promise<TransferRequestRecord | null> {
  const existing = await getTransferById(input.transferId);
  if (!existing) return null;
  if (
    existing.senderId !== input.actorUserId &&
    existing.receiverId !== input.actorUserId
  ) {
    return null;
  }

  if (hasDatabaseUrl()) {
    const prisma = await getPrisma();
    const row = await prisma.transfer.update({
      where: { id: input.transferId },
      data: { status: input.status },
      include: {
        sender: { select: { id: true, email: true, name: true, avatarUrl: true } },
        receiver: { select: { id: true, email: true, name: true, avatarUrl: true } },
      },
    });
    return mapPrismaTransfer(row);
  }

  const updated: TransferRequestRecord = {
    ...existing,
    status: input.status,
    updatedAt: new Date().toISOString(),
  };
  getMemoryDb().transfersById.set(existing.id, updated);
  return updated;
}

export async function listPendingIncomingTransfers(
  receiverId: string,
): Promise<TransferRequestRecord[]> {
  if (hasDatabaseUrl()) {
    const prisma = await getPrisma();
    const rows = await prisma.transfer.findMany({
      where: { receiverId, status: "pending" },
      include: {
        sender: { select: { id: true, email: true, name: true, avatarUrl: true } },
        receiver: { select: { id: true, email: true, name: true, avatarUrl: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    });
    return rows.map(mapPrismaTransfer);
  }

  return Array.from(getMemoryDb().transfersById.values())
    .filter((t) => t.receiverId === receiverId && t.status === "pending")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 10);
}

export interface StoredSignalRecord {
  id: number;
  roomCode: string;
  fromPeer: string;
  toPeer: string | null;
  role: string;
  type: string;
  payload: unknown;
}

export async function saveSignalMessage(input: {
  roomCode: string;
  fromPeer: string;
  toPeer?: string | null;
  role: string;
  type: string;
  payload?: unknown;
}): Promise<StoredSignalRecord> {
  const nowMs = Date.now();
  const shouldPrune = nowMs - lastSignalPruneAt > 5 * 60 * 1000;

  if (hasDatabaseUrl()) {
    const prisma = await getPrisma();
    if (shouldPrune) {
      lastSignalPruneAt = nowMs;
      const cutoff = new Date(nowMs - SIGNAL_TTL_MS);
      void prisma.signalMessage
        .deleteMany({ where: { createdAt: { lt: cutoff } } })
        .catch(() => {});
    }
    const row = await prisma.signalMessage.create({
      data: {
        roomCode: input.roomCode,
        fromPeer: input.fromPeer,
        toPeer: input.toPeer ?? null,
        role: input.role,
        type: input.type,
        payloadJson: (input.payload ?? null) as Prisma.InputJsonValue,
      },
    });
    return {
      id: row.id,
      roomCode: row.roomCode,
      fromPeer: row.fromPeer,
      toPeer: row.toPeer,
      role: row.role,
      type: row.type,
      payload: row.payloadJson,
    };
  }

  const mem = getMemoryDb();
  if (shouldPrune) {
    lastSignalPruneAt = nowMs;
    const cutoff = nowMs - SIGNAL_TTL_MS;
    for (const [room, messages] of mem.signalsByRoom) {
      const fresh = messages.filter((m) => m.createdAt >= cutoff);
      if (fresh.length === 0) {
        mem.signalsByRoom.delete(room);
      } else if (fresh.length !== messages.length) {
        mem.signalsByRoom.set(room, fresh);
      }
    }
  }
  mem.signalSeq += 1;
  const item: MemorySignalMessage = {
    id: mem.signalSeq,
    roomCode: input.roomCode,
    fromPeer: input.fromPeer,
    toPeer: input.toPeer ?? null,
    role: input.role,
    type: input.type,
    payload: input.payload ?? null,
    createdAt: Date.now(),
  };
  const existing = mem.signalsByRoom.get(input.roomCode) ?? [];
  existing.push(item);
  if (existing.length > 200) {
    existing.splice(0, existing.length - 200);
  }
  mem.signalsByRoom.set(input.roomCode, existing);
  return {
    id: item.id,
    roomCode: item.roomCode,
    fromPeer: item.fromPeer,
    toPeer: item.toPeer,
    role: item.role,
    type: item.type,
    payload: item.payload,
  };
}

export async function listSignalMessagesSince(input: {
  roomCode: string;
  recipientPeerId: string;
  afterId: number;
}): Promise<StoredSignalRecord[]> {
  if (hasDatabaseUrl()) {
    const prisma = await getPrisma();
    const rows = await prisma.signalMessage.findMany({
      where: {
        roomCode: input.roomCode,
        id: { gt: input.afterId },
        fromPeer: { not: input.recipientPeerId },
        OR: [{ toPeer: null }, { toPeer: input.recipientPeerId }],
      },
      orderBy: { id: "asc" },
      take: 50,
    });
    return rows.map((row) => ({
      id: row.id,
      roomCode: row.roomCode,
      fromPeer: row.fromPeer,
      toPeer: row.toPeer,
      role: row.role,
      type: row.type,
      payload: row.payloadJson,
    }));
  }

  const list = getMemoryDb().signalsByRoom.get(input.roomCode) ?? [];
  return list
    .filter(
      (msg) =>
        msg.id > input.afterId &&
        msg.fromPeer !== input.recipientPeerId &&
        (!msg.toPeer || msg.toPeer === input.recipientPeerId),
    )
    .map((msg) => ({
      id: msg.id,
      roomCode: msg.roomCode,
      fromPeer: msg.fromPeer,
      toPeer: msg.toPeer,
      role: msg.role,
      type: msg.type,
      payload: msg.payload,
    }));
}
