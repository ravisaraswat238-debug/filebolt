"use client";

import { useId } from "react";
import type { CustomTurnConfig } from "@/lib/p2p/ice";

interface TurnSettingsDisclosureProps {
  value: CustomTurnConfig;
  onChange: (next: CustomTurnConfig) => void;
  disabled?: boolean;
}

export function TurnSettingsDisclosure({
  value,
  onChange,
  disabled = false,
}: TurnSettingsDisclosureProps) {
  const urlId = useId();
  const userId = useId();
  const credId = useId();

  return (
    <details className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-3 text-sm">
      <summary className="cursor-pointer select-none font-medium text-[var(--text-primary)]">
        Network &amp; TURN Relay Settings (Optional)
      </summary>
      <p className="mt-2 text-xs text-[var(--text-secondary)]">
        By default FileBolt uses STUN for direct P2P connections. If strict NATs
        or corporate firewalls block direct UDP, add your{" "}
        <code>coturn</code> TURN server credentials below before starting.
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <div>
          <label
            htmlFor={urlId}
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            TURN / STUN URL
          </label>
          <input
            id={urlId}
            type="text"
            disabled={disabled}
            placeholder="turn:relay.example.com:3478"
            value={value.urls}
            onChange={(e) => onChange({ ...value, urls: e.target.value })}
            className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-page)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] disabled:opacity-60"
          />
        </div>
        <div>
          <label
            htmlFor={userId}
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Username
          </label>
          <input
            id={userId}
            type="text"
            disabled={disabled}
            value={value.username ?? ""}
            onChange={(e) => onChange({ ...value, username: e.target.value })}
            className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-page)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] disabled:opacity-60"
          />
        </div>
        <div>
          <label
            htmlFor={credId}
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Credential
          </label>
          <input
            id={credId}
            type="password"
            disabled={disabled}
            value={value.credential ?? ""}
            onChange={(e) => onChange({ ...value, credential: e.target.value })}
            className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-page)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] disabled:opacity-60"
          />
        </div>
      </div>
    </details>
  );
}
