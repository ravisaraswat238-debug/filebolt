import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { IncomingRequestDock } from "@/components/IncomingRequestDock";
import { PresenceProvider } from "@/components/PresenceProvider";
import { SiteHeader } from "@/components/SiteHeader";
import {
  getCurrentSession,
  isGoogleOAuthConfigured,
} from "@/lib/auth/session";
import { hasDatabaseUrl } from "@/lib/store";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "FileBolt — Direct P2P File Transfer",
  description:
    "Sign in with Gmail, find recipients by email, and transfer files directly peer-to-peer over encrypted WebRTC DataChannels.",
};

export const viewport: Viewport = {
  colorScheme: "light dark",
};

async function AppShell({ children }: { children: React.ReactNode }) {
  const session = await getCurrentSession();
  const googleOAuthEnabled = isGoogleOAuthConfigured();
  const storageMode = hasDatabaseUrl() ? "postgresql" : "memory-fallback";

  return (
    <PresenceProvider
      key={session?.userId ?? "guest"}
      initialUser={session}
      googleOAuthEnabled={googleOAuthEnabled}
      storageMode={storageMode}
    >
      <SiteHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 pb-14 pt-8 sm:px-6 lg:px-8"
      >
        <IncomingRequestDock />
        {children}
      </main>
      <footer className="border-t border-[var(--border-subtle)] bg-[var(--surface-card)]/70">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-4 py-5 text-xs text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>
            FileBolt · Direct peer-to-peer WebRTC DTLS DataChannels · 64 KB
            chunks · SHA-256 verified.
          </p>
          <p className="font-mono">Zero cloud file storage</p>
        </div>
      </footer>
    </PresenceProvider>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="bolt-page-glow min-h-full flex flex-col">
        <a
          href="#main-content"
          className="visually-hidden fixed left-3 top-3 z-50 rounded-full bg-[var(--brand-accent)] px-4 py-2 text-sm font-medium text-[var(--brand-accent-text)] shadow-lg"
        >
          Skip to content
        </a>
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center text-sm text-[var(--text-secondary)]">
              Loading FileBolt…
            </div>
          }
        >
          <AppShell>{children}</AppShell>
        </Suspense>
      </body>
    </html>
  );
}
