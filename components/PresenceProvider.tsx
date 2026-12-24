"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { SessionUser } from "@/lib/auth/session";
import { appendTransferHistory } from "@/lib/p2p/history";
import { ReceiverSession, type ReceivedFileItem } from "@/lib/p2p/receiver";
import type { TransferProgressSnapshot } from "@/lib/p2p/types";
import type { TransferRequestRecord } from "@/lib/store";

interface ActiveIncomingReceive {
  transfer: TransferRequestRecord;
  progress: TransferProgressSnapshot | null;
  receivedFiles: ReceivedFileItem[];
}

interface PresenceContextValue {
  user: SessionUser | null;
  googleOAuthEnabled: boolean;
  storageMode: "postgresql" | "memory-fallback";
  pendingTransfers: TransferRequestRecord[];
  activeReceive: ActiveIncomingReceive | null;
  lastStatusUpdate: TransferRequestRecord | null;
  acceptTransfer: (
    transfer: TransferRequestRecord,
    directWritable?: FileSystemWritableFileStream | null,
  ) => Promise<void>;
  declineTransfer: (transferId: string) => Promise<void>;
  pauseActiveReceive: () => void;
  resumeActiveReceive: () => void;
  cancelActiveReceive: () => void;
  dismissActiveReceive: () => void;
  setSessionUser: (user: SessionUser | null) => void;
  logout: () => Promise<void>;
}

const PresenceContext = createContext<PresenceContextValue | null>(null);

export function usePresence(): PresenceContextValue {
  const ctx = useContext(PresenceContext);
  if (!ctx) {
    throw new Error("usePresence must be used inside PresenceProvider.");
  }
  return ctx;
}

