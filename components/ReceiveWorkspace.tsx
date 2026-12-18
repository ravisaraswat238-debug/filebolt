"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SessionHistoryList } from "@/components/SessionHistoryList";
import { TransferProgressCard } from "@/components/TransferProgressCard";
import { TurnSettingsDisclosure } from "@/components/TurnSettingsDisclosure";
import { formatBytes, normalizeRoomCodeInput } from "@/lib/p2p/format";
import { appendTransferHistory } from "@/lib/p2p/history";
import type { CustomTurnConfig } from "@/lib/p2p/ice";
import { ReceiverSession, type ReceivedFileItem } from "@/lib/p2p/receiver";
import type { TransferManifest, TransferProgressSnapshot } from "@/lib/p2p/types";

interface ReceiveWorkspaceProps {
  initialCode?: string;
}

export function ReceiveWorkspace({ initialCode = "" }: ReceiveWorkspaceProps) {
  const inputId = useId();
  const sessionRef = useRef<ReceiverSession | null>(null);
  const autoConnectedRef = useRef(false);

  const [roomInput, setRoomInput] = useState(() =>
    normalizeRoomCodeInput(initialCode),
  );
  const [activeRoom, setActiveRoom] = useState<string | null>(null);
  const [manifest, setManifest] = useState<TransferManifest | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [receivedFiles, setReceivedFiles] = useState<ReceivedFileItem[]>([]);
  const [progress, setProgress] = useState<TransferProgressSnapshot | null>(
    null,
  );
  const [turnConfig, setTurnConfig] = useState<CustomTurnConfig>({
    urls: "",
    username: "",
    credential: "",
  });

  const supportsFileSystemStream =
    typeof window !== "undefined" && "showSaveFilePicker" in window;

  const connectToRoom = (rawCode: string) => {
    const code = normalizeRoomCodeInput(rawCode);
    if (code.length < 4) return;

    sessionRef.current?.destroy();
    setActiveRoom(code);
    setManifest(null);
    setAccepted(false);
    setReceivedFiles([]);

    const session = new ReceiverSession({
      room: code,
      customTurn: turnConfig.urls.trim() ? turnConfig : null,
      onManifest: (incoming) => {
        setManifest(incoming);
      },
      onProgress: (snapshot) => {
        setProgress(snapshot);
      },
      onFileReceived: (item) => {
        setReceivedFiles((prev) => [...prev, item]);
        if (!item.savedDirectly && item.blobUrl) {
          const anchor = document.createElement("a");
          anchor.href = item.blobUrl;
          anchor.download = item.name;
          anchor.click();
        }
      },
      onCompleted: (record) => {
        appendTransferHistory(record);
      },
    });

    sessionRef.current = session;
    session.start();
  };

  useEffect(() => {
    const normalized = normalizeRoomCodeInput(initialCode);
    if (normalized.length >= 4 && !autoConnectedRef.current) {
      autoConnectedRef.current = true;
      queueMicrotask(() => connectToRoom(normalized));
    }

    return () => {
      sessionRef.current?.destroy();
      sessionRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  const handleAcceptInMemory = () => {
    if (!sessionRef.current) return;
    setAccepted(true);
    sessionRef.current.accept();
  };

  const handleAcceptStreamToDisk = async () => {
    if (!sessionRef.current || !manifest || manifest.files.length !== 1) return;
    try {
      const picker = window as unknown as {
        showSaveFilePicker: (options?: {
          suggestedName?: string;
        }) => Promise<FileSystemFileHandle>;
      };
      const handle = await picker.showSaveFilePicker({
        suggestedName: manifest.files[0].name,
      });
      const writable = await handle.createWritable();
      setAccepted(true);
      sessionRef.current.accept(writable);
    } catch {
      // User cancelled native file picker; keep manifest open.
    }
  };

  const isBusy =
    progress !== null &&
    progress.phase !== "idle" &&
    progress.phase !== "completed" &&
    progress.phase !== "error";

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-7">
      <section className="flex flex-col items-center pt-2 text-center">
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--brand-tint)]">
          Encrypted Peer-to-Peer Receiver · Direct Link
        </p>

        <h1 className="mt-3 text-4xl font-extrabold tracking-[-0.03em] text-[var(--text-primary)] sm:text-5xl">
          Receive P2P Files
        </h1>

        <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--text-secondary)]">
          Enter the sender&apos;s room code to establish a{" "}
          <strong className="font-semibold text-[var(--text-primary)]">
            direct WebRTC DataChannel
          </strong>{" "}
          and verify every file with SHA-256 on arrival.
        </p>
      </section>

      {/* Elevated Room Connect Card */}
      <section aria-label="Connect to sender room">
        <div className="rounded-[24px] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 shadow-[0_20px_60px_-15px_rgba(15,18,34,0.08)] sm:p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              connectToRoom(roomInput);
            }}
            className="rounded-[18px] border-2 border-dashed border-[var(--border-strong)] bg-[var(--surface-dropzone)] px-6 py-8 text-center"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[var(--brand-accent-bright)] to-[var(--brand-accent)] text-white shadow-[0_10px_25px_-5px_rgba(91,61,245,0.45)]">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-6 w-6 fill-none stroke-current"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 4v12m0 0-4-4m4 4 4-4" />
                <path d="M20 16v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2" />
              </svg>
            </div>

            <label
              htmlFor={inputId}
              className="mt-4 block text-base font-bold tracking-tight text-[var(--text-primary)]"
            >
              Enter Transfer Room Code
            </label>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Ask the sender for their 6-character code (e.g.{" "}
              <code>7K9-M2P</code>) or open their share link.
            </p>

            <div className="mx-auto mt-5 flex max-w-md flex-col gap-2.5 sm:flex-row">
              <input
                id={inputId}
                type="text"
                required
                minLength={4}
                placeholder="ABC-123"
                value={roomInput}
                onChange={(e) =>
                  setRoomInput(normalizeRoomCodeInput(e.target.value))
                }
                className="flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-4 py-2.5 text-center font-mono text-base font-semibold uppercase tracking-widest text-[var(--text-primary)]"
              />
              <button
                type="submit"
                disabled={normalizeRoomCodeInput(roomInput).length < 4}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-gradient-to-b from-[var(--brand-accent-bright)] to-[var(--brand-accent)] px-6 py-2.5 text-sm font-semibold text-[var(--brand-accent-text)] shadow-[0_6px_18px_-3px_rgba(91,61,245,0.45)] transition-all hover:brightness-105 disabled:opacity-45"
              >
                {activeRoom ? "Reconnect" : "Connect"}
              </button>
            </div>
          </form>

          <div className="mt-3.5 flex items-center justify-center gap-1.5 text-xs text-[var(--text-secondary)]">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            <span>
              Inspect payload before accepting · DTLS encrypted · SHA-256
              checked
            </span>
          </div>
        </div>
      </section>

      {manifest && (
        <section
          aria-labelledby="incoming-manifest-heading"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2
              id="incoming-manifest-heading"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              Incoming Payload ({manifest.files.length}{" "}
              {manifest.files.length === 1 ? "file" : "files"})
            </h2>
            <span className="font-mono text-xs text-[var(--text-secondary)]">
              {formatBytes(manifest.totalBytes)}
            </span>
          </div>

          <ul className="mt-3 max-h-56 divide-y divide-[var(--border-subtle)] overflow-y-auto text-xs">
            {manifest.files.map((file) => (
              <li
                key={file.index}
                className="flex items-center justify-between gap-3 py-2"
              >
                <span className="truncate font-mono text-[var(--text-primary)]">
                  {file.relativePath}
                </span>
                <span className="shrink-0 font-mono text-[var(--text-secondary)]">
                  {formatBytes(file.size)}
                </span>
              </li>
            ))}
          </ul>

          {!accepted && (
            <div className="mt-4 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleAcceptInMemory}
                className="inline-flex min-h-10 items-center rounded-xl bg-gradient-to-b from-[var(--brand-accent-bright)] to-[var(--brand-accent)] px-4 py-2 text-sm font-semibold text-[var(--brand-accent-text)] shadow-[0_6px_18px_-3px_rgba(91,61,245,0.45)] transition-all hover:brightness-105"
              >
                Accept &amp; Download
              </button>

              {supportsFileSystemStream && manifest.files.length === 1 && (
                <button
                  type="button"
                  onClick={() => void handleAcceptStreamToDisk()}
                  className="inline-flex min-h-10 items-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-4 py-2 text-sm font-medium text-[var(--brand-tint)] transition-colors hover:bg-[var(--brand-accent)]/15"
                >
                  Stream to Disk (Large Files)
                </button>
              )}

              <button
                type="button"
                onClick={() => sessionRef.current?.reject()}
                className="inline-flex min-h-10 items-center rounded-xl border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-subtle)]"
              >
                Decline
              </button>
            </div>
          )}
        </section>
      )}

      {progress && (
        <TransferProgressCard
          snapshot={progress}
          onPause={() => sessionRef.current?.pause()}
          onResume={() => sessionRef.current?.resume()}
          onCancel={() => sessionRef.current?.cancel()}
        />
      )}

      {receivedFiles.length > 0 && (
        <section
          aria-labelledby="received-files-heading"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm"
        >
          <h2
            id="received-files-heading"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Received Files
          </h2>
          <ul className="mt-3 divide-y divide-[var(--border-subtle)] text-xs">
            {receivedFiles.map((item) => (
              <li
                key={item.index}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono font-medium text-[var(--text-primary)]">
                    {item.relativePath}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    {formatBytes(item.size)} · SHA-256:{" "}
                    {item.sha256.slice(0, 14)}…
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-medium ${
                      item.verified
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {item.verified ? "Verified ✓" : "Mismatch"}
                  </span>
                  {item.savedDirectly ? (
                    <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                      Saved to disk
                    </span>
                  ) : (
                    item.blobUrl && (
                      <a
                        href={item.blobUrl}
                        download={item.name}
                        className="inline-flex min-h-8 items-center rounded-lg bg-[var(--brand-accent)] px-3 py-1 font-medium text-[var(--brand-accent-text)] hover:bg-[var(--brand-accent-hover)]"
                      >
                        Save
                      </a>
                    )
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
        disabled={isBusy}
      />

      <SessionHistoryList />
    </div>
  );
}
