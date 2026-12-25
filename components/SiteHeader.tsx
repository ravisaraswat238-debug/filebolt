"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePresence } from "@/components/PresenceProvider";

export function SiteHeader() {
  const pathname = usePathname();
  const isReceive = pathname.startsWith("/receive");
  const isLogin = pathname.startsWith("/login");
  const { user, pendingTransfers, logout } = usePresence();

  return (
    <header className="sticky top-0 z-30 pt-[max(0.625rem,env(safe-area-inset-top))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:px-6 sm:pt-[max(1rem,env(safe-area-inset-top))]">
      <div
        className={`mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-2 gap-y-2 bg-[var(--surface-card)]/92 px-3 py-2 shadow-[0_10px_34px_rgb(15,18,34,0.08)] backdrop-blur-md sm:flex-nowrap sm:gap-3 sm:rounded-full sm:px-4 sm:py-0 sm:h-14 ${
          user ? "rounded-2xl" : "rounded-full"
        }`}
      >
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-2 rounded-full py-0.5 pl-0.5 pr-1 font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap sm:gap-2.5 sm:pr-2"
        >
          <Image
            src="/logo.png"
            alt=""
            width={32}
            height={32}
            priority
            className="h-8 w-8 shrink-0 object-contain"
          />
          <span className="text-[14px] font-bold tracking-tight sm:text-[15px]">
            filebolt<span className="text-[var(--brand-tint)]">.app</span>
          </span>
        </Link>

        {user && (
          <nav
            aria-label="Primary"
            className="order-3 grid w-full grid-cols-2 gap-1 rounded-xl bg-[var(--surface-subtle)] p-1 text-sm sm:order-none sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:bg-transparent sm:p-0"
          >
            <Link
              href="/"
              aria-current={!isReceive && !isLogin ? "page" : undefined}
              className={`inline-flex min-h-10 items-center justify-center whitespace-nowrap rounded-lg px-3 py-1.5 font-medium transition-colors sm:min-h-9 sm:rounded-full sm:px-3.5 ${
                !isReceive && !isLogin
                  ? "bg-[var(--surface-card)] font-semibold text-[var(--brand-tint)] shadow-xs sm:bg-[var(--surface-subtle)] sm:shadow-none"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Send files
            </Link>
            <Link
              href="/receive"
              aria-current={isReceive ? "page" : undefined}
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 font-medium transition-colors sm:min-h-9 sm:rounded-full sm:px-3.5 ${
                isReceive
                  ? "bg-[var(--surface-card)] font-semibold text-[var(--brand-tint)] shadow-xs sm:bg-[var(--surface-subtle)] sm:shadow-none"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span>Receive</span>
              {pendingTransfers.length > 0 && (
                <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--brand-accent)] px-1.5 font-mono text-[11px] font-bold text-[var(--brand-accent-text)]">
                  {pendingTransfers.length}
                </span>
              )}
            </Link>
          </nav>
        )}

        <div className="flex shrink-0 items-center gap-2">
          {user ? (
            <>
              <span
                title={user.email}
                className="hidden max-w-[150px] truncate rounded-full bg-[var(--surface-subtle)] px-3 py-1 font-mono text-xs text-[var(--text-primary)] md:inline-block lg:max-w-[200px]"
              >
                {user.email}
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--surface-subtle)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--brand-accent)]/15 sm:min-h-9"
              >
                Sign out
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-xl bg-gradient-to-b from-[var(--brand-accent-bright)] to-[var(--brand-accent)] px-3.5 py-1.5 text-sm font-semibold text-[var(--brand-accent-text)] shadow-[0_6px_18px_-3px_rgba(255,90,52,0.38)] transition-all hover:brightness-105 sm:min-h-9 sm:px-4"
            >
              Sign in<span className="hidden sm:inline">&nbsp;with Gmail</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
