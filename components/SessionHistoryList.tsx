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
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm"
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id="history-heading"
          className="text-base font-semibold text-[var(--text-primary)]"
        >
          Recent P2P Transfers
        </h2>
        <button
          type="button"
          onClick={clearTransferHistory}
          className="inline-flex min-h-8 items-center rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]"
        >
          Clear history
        </button>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <caption className="visually-hidden">
            Completed peer-to-peer transfers stored locally in this browser
          </caption>
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
              <th scope="col" className="py-2 pr-3 font-medium">
                Direction
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Files
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Size
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Avg Speed
              </th>
              <th scope="col" className="py-2 font-medium">
                Integrity
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {records.map((rec) => (
              <tr key={rec.id} className="text-[var(--text-primary)]">
                <td className="py-2.5 pr-3 font-medium capitalize">
                  {rec.direction}
                </td>
                <td className="max-w-xs truncate py-2.5 pr-3 font-mono">
                  {rec.fileNames.length === 1
                    ? rec.fileNames[0]
                    : `${rec.fileNames.length} files (${rec.fileNames[0]}…)`}
                </td>
                <td className="py-2.5 pr-3 font-mono">
                  {formatBytes(rec.totalBytes)}
                </td>
                <td className="py-2.5 pr-3 font-mono">
                  {formatSpeed(rec.averageSpeedBytesPerSec)}
                </td>
                <td className="py-2.5 font-mono">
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
