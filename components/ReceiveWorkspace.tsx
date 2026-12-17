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
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          Receive a P2P transfer
        </h1>
        <p className="max-w-2xl text-sm text-[var(--text-secondary)] sm:text-base">
          Enter the sender&apos;s room code to open a direct WebRTC DataChannel.
          You can inspect incoming files before accepting and verify SHA-256
          checksums on arrival.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              connectToRoom(roomInput);
            }}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm"
          >
            <label
              htmlFor={inputId}
              className="block text-sm font-semibold text-[var(--text-primary)]"
            >
              Transfer Room Code
            </label>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Ask the sender for their 6-character code (e.g.{" "}
              <code>7K9-M2P</code>).
            </p>

            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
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
                className="flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-page)] px-3.5 py-2.5 font-mono text-base uppercase tracking-widest text-[var(--text-primary)]"
              />
              <button
                type="submit"
                disabled={normalizeRoomCodeInput(roomInput).length < 4}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--brand-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--brand-accent-text)] shadow-sm transition-colors hover:bg-[var(--brand-accent-hover)] disabled:opacity-45"
              >
                {activeRoom ? "Reconnect" : "Connect"}
              </button>
            </div>
          </form>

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
                    className="inline-flex min-h-10 items-center rounded-xl bg-[var(--brand-accent)] px-4 py-2 text-sm font-semibold text-[var(--brand-accent-text)] shadow-sm transition-colors hover:bg-[var(--brand-accent-hover)]"
                  >
                    Accept &amp; Download
                  </button>

                  {supportsFileSystemStream && manifest.files.length === 1 && (
                    <button
                      type="button"
                      onClick={() => void handleAcceptStreamToDisk()}
                      className="inline-flex min-h-10 items-center rounded-xl border border-[var(--brand-accent)]/40 bg-[var(--brand-accent)]/10 px-4 py-2 text-sm font-medium text-[var(--brand-accent)] transition-colors hover:bg-[var(--brand-accent)]/18"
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

          <TurnSettingsDisclosure
            value={turnConfig}
            onChange={setTurnConfig}
            disabled={isBusy}
          />
        </div>

        <div className="flex flex-col gap-5 lg:col-span-6">
          {progress ? (
            <TransferProgressCard
              snapshot={progress}
              onPause={() => sessionRef.current?.pause()}
              onResume={() => sessionRef.current?.resume()}
              onCancel={() => sessionRef.current?.cancel()}
            />
          ) : (
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 text-sm text-[var(--text-secondary)]">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Ready to connect
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed">
                Once connected to the sender&apos;s room, this panel displays
                live ICE routing (Direct LAN vs. STUN vs. TURN), chunk
                throughput, and SHA-256 verification status.
              </p>
            </section>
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
        </div>
      </div>

      <SessionHistoryList />
    </div>
  );
}
