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
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
    case "p2p-stun":
      return "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300";
    case "turn-relay":
      return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300";
    default:
      return "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]";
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
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`h-2.5 w-2.5 rounded-full ${
              snapshot.phase === "completed"
                ? "bg-emerald-500"
                : snapshot.phase === "error"
                  ? "bg-rose-500"
                  : snapshot.phase === "paused"
                    ? "bg-amber-500"
                    : "animate-pulse bg-[var(--brand-accent)]"
            }`}
          />
          <span className="text-sm font-semibold text-[var(--text-primary)]">
            {PHASE_LABELS[snapshot.phase]}
          </span>
        </div>

        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-xs font-medium ${routeBadgeStyle(
            snapshot.iceRoute,
          )}`}
        >
          {snapshot.iceCandidatePairSummary}
        </span>
      </div>

      <p className="mt-2 text-sm text-[var(--text-secondary)]">
        {snapshot.statusMessage}
      </p>

      <div className="mt-4">
        <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
          <label
            htmlFor={progressId}
            className="truncate font-medium text-[var(--text-primary)]"
          >
            {snapshot.currentFileName || "Transfer progress"}
          </label>
          <span className="shrink-0 font-mono text-[var(--text-secondary)]">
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

      <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[var(--surface-subtle)] p-3 text-xs sm:grid-cols-4">
        <div>
          <dt className="text-[var(--text-secondary)]">Transferred</dt>
          <dd className="mt-0.5 font-mono font-medium text-[var(--text-primary)]">
            {formatBytes(snapshot.bytesTransferred)} /{" "}
            {formatBytes(snapshot.totalBytes)}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--text-secondary)]">Speed</dt>
          <dd className="mt-0.5 font-mono font-medium text-[var(--text-primary)]">
            {formatSpeed(snapshot.speedBytesPerSec)}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--text-secondary)]">ETA</dt>
          <dd className="mt-0.5 font-mono font-medium text-[var(--text-primary)]">
            {formatEta(snapshot.etaSeconds)}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--text-secondary)]">Files</dt>
          <dd className="mt-0.5 font-mono font-medium text-[var(--text-primary)]">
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
              className="inline-flex min-h-9 items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] px-3.5 py-1.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-subtle)]"
            >
              Pause
            </button>
          )}
          {canResume && (
            <button
              type="button"
              onClick={onResume}
              className="inline-flex min-h-9 items-center rounded-lg bg-[var(--brand-accent)] px-3.5 py-1.5 text-sm font-medium text-[var(--brand-accent-text)] transition-colors hover:bg-[var(--brand-accent-hover)]"
            >
              Resume
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-9 items-center rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-1.5 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-500/20 dark:text-rose-300"
            >
              Cancel
            </button>
          )}
        </div>
      )}

      {/* Polite status announcement for screen readers on terminal states */}
      <div role="status" aria-live="polite" className="visually-hidden">
        {snapshot.phase === "completed" || snapshot.phase === "error"
          ? snapshot.statusMessage
          : ""}
      </div>
    </section>
  );
}
