"use client";

import { useSyncExternalStore } from "react";
import { LoginCard } from "@/components/LoginCard";
import { usePresence } from "@/components/PresenceProvider";
import { ReceiveWorkspace } from "@/components/ReceiveWorkspace";
import { SendWorkspace } from "@/components/SendWorkspace";

const noopSubscribe = () => () => {};

function getIsRemoteHostSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1"
  );
}

function ServerlessMemoryNotice() {
  const { storageMode } = usePresence();
  const isRemoteHost = useSyncExternalStore(
    noopSubscribe,
    getIsRemoteHostSnapshot,
    () => false,
  );

  if (storageMode !== "memory-fallback" || !isRemoteHost) {
    return null;
  }

  return (
    <div
      role="status"
      className="mx-auto mb-5 w-full max-w-3xl break-words rounded-2xl bg-[var(--surface-subtle)] px-4 py-3 text-xs leading-relaxed text-[var(--text-primary)] sm:mb-6"
    >
      <strong>Vercel Setup Required:</strong> This deployment is currently
      using in-memory fallback storage, which is not shared across serverless
      functions. Add <code>DATABASE_URL</code> (PostgreSQL) and{" "}
      <code>AUTH_SECRET</code> in your Vercel Project Settings → Environment
      Variables, then run <code>npx prisma db push</code> so users can find each
      other online.
    </div>
  );
}

export function HomeGateView() {
  const { user } = usePresence();
  if (!user) {
    return <LoginCard />;
  }
  return (
    <>
      <ServerlessMemoryNotice />
      <SendWorkspace />
    </>
  );
}

export function ReceiveGateView({ initialCode }: { initialCode: string }) {
  const { user } = usePresence();
  if (!user) {
    return <LoginCard />;
  }
  return (
    <>
      <ServerlessMemoryNotice />
      <ReceiveWorkspace initialCode={initialCode} />
    </>
  );
}
