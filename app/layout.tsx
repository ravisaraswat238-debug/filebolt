import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { IncomingRequestDock } from "@/components/IncomingRequestDock";
import { InvertCursor } from "@/components/InvertCursor";
import { PresenceProvider } from "@/components/PresenceProvider";
import { SiteHeader } from "@/components/SiteHeader";
import {
  getCurrentSession,
  isGoogleOAuthConfigured,
  isLocalAuthEnabled,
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
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light",
  themeColor: "#ff5a34",
};

async function AppShell({ children }: { children: React.ReactNode }) {
  const session = await getCurrentSession();
  const googleOAuthEnabled = isGoogleOAuthConfigured();
  const localAuthEnabled = isLocalAuthEnabled();
  const storageMode = hasDatabaseUrl() ? "postgresql" : "memory-fallback";

  return (
    <PresenceProvider
      key={session?.userId ?? "guest"}
      initialUser={session}
      googleOAuthEnabled={googleOAuthEnabled}
      localAuthEnabled={localAuthEnabled}
      storageMode={storageMode}
    >
      <SiteHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-5xl flex-1 flex-col pb-12 pt-5 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:px-6 sm:pb-14 sm:pt-8 lg:px-8"
      >
        <IncomingRequestDock />
        {children}
      </main>
      <footer className="bg-[var(--surface-dropzone)]/80">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-1.5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] text-xs text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:px-6 lg:px-8">
          <p>
            FileBolt · Direct peer-to-peer WebRTC DTLS DataChannels · 64 KB
            chunks · SHA-256 verified.
          </p>
          <p className="shrink-0 font-mono">Zero cloud file storage</p>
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
        <InvertCursor />
        <a
          href="#main-content"
          className="visually-hidden fixed left-3 top-3 z-50 rounded-full bg-[var(--brand-accent)] px-4 py-2 text-sm font-medium text-[var(--brand-accent-text)] shadow-lg"
        >
          Skip to content
        </a>
        <Suspense
          fallback={
            <div className="flex min-h-dvh items-center justify-center px-4 text-sm text-[var(--text-secondary)]">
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
