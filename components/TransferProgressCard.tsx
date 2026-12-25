"use client";

import { useId } from "react";
import { formatBytes, formatEta, formatSpeed } from "@/lib/p2p/format";
import type { IceRouteType, TransferProgressSnapshot } from "@/lib/p2p/types";

interface TransferProgressCardProps {
  snapshot: TransferProgressSnapshot;
  onPause?: () => void;
  onResume?: () => void;
  onCancel?: () => void;
}

const PHASE_LABELS: Record<TransferProgressSnapshot["phase"], string> = {
  idle: "Idle",
  "waiting-for-peer": "Waiting for peer",
  negotiating: "Negotiating WebRTC",
  connected: "Connected",
  transferring: "Transferring",
  paused: "Paused",
  completed: "Completed",
  error: "Stopped",
};

function routeBadgeStyle(route: IceRouteType): string {
  switch (route) {
    case "direct-lan":
      return "bg-[var(--brand-accent)]/15 text-[var(--text-primary)]";
    case "p2p-stun":
      return "bg-[var(--surface-subtle)] text-[var(--brand-tint)]";
    case "turn-relay":
      return "bg-[var(--text-primary)] text-white";
    default:
      return "bg-[var(--surface-subtle)] text-[var(--text-secondary)]";
  }
}

export function TransferProgressCard({
  snapshot,
  onPause,
  onResume,
  onCancel,
}: TransferProgressCardProps) {
  const progressId = useId();
  const isIndeterminate =
    snapshot.phase === "waiting-for-peer" || snapshot.phase === "negotiating";

  const percent =
    snapshot.totalBytes > 0
      ? Math.min(
          100,
          Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100),
        )
      : 0;

  const canPause = snapshot.phase === "transferring" && Boolean(onPause);
  const canResume = snapshot.phase === "paused" && Boolean(onResume);
  const canCancel =
    (snapshot.phase === "waiting-for-peer" ||
      snapshot.phase === "negotiating" ||
      snapshot.phase === "connected" ||
      snapshot.phase === "transferring" ||
      snapshot.phase === "paused") &&
    Boolean(onCancel);

  return (
    <section
      aria-label="Live transfer telemetry"
      className="rounded-2xl bg-[var(--surface-card)] p-4 shadow-[0_14px_40px_-14px_rgba(15,18,34,0.08)] sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
              snapshot.phase === "completed"
                ? "bg-[var(--brand-accent)]"
                : snapshot.phase === "error"
                  ? "bg-[var(--text-primary)]"
                  : snapshot.phase === "paused"
                    ? "bg-[var(--text-secondary)]"
                    : "animate-pulse bg-[var(--brand-accent)]"
            }`}
          />
          <span className="text-sm font-semibold text-[var(--text-primary)]">
            {PHASE_LABELS[snapshot.phase]}
          </span>
        </div>

        <span
          className={`inline-flex max-w-full items-center break-words rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium leading-tight sm:text-xs ${routeBadgeStyle(
            snapshot.iceRoute,
          )}`}
        >
          {snapshot.iceCandidatePairSummary}
        </span>
      </div>

      <p className="mt-2 break-words text-sm text-[var(--text-secondary)]">
        {snapshot.statusMessage}
      </p>

      <div className="mt-4">
        <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
          <label
            htmlFor={progressId}
            className="min-w-0 truncate font-medium text-[var(--text-primary)]"
          >
            {snapshot.currentFileName || "Transfer progress"}
          </label>
          <span className="shrink-0 font-mono tabular-nums text-[var(--text-secondary)]">
            {isIndeterminate ? "Connecting…" : `${percent}%`}
          </span>
        </div>

        <progress
          id={progressId}
          className="bolt-progress"
          max={isIndeterminate ? undefined : Math.max(1, snapshot.totalBytes)}
          value={isIndeterminate ? undefined : snapshot.bytesTransferred}
        />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl bg-[var(--surface-subtle)] p-3 text-[11px] sm:grid-cols-4 sm:gap-3 sm:text-xs">
        <div className="min-w-0">
          <dt className="text-[var(--text-secondary)]">Transferred</dt>
          <dd className="mt-0.5 break-words font-mono font-medium tabular-nums text-[var(--text-primary)]">
            {formatBytes(snapshot.bytesTransferred)} /{" "}
            {formatBytes(snapshot.totalBytes)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[var(--text-secondary)]">Speed</dt>
          <dd className="mt-0.5 font-mono font-medium tabular-nums text-[var(--text-primary)]">
            {formatSpeed(snapshot.speedBytesPerSec)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[var(--text-secondary)]">ETA</dt>
          <dd className="mt-0.5 font-mono font-medium tabular-nums text-[var(--text-primary)]">
            {formatEta(snapshot.etaSeconds)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[var(--text-secondary)]">Files</dt>
          <dd className="mt-0.5 font-mono font-medium tabular-nums text-[var(--text-primary)]">
            {snapshot.activeFilesCompleted} / {snapshot.totalFiles}
          </dd>
        </div>
      </dl>

      {(canPause || canResume || canCancel) && (
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          {canPause && (
            <button
              type="button"
              onClick={onPause}
              className="inline-flex min-h-10 flex-1 items-center justify-center rounded-xl bg-[var(--surface-subtle)] px-3.5 py-1.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--brand-accent)]/15 sm:min-h-9 sm:flex-none"
            >
              Pause
            </button>
          )}
          {canResume && (
            <button
              type="button"
              onClick={onResume}
              className="inline-flex min-h-10 flex-1 items-center justify-center rounded-xl bg-gradient-to-b from-[var(--brand-accent-bright)] to-[var(--brand-accent)] px-3.5 py-1.5 text-sm font-semibold text-[var(--brand-accent-text)] shadow-sm transition-all hover:brightness-105 sm:min-h-9 sm:flex-none"
            >
              Resume
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-10 flex-1 items-center justify-center rounded-xl bg-[var(--text-primary)] px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:bg-[var(--text-primary)]/85 sm:min-h-9 sm:flex-none"
            >
              Cancel
            </button>
          )}
        </div>
      )}

      <div role="status" aria-live="polite" className="visually-hidden">
        {snapshot.phase === "completed" || snapshot.phase === "error"
          ? snapshot.statusMessage
          : ""}
      </div>
    </section>
  );
}
