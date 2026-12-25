"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { usePresence } from "@/components/PresenceProvider";
import type { SessionUser } from "@/lib/auth/session";

export function LoginCard({ errorCode }: { errorCode?: string }) {
  const router = useRouter();
  const emailId = useId();
  const nameId = useId();
  const { googleOAuthEnabled, localAuthEnabled, storageMode, setSessionUser } =
    usePresence();

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(
    errorCode === "missing-auth-secret"
      ? "Server configuration error: AUTH_SECRET is missing. Add AUTH_SECRET to your hosting environment variables and redeploy."
      : errorCode
        ? `Google sign-in failed (${errorCode}). Please try again.`
        : null,
  );
  const [submitting, setSubmitting] = useState(false);

  const handleLocalGmailSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/local", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name }),
      });
      const data = (await res.json()) as {
        user?: {
          id: string;
          email: string;
          name: string;
          avatarUrl: string | null;
          authProvider: "google-oauth" | "gmail-local";
        };
        error?: string;
      };

      if (!res.ok || !data.user) {
        setError(data.error || "Unable to sign in with Gmail.");
        return;
      }

      const sessionUser: SessionUser = {
        userId: data.user.id,
        email: data.user.email,
        name: data.user.name,
        avatarUrl: data.user.avatarUrl,
        authProvider: data.user.authProvider,
      };
      setSessionUser(sessionUser);
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5 pt-1 sm:gap-7 sm:pt-2">
      <section className="flex flex-col items-center text-center">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--brand-tint)] sm:tracking-[0.16em]">
          Sign In With Gmail · Verified P2P Identity
        </p>
        <h1 className="mt-2.5 text-[clamp(1.875rem,1.25rem+3vw,3rem)] font-extrabold leading-[1.1] tracking-[-0.03em] text-[var(--text-primary)] sm:mt-3">
          Sign in to FileBolt
        </h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-[var(--text-secondary)] sm:mt-4 sm:text-base">
          Connect your{" "}
          <strong className="font-semibold text-[var(--text-primary)]">
            Gmail account
          </strong>{" "}
          so friends and teammates can find you by email and send direct P2P
          transfers.
        </p>
      </section>

      <div className="rounded-[20px] bg-[var(--surface-card)] p-3.5 shadow-[0_20px_60px_-15px_rgba(15,18,34,0.09)] sm:rounded-[24px] sm:p-5">
        <div className="rounded-[16px] bg-[var(--surface-dropzone)] p-4 sm:rounded-[18px] sm:p-6 md:p-8">
          {googleOAuthEnabled && (
            <div className={localAuthEnabled ? "mb-6" : ""}>
              <a
                href="/api/auth/google"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-b from-[var(--brand-accent-bright)] to-[var(--brand-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--brand-accent-text)] shadow-[0_6px_18px_-3px_rgba(255,90,52,0.38)] transition-all hover:brightness-105"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-4 w-4 fill-current"
                >
                  <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
                </svg>
                Continue with Google
              </a>
              {localAuthEnabled && (
                <div className="my-5 flex items-center justify-center">
                  <span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    or local Gmail sign-in
                  </span>
                </div>
              )}
            </div>
          )}

          {!localAuthEnabled && error && (
            <p
              role="alert"
              className="mt-4 rounded-xl bg-[var(--text-primary)] px-3 py-2 text-xs font-medium text-white"
            >
              {error}
            </p>
          )}

          {localAuthEnabled && (
          <form onSubmit={handleLocalGmailSubmit} className="flex flex-col gap-4">
            <div>
              <label
                htmlFor={emailId}
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Gmail address
              </label>
              <input
                id={emailId}
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                placeholder="you@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 min-h-11 w-full rounded-xl bg-[var(--surface-card)] px-3.5 py-2.5 text-base text-[var(--text-primary)] shadow-[0_2px_10px_rgba(15,18,34,0.05)] sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor={nameId}
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Display name (optional)
              </label>
              <input
                id={nameId}
                type="text"
                autoComplete="name"
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 min-h-11 w-full rounded-xl bg-[var(--surface-card)] px-3.5 py-2.5 text-base text-[var(--text-primary)] shadow-[0_2px_10px_rgba(15,18,34,0.05)] sm:text-sm"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl bg-[var(--text-primary)] px-3 py-2 text-xs font-medium text-white"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className={`inline-flex min-h-11 w-full items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold transition-all disabled:opacity-50 ${
                googleOAuthEnabled
                  ? "bg-[var(--surface-card)] text-[var(--text-primary)] shadow-sm hover:bg-[var(--surface-subtle)]"
                  : "bg-gradient-to-b from-[var(--brand-accent-bright)] to-[var(--brand-accent)] text-[var(--brand-accent-text)] shadow-[0_6px_18px_-3px_rgba(255,90,52,0.38)] hover:brightness-105"
              }`}
            >
              {submitting ? "Signing in…" : "Sign in with Gmail"}
            </button>
          </form>
          )}
        </div>

        <p className="mt-3.5 break-words text-center text-xs leading-relaxed text-[var(--text-secondary)]">
          {googleOAuthEnabled
            ? "Google OAuth 2.0 enabled"
            : "Local Gmail mode active (add GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in .env.local for Google OAuth)"}{" "}
          ·{" "}
          <span className="font-mono">
            {storageMode === "postgresql"
              ? "PostgreSQL connected"
              : "In-memory fallback (set DATABASE_URL for PostgreSQL)"}
          </span>
        </p>
      </div>
    </div>
  );
}
