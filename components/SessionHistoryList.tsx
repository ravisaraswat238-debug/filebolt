"use client";

import { formatBytes, formatSpeed } from "@/lib/p2p/format";
import { clearTransferHistory, useTransferHistory } from "@/lib/p2p/history";

export function SessionHistoryList() {
  const records = useTransferHistory();

  if (records.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="history-heading"
      className="rounded-2xl bg-[var(--surface-card)] p-4 shadow-[0_14px_40px_-14px_rgba(15,18,34,0.08)] sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <h2
          id="history-heading"
          className="text-base font-semibold text-[var(--text-primary)]"
        >
          Recent P2P Transfers
        </h2>
        <button
          type="button"
          onClick={clearTransferHistory}
          className="inline-flex min-h-9 shrink-0 items-center rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] sm:min-h-8"
        >
          Clear history
        </button>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="history-heading"
        className="history-table-wrapper mt-3"
      >
        <table className="history-table text-left text-xs">
          <caption className="visually-hidden">
            Completed peer-to-peer transfers stored locally in this browser
          </caption>
          <thead>
            <tr className="text-[var(--text-secondary)]">
              <th scope="col" className="py-2 pr-3 font-medium">
                Direction
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Files
              </th>
              <th scope="col" className="py-2 pr-3 font-medium whitespace-nowrap">
                Size
              </th>
              <th scope="col" className="py-2 pr-3 font-medium whitespace-nowrap">
                Avg Speed
              </th>
              <th scope="col" className="py-2 font-medium whitespace-nowrap">
                Integrity
              </th>
            </tr>
          </thead>
          <tbody className="text-[var(--text-primary)]">
            {records.map((rec) => (
              <tr key={rec.id}>
                <th
                  scope="row"
                  className="py-2.5 pr-3 font-semibold capitalize whitespace-nowrap"
                >
                  {rec.direction}
                </th>
                <td
                  data-label="Files"
                  className="break-all py-2.5 pr-3 font-mono sm:max-w-[12rem] sm:truncate sm:break-normal md:max-w-xs"
                >
                  {rec.fileNames.length === 1
                    ? rec.fileNames[0]
                    : `${rec.fileNames.length} files (${rec.fileNames[0]}…)`}
                </td>
                <td
                  data-label="Size"
                  className="py-2.5 pr-3 font-mono tabular-nums whitespace-nowrap"
                >
                  {formatBytes(rec.totalBytes)}
                </td>
                <td
                  data-label="Avg Speed"
                  className="py-2.5 pr-3 font-mono tabular-nums whitespace-nowrap"
                >
                  {formatSpeed(rec.averageSpeedBytesPerSec)}
                </td>
                <td
                  data-label="Integrity"
                  className="py-2.5 font-mono tabular-nums whitespace-nowrap"
                >
                  {rec.verifiedCount}/{rec.totalFiles} verified
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
