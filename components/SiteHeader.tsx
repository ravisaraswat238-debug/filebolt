"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePresence } from "@/components/PresenceProvider";

export function SiteHeader() {
  const pathname = usePathname();
  const isReceive = pathname.startsWith("/receive");
  const isLogin = pathname.startsWith("/login");
  const { user, pendingTransfers, logout } = usePresence();

  return (
    <header className="sticky top-0 z-30 px-4 pt-4 sm:px-6">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-3 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)]/90 px-3.5 shadow-[0_8px_30px_rgb(15,18,34,0.06)] backdrop-blur-md sm:px-4">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-full py-1 pl-0.5 pr-2 font-semibold tracking-tight text-[var(--text-primary)]"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--brand-accent-bright)] to-[var(--brand-accent)] text-white shadow-[0_4px_14px_rgba(91,61,245,0.35)]">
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
          <span className="text-[15px] font-bold tracking-tight">
            filebolt<span className="text-[var(--brand-tint)]">.app</span>
          </span>
        </Link>

        {user && (
          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 text-sm sm:flex"
          >
            <Link
              href="/"
              aria-current={!isReceive && !isLogin ? "page" : undefined}
              className={`inline-flex min-h-9 items-center rounded-full px-3.5 py-1.5 font-medium transition-colors ${
                !isReceive && !isLogin
                  ? "bg-[var(--surface-subtle)] text-[var(--brand-tint)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Send files
            </Link>
            <Link
              href="/receive"
              aria-current={isReceive ? "page" : undefined}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition-colors ${
                isReceive
                  ? "bg-[var(--surface-subtle)] text-[var(--brand-tint)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span>Receive</span>
              {pendingTransfers.length > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--brand-accent)] px-1.5 font-mono text-[11px] font-bold text-white">
                  {pendingTransfers.length}
                </span>
              )}
            </Link>
          </nav>
        )}

        <div className="flex items-center gap-2">
          {user ? (
            <>
              <span
                title={user.email}
                className="hidden max-w-[180px] truncate rounded-full border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-1 font-mono text-xs text-[var(--text-primary)] md:inline-block"
              >
                {user.email}
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex min-h-9 items-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-card)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-subtle)]"
              >
                Sign out
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="inline-flex min-h-9 items-center rounded-xl bg-gradient-to-b from-[var(--brand-accent-bright)] to-[var(--brand-accent)] px-4 py-1.5 text-sm font-semibold text-[var(--brand-accent-text)] shadow-[0_6px_18px_-3px_rgba(91,61,245,0.45)] transition-all hover:brightness-105"
            >
              Sign in with Gmail
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
