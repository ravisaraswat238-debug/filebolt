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
    <details className="rounded-xl bg-[var(--surface-dropzone)] px-4 py-3 text-sm">
      <summary className="cursor-pointer select-none py-1 font-medium text-[var(--text-primary)]">
        Network &amp; TURN Relay Settings (Optional)
      </summary>
      <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
        By default FileBolt uses STUN for direct P2P connections. If strict NATs
        or corporate firewalls block direct UDP, add your{" "}
        <code>coturn</code> TURN server credentials below before starting.
      </p>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
        <div className="sm:col-span-2 md:col-span-1">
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
            className="mt-1 min-h-10 w-full rounded-lg bg-[var(--surface-card)] px-3 py-2 font-mono text-base text-[var(--text-primary)] shadow-[0_2px_8px_rgba(15,18,34,0.04)] disabled:opacity-60 sm:text-xs"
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
            className="mt-1 min-h-10 w-full rounded-lg bg-[var(--surface-card)] px-3 py-2 font-mono text-base text-[var(--text-primary)] shadow-[0_2px_8px_rgba(15,18,34,0.04)] disabled:opacity-60 sm:text-xs"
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
            className="mt-1 min-h-10 w-full rounded-lg bg-[var(--surface-card)] px-3 py-2 font-mono text-base text-[var(--text-primary)] shadow-[0_2px_8px_rgba(15,18,34,0.04)] disabled:opacity-60 sm:text-xs"
          />
        </div>
      </div>
    </details>
  );
}