export function PresenceProvider({
  initialUser,
  googleOAuthEnabled,
  storageMode,
  children,
}: {
  initialUser: SessionUser | null;
  googleOAuthEnabled: boolean;
  storageMode: "postgresql" | "memory-fallback";
  children: React.ReactNode;
}) {
  const router = useRouter();
  const receiverRef = useRef<ReceiverSession | null>(null);

  const [user, setUser] = useState<SessionUser | null>(initialUser);
  const [pendingTransfers, setPendingTransfers] = useState<
    TransferRequestRecord[]
  >([]);
  const [activeReceive, setActiveReceive] =
    useState<ActiveIncomingReceive | null>(null);
  const [lastStatusUpdate, setLastStatusUpdate] =
    useState<TransferRequestRecord | null>(null);

  useEffect(() => {
    if (!user) {
      return;
    }

    const source = new EventSource("/api/presence");

    source.addEventListener("snapshot", (event) => {
      const data = JSON.parse((event as MessageEvent<string>).data) as {
        pendingTransfers: TransferRequestRecord[];
      };
      setPendingTransfers(data.pendingTransfers ?? []);
    });

    source.addEventListener("incoming-transfer", (event) => {
      const transfer = JSON.parse(
        (event as MessageEvent<string>).data,
      ) as TransferRequestRecord;
      setPendingTransfers((prev) => {
        if (prev.some((t) => t.id === transfer.id)) return prev;
        return [transfer, ...prev];
      });
    });

    source.addEventListener("transfer-status", (event) => {
      const updated = JSON.parse(
        (event as MessageEvent<string>).data,
      ) as TransferRequestRecord;
      setLastStatusUpdate(updated);
      if (updated.status !== "pending") {
        setPendingTransfers((prev) => prev.filter((t) => t.id !== updated.id));
      }
    });

    let active = true;
    const syncPending = async () => {
      try {
        const res = await fetch("/api/transfers", { cache: "no-store" });
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          pending?: TransferRequestRecord[];
        };
        if (active && Array.isArray(data.pending)) {
          setPendingTransfers(data.pending);
        }
      } catch {
        // Transient network errors retry on next tick.
      }
    };

    const pollTimer = setInterval(() => {
      void syncPending();
    }, 3000);

    return () => {
      active = false;
      clearInterval(pollTimer);
      source.close();
    };
  }, [user]);

  useEffect(() => {
    return () => {
      receiverRef.current?.destroy();
      receiverRef.current = null;
    };
  }, []);

  const acceptTransfer = useCallback(
    async (
      transfer: TransferRequestRecord,
      directWritable?: FileSystemWritableFileStream | null,
    ) => {
      receiverRef.current?.destroy();
      setPendingTransfers((prev) => prev.filter((t) => t.id !== transfer.id));

      setActiveReceive({
        transfer: { ...transfer, status: "accepted" },
        progress: {
          phase: "waiting-for-peer",
          iceRoute: "unknown",
          iceCandidatePairSummary: "Connecting to sender…",
          currentFileIndex: 0,
          currentFileName: transfer.files[0]?.relativePath ?? "",
          bytesTransferred: 0,
          totalBytes: transfer.totalBytes,
          speedBytesPerSec: 0,
          etaSeconds: null,
          activeFilesCompleted: 0,
          totalFiles: transfer.fileCount,
          statusMessage: `Accepted request from ${transfer.sender.email}. Connecting P2P…`,
          errorMessage: null,
        },
        receivedFiles: [],
      });

      await fetch(`/api/transfers/${encodeURIComponent(transfer.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "accepted" }),
      });

      let acceptedManifest = false;
      const session = new ReceiverSession({
        room: transfer.roomCode,
        onManifest: () => {
          if (!acceptedManifest) {
            acceptedManifest = true;
            session.accept(directWritable ?? null);
          }
        },
        onProgress: (snapshot) => {
          setActiveReceive((prev) =>
            prev ? { ...prev, progress: snapshot } : prev,
          );
        },
        onFileReceived: (item) => {
          setActiveReceive((prev) =>
            prev
              ? { ...prev, receivedFiles: [...prev.receivedFiles, item] }
              : prev,
          );
          if (!item.savedDirectly && item.blobUrl) {
            const anchor = document.createElement("a");
            anchor.href = item.blobUrl;
            anchor.download = item.name;
            anchor.click();
          }
        },
        onCompleted: (record) => {
          appendTransferHistory(record);
          void fetch(`/api/transfers/${encodeURIComponent(transfer.id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "completed" }),
          });
        },
      });

      receiverRef.current = session;
      session.start();
    },
    [],
  );

  const declineTransfer = useCallback(async (transferId: string) => {
    setPendingTransfers((prev) => prev.filter((t) => t.id !== transferId));
    await fetch(`/api/transfers/${encodeURIComponent(transferId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "declined" }),
    });
  }, []);

  const pauseActiveReceive = useCallback(() => {
    receiverRef.current?.pause();
  }, []);

  const resumeActiveReceive = useCallback(() => {
    receiverRef.current?.resume();
  }, []);

  const cancelActiveReceive = useCallback(() => {
    const currentId = activeReceive?.transfer.id;
    receiverRef.current?.cancel();
    if (currentId) {
      void fetch(`/api/transfers/${encodeURIComponent(currentId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "cancelled" }),
      });
    }
  }, [activeReceive]);

  const revokeReceivedBlobs = useCallback((receiveState: ActiveIncomingReceive | null) => {
    if (!receiveState) return;
    for (const item of receiveState.receivedFiles) {
      if (item.blobUrl) {
        URL.revokeObjectURL(item.blobUrl);
      }
    }
  }, []);

  const dismissActiveReceive = useCallback(() => {
    receiverRef.current?.destroy();
    receiverRef.current = null;
    setActiveReceive((prev) => {
      revokeReceivedBlobs(prev);
      return null;
    });
  }, [revokeReceivedBlobs]);

  const logout = useCallback(async () => {
    receiverRef.current?.destroy();
    receiverRef.current = null;
    setActiveReceive((prev) => {
      revokeReceivedBlobs(prev);
      return null;
    });
    setPendingTransfers([]);
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.refresh();
  }, [router, revokeReceivedBlobs]);

  const visiblePendingTransfers = user ? pendingTransfers : [];

  return (
    <PresenceContext.Provider
      value={{
        user,
        googleOAuthEnabled,
        storageMode,
        pendingTransfers: visiblePendingTransfers,
        activeReceive,
        lastStatusUpdate,
        acceptTransfer,
        declineTransfer,
        pauseActiveReceive,
        resumeActiveReceive,
        cancelActiveReceive,
        dismissActiveReceive,
        setSessionUser: setUser,
        logout,
      }}
    >
      {children}
    </PresenceContext.Provider>
  );
}
