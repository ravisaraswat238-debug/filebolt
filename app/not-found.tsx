import Link from "next/link";

export default function NotFoundPage() {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col items-center rounded-[24px] bg-[var(--surface-card)] p-6 text-center shadow-[0_18px_50px_-15px_rgba(15,18,34,0.1)] sm:p-8">
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--brand-tint)]">
        404 · Not Found
      </p>
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-3xl">
        Page not found
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
        The link you opened doesn&apos;t exist or may have moved.
      </p>
      <div className="mt-6 flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-gradient-to-b from-[var(--brand-accent-bright)] to-[var(--brand-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--brand-accent-text)] shadow-[0_6px_18px_-3px_rgba(255,90,52,0.38)] transition-all hover:brightness-105"
        >
          Send files
        </Link>
        <Link
          href="/receive"
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--surface-subtle)] px-5 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--brand-accent)]/15"
        >
          Receive files
        </Link>
      </div>
    </div>
  );
}
