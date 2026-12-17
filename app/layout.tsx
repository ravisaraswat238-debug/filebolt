import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SiteHeader } from "@/components/SiteHeader";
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
    "Send files and folders directly between devices over encrypted WebRTC DataChannels with chunked backpressure, pause/resume, and SHA-256 verification.",
};

export const viewport: Viewport = {
  colorScheme: "light dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <a
          href="#main-content"
          className="visually-hidden fixed left-3 top-3 z-50 rounded-lg bg-[var(--brand-accent)] px-4 py-2 text-sm font-medium text-[var(--brand-accent-text)] shadow-lg"
        >
          Skip to content
        </a>
        <SiteHeader />
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-8 sm:px-6 lg:px-8"
        >
          {children}
        </main>
        <footer className="border-t border-[var(--border-subtle)] bg-[var(--surface-card)]/60">
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-4 py-5 text-xs text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <p>
              FileBolt P2P Prototype · Files stream directly via WebRTC DTLS
              DataChannels (64 KB frames, SHA-256 verified).
            </p>
            <p className="font-mono">No cloud file storage</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
