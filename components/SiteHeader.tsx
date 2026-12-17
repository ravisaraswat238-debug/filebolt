"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SiteHeader() {
  const pathname = usePathname();
  const isReceive = pathname.startsWith("/receive");

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--surface-card)]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-lg py-1 font-semibold tracking-tight text-[var(--text-primary)]"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--brand-accent)] text-white shadow-sm">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4 fill-none stroke-current"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
            </svg>
          </span>
          <span className="text-base">FileBolt</span>
          <span className="hidden rounded-full border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)] sm:inline-block">
            P2P
          </span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-1.5">
          <Link
            href="/"
            aria-current={!isReceive ? "page" : undefined}
            className={`inline-flex min-h-9 items-center rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
              !isReceive
                ? "bg-[var(--brand-accent)] text-[var(--brand-accent-text)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]"
            }`}
          >
            Send
          </Link>
          <Link
            href="/receive"
            aria-current={isReceive ? "page" : undefined}
            className={`inline-flex min-h-9 items-center rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
              isReceive
                ? "bg-[var(--brand-accent)] text-[var(--brand-accent-text)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]"
            }`}
          >
            Receive
          </Link>
        </nav>
      </div>
    </header>
  );
}
