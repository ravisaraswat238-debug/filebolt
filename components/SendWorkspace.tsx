"use client";

import { useEffect, useRef, useState } from "react";
import { SessionHistoryList } from "@/components/SessionHistoryList";
import { TransferProgressCard } from "@/components/TransferProgressCard";
import { TurnSettingsDisclosure } from "@/components/TurnSettingsDisclosure";
import {
  extractFilesFromDataTransfer,
  extractFilesFromFileList,
  formatBytes,
  generateRoomCode,
  type SelectedFileItem,
} from "@/lib/p2p/format";
import { appendTransferHistory } from "@/lib/p2p/history";
import type { CustomTurnConfig } from "@/lib/p2p/ice";
import { SenderSession } from "@/lib/p2p/sender";
import type { TransferProgressSnapshot } from "@/lib/p2p/types";

export function SendWorkspace() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<SenderSession | null>(null);

  const [files, setFiles] = useState<SelectedFileItem[]>([]);
  const [isDragActive, setIsDragActive] = useState(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<"code" | "link" | null>(null);
  const [verifiedMap, setVerifiedMap] = useState<Record<number, boolean>>({});
  const [progress, setProgress] = useState<TransferProgressSnapshot | null>(
    null,
  );
  const [turnConfig, setTurnConfig] = useState<CustomTurnConfig>({
    urls: "",
    username: "",
    credential: "",
  });

  useEffect(() => {
    return () => {
      sessionRef.current?.destroy();
      sessionRef.current = null;
    };
  }, []);

  const totalBytes = files.reduce((sum, item) => sum + item.file.size, 0);
  const isTransferActive =
    progress !== null &&
    progress.phase !== "idle" &&
    progress.phase !== "completed" &&
    progress.phase !== "error";

  const addSelectedFiles = (incoming: SelectedFileItem[]) => {
    if (incoming.length === 0 || isTransferActive) return;
    setFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.relativePath}:${f.file.size}`));
      const merged = [...prev];
      for (const item of incoming) {
        const key = `${item.relativePath}:${item.file.size}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(item);
        }
      }
      return merged;
    });
  };

  const handleDrop = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragActive(false);
    if (isTransferActive) return;
    const extracted = await extractFilesFromDataTransfer(event.dataTransfer);
    addSelectedFiles(extracted);
  };

  const handleStartRoom = () => {
    if (files.length === 0) return;
    sessionRef.current?.destroy();
    const nextCode = generateRoomCode();
    setRoomCode(nextCode);
    setVerifiedMap({});
    setCopiedTarget(null);

    const session = new SenderSession({
      room: nextCode,
      files,
      customTurn: turnConfig.urls.trim() ? turnConfig : null,
      onProgress: (snapshot) => setProgress(snapshot),
      onVerifiedFile: (fileIndex, verified) => {
        setVerifiedMap((prev) => ({ ...prev, [fileIndex]: verified }));
      },
      onCompleted: (record) => {
        appendTransferHistory(record);
      },
    });
    sessionRef.current = session;
    session.start();
  };

  const handleReset = () => {
    sessionRef.current?.destroy();
    sessionRef.current = null;
    setRoomCode(null);
    setProgress(null);
    setVerifiedMap({});
    setFiles([]);
  };

  const shareUrl =
    roomCode && typeof window !== "undefined"
      ? `${window.location.origin}/receive?code=${encodeURIComponent(roomCode)}`
      : roomCode
        ? `/receive?code=${encodeURIComponent(roomCode)}`
        : "";

  const copyText = async (target: "code" | "link", value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedTarget(target);
      setTimeout(() => setCopiedTarget(null), 1800);
    } catch {
      // Clipboard API may be blocked in non-secure contexts; ignore silently.
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          Send files directly, peer to peer
        </h1>
        <p className="max-w-2xl text-sm text-[var(--text-secondary)] sm:text-base">
          Select files or folders and share the room code. Your files stream
          directly between browsers in 64 KB encrypted WebRTC chunks with
          backpressure, pause/resume, and SHA-256 verification.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-7">
          {/* Drag-and-drop & file/folder picker */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!isTransferActive) setIsDragActive(true);
            }}
            onDragLeave={() => setIsDragActive(false)}
            onDrop={handleDrop}
            className={`rounded-2xl border-2 border-dashed p-7 text-center transition-colors ${
              isDragActive
                ? "border-[var(--brand-accent)] bg-[var(--brand-accent)]/8"
                : "border-[var(--border-strong)] bg-[var(--surface-card)]"
            } ${isTransferActive ? "opacity-60" : ""}`}
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--brand-accent)]/12 text-[var(--brand-accent)]">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-6 w-6 fill-none stroke-current"
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 16V4m0 0-4 4m4-4 4 4" />
                <path d="M20 16v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2" />
              </svg>
            </div>
            <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
              Drag &amp; drop files or folders here
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Zero server upload · Unlimited file count · Preserves folder paths
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={isTransferActive}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-10 items-center rounded-xl bg-[var(--brand-accent)] px-4 py-2 text-sm font-medium text-[var(--brand-accent-text)] shadow-sm transition-colors hover:bg-[var(--brand-accent-hover)] disabled:opacity-50"
              >
                Select Files
              </button>
              <button
                type="button"
                disabled={isTransferActive}
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex min-h-10 items-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface-page)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-subtle)] disabled:opacity-50"
              >
                Select Folder
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              aria-label="Choose files to send"
              className="visually-hidden"
              onChange={(e) => {
                if (e.target.files) {
                  addSelectedFiles(extractFilesFromFileList(e.target.files));
                  e.target.value = "";
                }
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              webkitdirectory=""
              aria-label="Choose a folder to send"
              className="visually-hidden"
              onChange={(e) => {
                if (e.target.files) {
                  addSelectedFiles(extractFilesFromFileList(e.target.files));
                  e.target.value = "";
                }
              }}
            />
          </div>

          {/* Selected queue */}
          {files.length > 0 && (
            <section
              aria-labelledby="selected-files-heading"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    id="selected-files-heading"
                    className="text-sm font-semibold text-[var(--text-primary)]"
                  >
                    Payload Queue ({files.length}{" "}
                    {files.length === 1 ? "file" : "files"})
                  </h2>
                  <p className="font-mono text-xs text-[var(--text-secondary)]">
                    Total: {formatBytes(totalBytes)}
                  </p>
                </div>
                {!isTransferActive && (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex min-h-8 items-center rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]"
                  >
                    Clear all
                  </button>
                )}
              </div>

              <ul className="mt-3 max-h-60 divide-y divide-[var(--border-subtle)] overflow-y-auto text-xs">
                {files.map((item, idx) => (
                  <li
                    key={`${item.relativePath}-${idx}`}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <span className="truncate font-mono text-[var(--text-primary)]">
                      {item.relativePath}
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      {verifiedMap[idx] === true && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                          SHA-256 ✓
                        </span>
                      )}
                      {verifiedMap[idx] === false && (
                        <span className="rounded-full bg-rose-500/15 px-2 py-0.5 font-mono text-[11px] font-medium text-rose-700 dark:text-rose-300">
                          Mismatch
                        </span>
                      )}
                      <span className="font-mono text-[var(--text-secondary)]">
                        {formatBytes(item.file.size)}
                      </span>
                      {!isTransferActive && !roomCode && (
                        <button
                          type="button"
                          aria-label={`Remove ${item.relativePath}`}
                          onClick={() =>
                            setFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <TurnSettingsDisclosure
            value={turnConfig}
            onChange={setTurnConfig}
            disabled={isTransferActive}
          />
        </div>

        {/* Right column: Room Code & Live Telemetry */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          <section
            aria-labelledby="room-card-heading"
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm"
          >
            <h2
              id="room-card-heading"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              P2P Transfer Room
            </h2>

            {!roomCode ? (
              <div className="mt-3 flex flex-col gap-3">
                <p className="text-xs text-[var(--text-secondary)]">
                  Generate a one-time transfer room code. Open the Receive page
                  in a second browser tab or another device to connect directly.
                </p>
                <button
                  type="button"
                  disabled={files.length === 0}
                  onClick={handleStartRoom}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[var(--brand-accent)] px-4 py-2.5 text-sm font-semibold text-[var(--brand-accent-text)] shadow-sm transition-colors hover:bg-[var(--brand-accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {files.length === 0
                    ? "Select files first"
                    : `Create Transfer Room (${formatBytes(totalBytes)})`}
                </button>
              </div>
            ) : (
              <div className="mt-3 flex flex-col gap-4">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4 text-center">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                    Room Code
                  </p>
                  <p className="mt-1 font-mono text-3xl font-bold tracking-widest text-[var(--text-primary)]">
                    {roomCode}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void copyText("code", roomCode)}
                    className="inline-flex min-h-9 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface-page)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]"
                  >
                    {copiedTarget === "code" ? "Copied Code ✓" : "Copy Code"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyText("link", shareUrl)}
                    className="inline-flex min-h-9 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface-page)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]"
                  >
                    {copiedTarget === "link" ? "Copied Link ✓" : "Copy Link"}
                  </button>
                </div>

                <a
                  href={`/receive?code=${encodeURIComponent(roomCode)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--brand-accent)]/35 bg-[var(--brand-accent)]/10 px-4 py-2 text-xs font-semibold text-[var(--brand-accent)] transition-colors hover:bg-[var(--brand-accent)]/18"
                >
                  Open Receiver in New Tab ↗
                </a>

                {(progress?.phase === "completed" ||
                  progress?.phase === "error") && (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex min-h-9 items-center justify-center rounded-xl border border-[var(--border-strong)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]"
                  >
                    Start New Transfer
                  </button>
                )}
              </div>
            )}
          </section>

          {progress && (
            <TransferProgressCard
              snapshot={progress}
              onPause={() => sessionRef.current?.pause()}
              onResume={() => sessionRef.current?.resume()}
              onCancel={() => sessionRef.current?.cancel()}
            />
          )}
        </div>
      </div>

      <SessionHistoryList />
    </div>
  );
}
