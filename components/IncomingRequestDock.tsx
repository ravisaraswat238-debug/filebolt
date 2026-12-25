"use client";

import { usePresence } from "@/components/PresenceProvider";
import { TransferProgressCard } from "@/components/TransferProgressCard";
import { formatBytes } from "@/lib/p2p/format";
import type { TransferRequestRecord } from "@/lib/store";

export function IncomingRequestDock() {
  const {
    user,
    pendingTransfers,
    activeReceive,
    acceptTransfer,
    declineTransfer,
    pauseActiveReceive,
    resumeActiveReceive,
    cancelActiveReceive,
    dismissActiveReceive,
  } = usePresence();

  if (!user || (pendingTransfers.length === 0 && !activeReceive)) {
    return null;
  }

  const supportsFileSystemStream =
    typeof window !== "undefined" && "showSaveFilePicker" in window;

  const handleStreamToDisk = async (transfer: TransferRequestRecord) => {
    if (transfer.fileCount !== 1 || !transfer.files[0]) return;
    try {
      const picker = window as unknown as {
        showSaveFilePicker: (options?: {
          suggestedName?: string;
        }) => Promise<FileSystemFileHandle>;
      };
      const handle = await picker.showSaveFilePicker({
        suggestedName: transfer.files[0].name,
      });
      const writable = await handle.createWritable();
      await acceptTransfer(transfer, writable);
    } catch {
      // User dismissed file picker.
    }
  };

  return (
    <aside
      aria-label="Incoming file transfer requests"
      className="mx-auto mb-5 flex w-full max-w-3xl flex-col gap-4 sm:mb-6"
    >
      {pendingTransfers.map((transfer) => (
        <div
          key={transfer.id}
          role="status"
          aria-live="polite"
          className="rounded-[20px] bg-[var(--surface-card)] p-4 shadow-[0_14px_40px_-10px_rgba(255,90,52,0.22)] sm:p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--brand-accent-bright)] to-[var(--brand-accent)] text-sm font-bold text-[var(--brand-accent-text)]">
                {transfer.sender.name.slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand-tint)]">
                  Incoming Transfer Request
                </p>
                <p className="break-words text-sm font-semibold text-[var(--text-primary)]">
                  {transfer.sender.name}{" "}
                  <span className="break-all font-mono text-xs font-normal text-[var(--text-secondary)]">
                    ({transfer.sender.email})
                  </span>
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-[var(--surface-subtle)] px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--brand-tint)]">
              {transfer.fileCount} {transfer.fileCount === 1 ? "file" : "files"}{" "}
              · {formatBytes(transfer.totalBytes)}
            </span>
          </div>

          <ul className="mt-3 max-h-32 overflow-y-auto rounded-xl bg-[var(--surface-dropzone)] px-3 py-1 text-xs">
            {transfer.files.map((file, idx) => (
              <li
                key={`${file.relativePath}-${idx}`}
                className="flex items-center justify-between gap-3 py-2"
              >
                <span className="min-w-0 flex-1 truncate font-mono text-[var(--text-primary)]">
                  {file.relativePath}
                </span>
                <span className="shrink-0 font-mono tabular-nums text-[var(--text-secondary)]">
                  {formatBytes(file.size)}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={() => void acceptTransfer(transfer)}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-gradient-to-b from-[var(--brand-accent-bright)] to-[var(--brand-accent)] px-4 py-2 text-sm font-semibold text-[var(--brand-accent-text)] shadow-[0_6px_18px_-3px_rgba(255,90,52,0.38)] transition-all hover:brightness-105 sm:min-h-10 sm:w-auto"
            >
              Accept &amp; Receive
            </button>

            {supportsFileSystemStream && transfer.fileCount === 1 && (
              <button
                type="button"
                onClick={() => void handleStreamToDisk(transfer)}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[var(--surface-subtle)] px-4 py-2 text-sm font-medium text-[var(--brand-tint)] transition-colors hover:bg-[var(--brand-accent)]/15 sm:min-h-10 sm:w-auto"
              >
                Accept &amp; Stream to Disk
              </button>
            )}

            <button
              type="button"
              onClick={() => void declineTransfer(transfer.id)}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[var(--surface-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--brand-accent)]/15 sm:min-h-10 sm:w-auto"
            >
              Decline
            </button>
          </div>
        </div>
      ))}

      {activeReceive && activeReceive.progress && (
        <div className="flex flex-col gap-3.5 rounded-[20px] bg-[var(--surface-card)] p-3.5 shadow-[0_14px_40px_-14px_rgba(15,18,34,0.09)] sm:gap-4 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 sm:px-1">
            <p className="min-w-0 flex-1 break-words text-xs font-semibold text-[var(--text-primary)]">
              Receiving from{" "}
              <span className="break-all font-mono text-[var(--brand-tint)]">
                {activeReceive.transfer.sender.email}
              </span>
            </p>
            {(activeReceive.progress.phase === "completed" ||
              activeReceive.progress.phase === "error") && (
              <button
                type="button"
                onClick={dismissActiveReceive}
                className="inline-flex min-h-9 shrink-0 items-center rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] sm:min-h-8"
              >
                Dismiss
              </button>
            )}
          </div>

          <TransferProgressCard
            snapshot={activeReceive.progress}
            onPause={pauseActiveReceive}
            onResume={resumeActiveReceive}
            onCancel={cancelActiveReceive}
          />

          {activeReceive.receivedFiles.length > 0 && (
            <ul className="rounded-xl bg-[var(--surface-dropzone)] px-3 py-1 text-xs sm:px-3.5">
              {activeReceive.receivedFiles.map((item) => (
                <li
                  key={item.index}
                  className="flex flex-col gap-2 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono font-medium text-[var(--text-primary)]">
                      {item.relativePath}
                    </p>
                    <p className="mt-0.5 break-all font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                      {formatBytes(item.size)} · SHA-256:{" "}
                      {item.sha256.slice(0, 14)}…
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-medium ${
                        item.verified
                          ? "bg-[var(--brand-accent)]/15 text-[var(--text-primary)]"
                          : "bg-[var(--text-primary)] text-white"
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
                          className="inline-flex min-h-9 items-center rounded-lg bg-[var(--brand-accent)] px-3.5 py-1 font-medium text-[var(--brand-accent-text)] hover:bg-[var(--brand-accent-hover)] sm:min-h-8 sm:px-3"
                        >
                          Save
                        </a>
                      )
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </aside>
  );
}
