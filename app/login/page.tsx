import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginCard } from "@/components/LoginCard";
import { getCurrentSession } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Sign In | FileBolt",
  description: "Sign in with your Gmail account to send and receive P2P files.",
};

async function LoginLoader({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await getCurrentSession();
  if (session) {
    redirect("/");
  }
  const params = await searchParams;
  const rawError = params.error;
  const errorCode = Array.isArray(rawError) ? rawError[0] : rawError;
  return <LoginCard errorCode={errorCode} />;
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-xl rounded-2xl bg-[var(--surface-card)] p-6 text-sm text-[var(--text-secondary)] shadow-[0_14px_40px_-14px_rgba(15,18,34,0.08)]">
          Loading sign-in…
        </div>
      }
    >
      <LoginLoader searchParams={searchParams} />
    </Suspense>
  );
}
