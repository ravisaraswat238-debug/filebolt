import type { Metadata } from "next";
import { Suspense } from "react";
import { ReceiveWorkspace } from "@/components/ReceiveWorkspace";

export const metadata: Metadata = {
  title: "Receive Transfer | FileBolt",
  description:
    "Connect to a FileBolt sender room code and receive files directly over WebRTC DataChannels.",
};

async function ReceiveLoader({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const rawCode = params.code;
  const initialCode = Array.isArray(rawCode) ? rawCode[0] : (rawCode ?? "");
  return <ReceiveWorkspace initialCode={initialCode} />;
}

export default function ReceivePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 text-sm text-[var(--text-secondary)]">
          Loading FileBolt receiver…
        </div>
      }
    >
      <ReceiveLoader searchParams={searchParams} />
    </Suspense>
  );
}
