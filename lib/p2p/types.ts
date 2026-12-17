export type PeerRole = "sender" | "receiver";

export type SignalMessageType =
  | "offer"
  | "answer"
  | "ice-candidate"
  | "ready"
  | "bye";

export interface SignalEnvelope {
  room: string;
  from: string;
  to?: string;
  role?: PeerRole;
  type: SignalMessageType;
  payload?: unknown;
}

export interface RoomPeer {
  peerId: string;
  role: PeerRole;
  joinedAt: number;
}

export interface FileManifestEntry {
  index: number;
  name: string;
  relativePath: string;
  size: number;
  mimeType: string;
  lastModified: number;
  sha256?: string;
}

export interface TransferManifest {
  transferId: string;
  createdAt: number;
  totalBytes: number;
  chunkSize: number;
  files: FileManifestEntry[];
}

export type ControlMessage =
  | { kind: "manifest"; manifest: TransferManifest }
  | { kind: "accept"; transferId: string; resumeFrom?: { fileIndex: number; byteOffset: number } }
  | { kind: "reject"; transferId: string; reason?: string }
  | { kind: "file-start"; transferId: string; fileIndex: number }
  | { kind: "ack"; transferId: string; fileIndex: number; bytesReceived: number }
  | { kind: "pause"; transferId: string }
  | { kind: "resume"; transferId: string; fileIndex: number; byteOffset: number }
  | { kind: "file-complete"; transferId: string; fileIndex: number; sha256: string }
  | { kind: "verify-result"; transferId: string; fileIndex: number; verified: boolean; sha256: string }
  | { kind: "cancel"; transferId: string; reason?: string };

export type ConnectionPhase =
  | "idle"
  | "waiting-for-peer"
  | "negotiating"
  | "connected"
  | "transferring"
  | "paused"
  | "completed"
  | "error";

export type IceRouteType = "direct-lan" | "p2p-stun" | "turn-relay" | "unknown";

export interface TransferProgressSnapshot {
  phase: ConnectionPhase;
  iceRoute: IceRouteType;
  iceCandidatePairSummary: string;
  currentFileIndex: number;
  currentFileName: string;
  bytesTransferred: number;
  totalBytes: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  activeFilesCompleted: number;
  totalFiles: number;
  statusMessage: string;
  errorMessage: string | null;
}

export interface CompletedTransferRecord {
  id: string;
  direction: "sent" | "received";
  fileNames: string[];
  totalBytes: number;
  durationMs: number;
  averageSpeedBytesPerSec: number;
  verifiedCount: number;
  totalFiles: number;
  iceRoute: IceRouteType;
  completedAt: number;
}
