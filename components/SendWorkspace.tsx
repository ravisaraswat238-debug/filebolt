"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { usePresence } from "@/components/PresenceProvider";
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
import type { UserSearchResult } from "@/lib/store";

export function SendWorkspace() {
  const { user, lastStatusUpdate } = usePresence();
  const searchInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<SenderSession | null>(null);

  const [emailQuery, setEmailQuery] = useState("");
  const [searchResults, setSearchResults] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedRecipient, setSelectedRecipient] =
    useState<UserSearchResult | null>(null);

  const [files, setFiles] = useState<SelectedFileItem[]>([]);
  const [isDragActive, setIsDragActive] = useState(false);
  const [activeTransferId, setActiveTransferId] = useState<string | null>(null);
  const [polledTransferUpdate, setPolledTransferUpdate] = useState<{
    id: string;
    status: string;
    receiverEmail: string;
  } | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [requestStateLabel, setRequestStateLabel] = useState<string | null>(
    null,
  );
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

  useEffect(() => {
    const trimmed = emailQuery.trim();
    if (trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/users/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal },
        );
        if (res.ok) {
          const data = (await res.json()) as { users: UserSearchResult[] };
          setSearchResults(data.users ?? []);
        }
      } catch {
        // Ignore aborted searches.
      } finally {
        setSearching(false);
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [emailQuery]);

  useEffect(() => {
    if (!activeTransferId) return;
    if (
      lastStatusUpdate?.id === activeTransferId &&
      lastStatusUpdate.status !== "pending"
    ) {
      return;
    }
    if (
      polledTransferUpdate?.id === activeTransferId &&
      polledTransferUpdate.status !== "pending"
    ) {
      return;
    }
    let active = true;
    const pollStatus = async () => {
      try {
        const res = await fetch(
          `/api/transfers/${encodeURIComponent(activeTransferId)}`,
          { cache: "no-store" },
        );
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          transfer?: {
            id: string;
            status: string;
            receiver: { email: string };
          };
        };
        if (active && data.transfer && data.transfer.status !== "pending") {
          setPolledTransferUpdate({
            id: data.transfer.id,
            status: data.transfer.status,
            receiverEmail: data.transfer.receiver.email,
          });
        }
      } catch {
        // Retry on next tick.
      }
    };

    const timer = setInterval(() => {
      void pollStatus();
    }, 2500);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [activeTransferId, lastStatusUpdate, polledTransferUpdate]);

  const effectiveStatus = useMemo(
    () =>
      lastStatusUpdate && lastStatusUpdate.id === activeTransferId
        ? {
            id: lastStatusUpdate.id,
            status: lastStatusUpdate.status,
            receiverEmail: lastStatusUpdate.receiver.email,
          }
        : polledTransferUpdate && polledTransferUpdate.id === activeTransferId
          ? polledTransferUpdate
          : null,
    [lastStatusUpdate, polledTransferUpdate, activeTransferId],
  );

  useEffect(() => {
    if (!effectiveStatus) return;
    if (effectiveStatus.status === "declined") {
      sessionRef.current?.cancel(
        `${effectiveStatus.receiverEmail} declined the transfer request.`,
      );
    }
  }, [effectiveStatus]);

  const effectiveRequestStateLabel =
    effectiveStatus?.status === "accepted"
      ? `${effectiveStatus.receiverEmail} accepted! Connecting WebRTC P2P…`
      : effectiveStatus?.status === "declined"
        ? `${effectiveStatus.receiverEmail} declined the transfer request.`
        : requestStateLabel;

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

  const handleSendTransferRequest = async () => {
    if (!selectedRecipient || files.length === 0) return;
    setRequestError(null);
    setPolledTransferUpdate(null);
    setVerifiedMap({});
    sessionRef.current?.destroy();

    const roomCode = generateRoomCode();
    try {
      const res = await fetch("/api/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiverId: selectedRecipient.id,
          roomCode,
          totalBytes,
          files: files.map((item) => ({
            name: item.file.name,
            relativePath: item.relativePath,
            size: item.file.size,
            mimeType: item.file.type || "application/octet-stream",
          })),
        }),
      });

      const data = (await res.json()) as {
        transfer?: { id: string };
        recipientOnline?: boolean;
        error?: string;
      };

      if (!res.ok || !data.transfer) {
        setRequestError(data.error || "Failed to send transfer request.");
        return;
      }

      const transferId = data.transfer.id;
      setActiveTransferId(transferId);
      setRequestStateLabel(
        data.recipientOnline
          ? `Request sent to ${selectedRecipient.email}. Waiting for them to accept…`
          : `Request queued for ${selectedRecipient.email} (currently offline). Waiting for them to come online and accept…`,
      );

      const session = new SenderSession({
        room: roomCode,
        files,
        customTurn: turnConfig.urls.trim() ? turnConfig : null,
        onProgress: (snapshot) => setProgress(snapshot),
        onVerifiedFile: (fileIndex, verified) => {
          setVerifiedMap((prev) => ({ ...prev, [fileIndex]: verified }));
        },
        onCompleted: (record) => {
          appendTransferHistory(record);
          setRequestStateLabel(
            `Transfer to ${selectedRecipient.email} completed.`,
          );
        },
      });
      sessionRef.current = session;
      session.start();
    } catch {
      setRequestError("Network error while creating transfer request.");
    }
  };

  const handleReset = () => {
    sessionRef.current?.destroy();
    sessionRef.current = null;
    setActiveTransferId(null);
    setPolledTransferUpdate(null);
    setRequestError(null);
    setRequestStateLabel(null);
    setProgress(null);
    setVerifiedMap({});
    setFiles([]);
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-7">
      {/* Centered Hero */}
      <section className="flex flex-col items-center pt-1 text-center">
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--brand-tint)]">
          Signed in as {user?.email} · Direct P2P Transfer
        </p>

        <h1 className="mt-3 text-4xl font-extrabold tracking-[-0.03em] text-[var(--text-primary)] sm:text-5xl">
          Send Files to Any User
        </h1>

        <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--text-secondary)]">
          Search for a recipient by their{" "}
          <strong className="font-semibold text-[var(--text-primary)]">
            Gmail address
          </strong>
          , select your files, and stream directly once they accept your
          request.
        </p>
      </section>

      {/* Step 1: Search & Select Recipient by Email */}
      <section
        aria-labelledby="recipient-step-heading"
        className="rounded-[24px] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-[0_14px_40px_-14px_rgba(15,18,34,0.06)]"
      >
        <div className="flex items-center justify-between gap-2">
          <h2
            id="recipient-step-heading"
            className="text-sm font-bold tracking-tight text-[var(--text-primary)]"
          >
            1. Find Recipient by Email
          </h2>
          {selectedRecipient && !isTransferActive && (
            <button
              type="button"
              onClick={() => {
                setSelectedRecipient(null);
                setEmailQuery("");
                setSearchResults([]);
              }}
              className="inline-flex min-h-8 items-center rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--brand-tint)] hover:bg-[var(--surface-subtle)]"
            >
              Change recipient
            </button>
          )}
        </div>

        {selectedRecipient ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--brand-accent)]/35 bg-[var(--surface-dropzone)] px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[var(--brand-accent-bright)] to-[var(--brand-accent)] text-sm font-bold text-white">
                {selectedRecipient.name.slice(0, 1).toUpperCase()}
              </span>
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {selectedRecipient.name}
                </p>
                <p className="font-mono text-xs text-[var(--text-secondary)]">
                  {selectedRecipient.email}
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-xs font-medium ${
                selectedRecipient.online
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  selectedRecipient.online ? "bg-emerald-500" : "bg-slate-400"
                }`}
              />
              {selectedRecipient.online ? "Online" : "Offline"}
            </span>
          </div>
        ) : (
          <search className="mt-3">
            <label
              htmlFor={searchInputId}
              className="block text-xs text-[var(--text-secondary)]"
            >
              Type at least 2 characters of the receiver&apos;s Gmail address or
              name:
            </label>
            <input
              id={searchInputId}
              type="search"
              placeholder="Search user by email (e.g. friend@gmail.com)"
              value={emailQuery}
              onChange={(e) => {
                const next = e.target.value;
                setEmailQuery(next);
                if (next.trim().length < 2) {
                  setSearchResults([]);
                  setSearching(false);
                }
              }}
              className="mt-2 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-dropzone)] px-4 py-2.5 text-sm text-[var(--text-primary)]"
            />

            {searching && (
              <p className="mt-2 text-xs text-[var(--text-secondary)]">
                Searching users…
              </p>
            )}

            {!searching &&
              emailQuery.trim().length >= 2 &&
              searchResults.length === 0 && (
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  No signed-up users matched &ldquo;{emailQuery.trim()}&rdquo;.
                  Ask them to sign in to FileBolt with their Gmail first.
                </p>
              )}

            {searchResults.length > 0 && (
              <ul className="mt-3 divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)]">
                {searchResults.map((candidate) => (
                  <li key={candidate.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedRecipient(candidate)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-subtle)]"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-subtle)] font-semibold text-[var(--brand-tint)]">
                          {candidate.name.slice(0, 1).toUpperCase()}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-[var(--text-primary)]">
                            {candidate.name}
                          </p>
                          <p className="font-mono text-xs text-[var(--text-secondary)]">
                            {candidate.email}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                          candidate.online
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            candidate.online ? "bg-emerald-500" : "bg-slate-400"
                          }`}
                        />
                        {candidate.online ? "Online" : "Offline"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </search>
        )}
      </section>

      {/* Step 2: Select Files or Folder */}
      <section aria-labelledby="files-step-heading">
        <div className="rounded-[24px] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 shadow-[0_20px_60px_-15px_rgba(15,18,34,0.08)] sm:p-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!isTransferActive) setIsDragActive(true);
            }}
            onDragLeave={() => setIsDragActive(false)}
            onDrop={handleDrop}
            className={`rounded-[18px] border-2 border-dashed px-6 py-10 text-center transition-colors ${
              isDragActive
                ? "border-[var(--brand-accent)] bg-[var(--brand-accent)]/8"
                : "border-[var(--border-strong)] bg-[var(--surface-dropzone)]"
            } ${isTransferActive ? "opacity-60" : ""}`}
          >
            <div className="relative mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[var(--brand-accent-bright)] to-[var(--brand-accent)] text-white shadow-[0_10px_25px_-5px_rgba(91,61,245,0.5)]">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-6 w-6 fill-none stroke-current"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 16V4m0 0-4 4m4-4 4 4" />
                <path d="M20 16v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2" />
              </svg>
            </div>

            <h2
              id="files-step-heading"
              className="mt-4 text-lg font-bold tracking-tight text-[var(--text-primary)]"
            >
              2. Drop files or a folder
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-[var(--text-secondary)]">
              Files stream directly to{" "}
              <span className="font-mono font-medium text-[var(--text-primary)]">
                {selectedRecipient ? selectedRecipient.email : "your recipient"}
              </span>{" "}
              only after they accept.
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={isTransferActive}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-10 items-center rounded-xl bg-gradient-to-b from-[var(--brand-accent-bright)] to-[var(--brand-accent)] px-5 py-2 text-sm font-semibold text-[var(--brand-accent-text)] shadow-[0_6px_18px_-3px_rgba(91,61,245,0.45)] transition-all hover:brightness-105 disabled:opacity-50"
              >
                Select Files
              </button>
              <button
                type="button"
                disabled={isTransferActive}
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex min-h-10 items-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-5 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-subtle)] disabled:opacity-50"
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
              64 KB encrypted WebRTC chunks · original quality · SHA-256
              verified
            </span>
          </div>
        </div>
      </section>

      {/* Step 3: Staged Files + Send Request Action */}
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
                3. Confirm &amp; Send Transfer Request ({files.length}{" "}
                {files.length === 1 ? "file" : "files"})
              </h2>
              <p className="font-mono text-xs text-[var(--text-secondary)]">
                Total payload: {formatBytes(totalBytes)}
              </p>
            </div>
            {!isTransferActive && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex min-h-8 items-center rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]"
              >
                Clear files
              </button>
            )}
          </div>

          <ul className="mt-3 max-h-56 divide-y divide-[var(--border-subtle)] overflow-y-auto text-xs">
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
                  {!isTransferActive && !activeTransferId && (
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

          {requestError && (
            <p
              role="alert"
              className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {requestError}
            </p>
          )}

          {effectiveRequestStateLabel && (
            <p
              role="status"
              aria-live="polite"
              className="mt-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-dropzone)] px-3.5 py-2.5 text-xs font-medium text-[var(--text-primary)]"
            >
              {effectiveRequestStateLabel}
            </p>
          )}

          {!activeTransferId ? (
            <div className="mt-4">
              <button
                type="button"
                disabled={!selectedRecipient}
                onClick={() => void handleSendTransferRequest()}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-gradient-to-b from-[var(--brand-accent-bright)] to-[var(--brand-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--brand-accent-text)] shadow-[0_6px_18px_-3px_rgba(91,61,245,0.45)] transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {selectedRecipient
                  ? `Send Transfer Request to ${selectedRecipient.email}`
                  : "Select a recipient above first"}
              </button>
            </div>
          ) : (
            (progress?.phase === "completed" ||
              progress?.phase === "error") && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--border-strong)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]"
                >
                  Start Another Transfer
                </button>
              </div>
            )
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

      <TurnSettingsDisclosure
        value={turnConfig}
        onChange={setTurnConfig}
        disabled={isTransferActive}
      />

      <SessionHistoryList />
    </div>
  );
}
