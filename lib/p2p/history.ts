"use client";

import { useSyncExternalStore } from "react";
import type { CompletedTransferRecord } from "@/lib/p2p/types";

const STORAGE_KEY = "filebolt_transfer_history_v1";
const EMPTY_LIST: CompletedTransferRecord[] = [];

let cachedRaw: string | null = null;
let cachedParsed: CompletedTransferRecord[] = EMPTY_LIST;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      callback();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): CompletedTransferRecord[] {
  if (typeof window === "undefined") return EMPTY_LIST;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = EMPTY_LIST;
      return cachedParsed;
    }
    const parsed = JSON.parse(raw) as CompletedTransferRecord[];
    cachedParsed = Array.isArray(parsed) ? parsed : EMPTY_LIST;
  } catch {
    cachedParsed = EMPTY_LIST;
  }
  return cachedParsed;
}

function getServerSnapshot(): CompletedTransferRecord[] {
  return EMPTY_LIST;
}

export function appendTransferHistory(record: CompletedTransferRecord): void {
  if (typeof window === "undefined") return;
  const current = getSnapshot();
  const next = [record, ...current].slice(0, 15);
  try {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = next;
  } catch {
    cachedParsed = next;
  }
  notifyListeners();
}

export function clearTransferHistory(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage access errors in restricted browsing modes.
  }
  cachedRaw = null;
  cachedParsed = EMPTY_LIST;
  notifyListeners();
}

export function useTransferHistory(): CompletedTransferRecord[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
