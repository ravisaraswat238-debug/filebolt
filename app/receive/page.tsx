import type { Metadata } from "next";
import { Suspense } from "react";
import { ReceiveGateView } from "@/components/AuthGateViews";

export const metadata: Metadata = {
  title: "Receive Transfer | FileBolt",
  description:
    "Accept incoming P2P file transfer requests or join a FileBolt transfer room.",
};

async function ReceiveLoader({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const rawCode = params.code;
  const initialCode = Array.isArray(rawCode) ? rawCode[0] : (rawCode ?? "");
  return <ReceiveGateView initialCode={initialCode} />;
}

export default function ReceivePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-3xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 text-sm text-[var(--text-secondary)]">
          Loading FileBolt receiver…
        </div>
      }
    >
      <ReceiveLoader searchParams={searchParams} />
    </Suspense>
  );
}
