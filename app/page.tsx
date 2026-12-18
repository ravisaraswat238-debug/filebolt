import { Suspense } from "react";
import { LoginCard } from "@/components/LoginCard";
import { SendWorkspace } from "@/components/SendWorkspace";
import { getCurrentSession } from "@/lib/auth/session";

async function HomeGate() {
  const session = await getCurrentSession();
  if (!session) {
    return <LoginCard />;
  }
  return <SendWorkspace />;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-3xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 text-sm text-[var(--text-secondary)]">
          Loading FileBolt…
        </div>
      }
    >
      <HomeGate />
    </Suspense>
  );
}
