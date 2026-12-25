import { generateId } from "@/lib/p2p/format";
import {
  buildRtcConfiguration,
  inspectActiveIceRoute,
  type CustomTurnConfig,
} from "@/lib/p2p/ice";
import {
  ACK_INTERVAL_BYTES,
  BoundedSha256,
  decodeChunkFrame,
  decodeControlMessage,
  encodeControlMessage,
} from "@/lib/p2p/protocol";
import { SignalClient } from "@/lib/p2p/signaling";
import type {
  CompletedTransferRecord,
  ControlMessage,
  IceRouteType,
  SignalEnvelope,
  TransferManifest,
  TransferProgressSnapshot,
} from "@/lib/p2p/types";

export interface ReceivedFileItem {
  index: number;
  name: string;
  relativePath: string;
  size: number;
  mimeType: string;
  sha256: string;
  verified: boolean;
  savedDirectly: boolean;
  blobUrl?: string;
}

export interface ReceiverSessionOptions {
  room: string;
  customTurn?: CustomTurnConfig | null;
  onManifest: (manifest: TransferManifest) => void;
  onProgress: (snapshot: TransferProgressSnapshot) => void;
  onFileReceived: (item: ReceivedFileItem) => void;
  onCompleted?: (record: CompletedTransferRecord) => void;
}

interface ActiveFileBuffer {
  fileIndex: number;
  hasher: BoundedSha256;
  chunks: BlobPart[];
  writable: FileSystemWritableFileStream | null;
  bytesWritten: number;
  lastAckBytes: number;
}

export class ReceiverSession {
  private readonly peerId = generateId("rcv");
  private readonly signal: SignalClient;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private senderPeerId: string | null = null;
  private pendingIceCandidates: RTCIceCandidateInit[] = [];
  private manifest: TransferManifest | null = null;

  private isCancelled = false;
  private isPaused = false;
  private messageQueue: Promise<void> = Promise.resolve();

  private activeFile: ActiveFileBuffer | null = null;
  private directWritable: FileSystemWritableFileStream | null = null;
  private receivedFiles: ReceivedFileItem[] = [];

  private startedAt = 0;
  private bytesReceived = 0;
  private smoothedSpeed = 0;
  private lastSampleTime = 0;
  private lastSampleBytes = 0;
  private lastEmitTime = 0;

  private currentFileIndex = 0;
  private currentFileName = "";
  private activeFilesCompleted = 0;
  private iceRoute: IceRouteType = "unknown";
  private iceSummary = "Connecting to room…";
  private phase: TransferProgressSnapshot["phase"] = "waiting-for-peer";
  private statusMessage = "Joining room and looking for sender…";
  private errorMessage: string | null = null;

  constructor(private readonly options: ReceiverSessionOptions) {
    this.signal = new SignalClient(options.room, this.peerId, "receiver", {
      onJoined: () => {
        this.emitProgress(true);
        void this.signal.send("ready", { peerId: this.peerId });
      },
      onPeerJoined: (peer) => {
        if (peer.role === "sender") {
          this.statusMessage = "Sender online. Waiting for P2P offer…";
          this.emitProgress(true);
          void this.signal.send("ready", { peerId: this.peerId }, peer.peerId);
        }
      },
      onPeerLeft: (peer) => {
        if (peer.peerId === this.senderPeerId && this.phase !== "completed") {
          this.phase = "error";
          this.errorMessage = "Sender left the room before transfer finished.";
          this.statusMessage = this.errorMessage;
          this.emitProgress(true);
        }
      },
      onSignal: (envelope) => {
        void this.handleSignal(envelope);
      },
      onError: (err) => {
        if (!this.isCancelled && this.phase !== "completed") {
          this.phase = "error";
          this.errorMessage = err;
          this.statusMessage = err;
          this.emitProgress(true);
        }
      },
    });
  }

  start(): void {
    this.emitProgress(true);
    this.signal.connect();
  }

  accept(directWritable?: FileSystemWritableFileStream | null): void {
    if (!this.manifest) return;
    this.directWritable = directWritable ?? null;
    this.startedAt = performance.now();
    this.lastSampleTime = this.startedAt;
    this.lastSampleBytes = 0;
    this.phase = "transferring";
    this.statusMessage = "Accepted transfer. Receiving encrypted stream…";
    this.sendControl({
      kind: "accept",
      transferId: this.manifest.transferId,
    });
    this.emitProgress(true);
  }

  reject(reason = "Transfer declined by receiver."): void {
    if (!this.manifest) return;
    this.sendControl({
      kind: "reject",
      transferId: this.manifest.transferId,
      reason,
    });
    this.isCancelled = true;
    this.phase = "error";
    this.errorMessage = reason;
    this.statusMessage = reason;
    this.emitProgress(true);
    this.destroy();
  }

  pause(): void {
    if (!this.manifest || this.isPaused || this.phase !== "transferring") return;
    this.isPaused = true;
    this.phase = "paused";
    this.statusMessage = "Transfer paused by receiver.";
    this.sendControl({ kind: "pause", transferId: this.manifest.transferId });
    this.emitProgress(true);
  }

  resume(): void {
    if (!this.manifest || !this.isPaused) return;
    this.isPaused = false;
    this.phase = "transferring";
    this.statusMessage = `Receiving ${this.currentFileName}…`;
    this.sendControl({
      kind: "resume",
      transferId: this.manifest.transferId,
      fileIndex: this.currentFileIndex,
      byteOffset: this.activeFile?.bytesWritten ?? 0,
    });
    this.emitProgress(true);
  }

  cancel(reason = "Transfer cancelled by receiver."): void {
    if (this.isCancelled) return;
    this.isCancelled = true;
    if (this.manifest) {
      this.sendControl({
        kind: "cancel",
        transferId: this.manifest.transferId,
        reason,
      });
    }
    this.phase = "error";
    this.errorMessage = reason;
    this.statusMessage = reason;
    this.emitProgress(true);
    this.destroy();
  }

  destroy(): void {
    if (this.activeFile?.writable) {
      void this.activeFile.writable.abort().catch(() => {});
      this.activeFile.writable = null;
    }
    if (this.directWritable) {
      void this.directWritable.abort().catch(() => {});
      this.directWritable = null;
    }
    if (this.dc) {
      this.dc.onmessage = null;
      this.dc.onopen = null;
      this.dc.onclose = null;
      this.dc.close();
      this.dc = null;
    }
    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.ondatachannel = null;
      this.pc.onconnectionstatechange = null;
      this.pc.close();
      this.pc = null;
    }
    this.signal.disconnect();
  }

  private async handleSignal(envelope: SignalEnvelope): Promise<void> {
    if (this.isCancelled) return;

    if (envelope.type === "offer" && envelope.payload) {
      this.senderPeerId = envelope.from;
      this.phase = "negotiating";
      this.statusMessage = "Offer received. Establishing P2P WebRTC link…";
      this.emitProgress(true);

      this.pc?.close();
      const pc = new RTCPeerConnection(buildRtcConfiguration(this.options.customTurn));
      this.pc = pc;
      this.pendingIceCandidates = [];

      pc.ondatachannel = (event) => {
        const dc = event.channel;
        dc.binaryType = "arraybuffer";
        this.dc = dc;

        dc.onopen = () => {
          this.phase = "connected";
          this.statusMessage = "Connected to sender. Awaiting file manifest…";
          void this.refreshIceRoute();
          this.emitProgress(true);
        };

        dc.onmessage = (msgEvent) => {
          this.messageQueue = this.messageQueue
            .then(() => this.processIncomingMessage(msgEvent.data))
            .catch((err) => {
              this.phase = "error";
              this.errorMessage =
                err instanceof Error ? err.message : "Failed processing incoming data.";
              this.statusMessage = this.errorMessage;
              this.emitProgress(true);
            });
        };

        dc.onclose = () => {
          if (!this.isCancelled && this.phase !== "completed") {
            this.phase = "error";
            this.errorMessage = "DataChannel closed before completion.";
            this.statusMessage = this.errorMessage;
            this.emitProgress(true);
          }
        };
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && this.senderPeerId) {
          void this.signal.send(
            "ice-candidate",
            event.candidate.toJSON(),
            this.senderPeerId,
          );
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          void this.refreshIceRoute();
        } else if (
          pc.connectionState === "disconnected" &&
          !this.isCancelled &&
          this.phase !== "completed"
        ) {
          this.statusMessage = "Connection interrupted, attempting recovery…";
          this.emitProgress(true);
        } else if (
          pc.connectionState === "failed" &&
          !this.isCancelled &&
          this.phase !== "completed"
        ) {
          this.phase = "error";
          this.errorMessage =
            "P2P connection failed (NAT/firewall). Configure a TURN server if needed.";
          this.statusMessage = this.errorMessage;
          this.emitProgress(true);
        }
      };

      try {
        await pc.setRemoteDescription(
          new RTCSessionDescription(envelope.payload as RTCSessionDescriptionInit),
        );
        for (const candidate of this.pendingIceCandidates) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch {
            // Ignore stale or invalid ICE candidates.
          }
        }
        this.pendingIceCandidates = [];

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await this.signal.send("answer", answer, envelope.from);
      } catch (err) {
        this.phase = "error";
        this.errorMessage =
          err instanceof Error
            ? err.message
            : "Failed to complete WebRTC handshake.";
        this.statusMessage = this.errorMessage;
        this.emitProgress(true);
      }
      return;
    }

    if (envelope.type === "ice-candidate" && envelope.payload && this.pc) {
      const candidate = envelope.payload as RTCIceCandidateInit;
      if (this.pc.remoteDescription) {
        try {
          await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale or invalid ICE candidates.
        }
      } else {
        this.pendingIceCandidates.push(candidate);
      }
    }
  }

  private async processIncomingMessage(data: string | ArrayBuffer): Promise<void> {
    if (this.isCancelled) return;

    if (typeof data === "string") {
      const msg = decodeControlMessage(data);
      await this.handleControlMessage(msg);
      return;
    }

    if (!(data instanceof ArrayBuffer) || !this.activeFile || !this.manifest) {
      return;
    }

    const frame = decodeChunkFrame(data);
    if (frame.fileIndex !== this.activeFile.fileIndex) {
      throw new Error("Received out-of-order file index.");
    }

    const payloadCopy = new Uint8Array(frame.payload);
    await this.activeFile.hasher.update(payloadCopy);

    if (this.activeFile.writable) {
      await this.activeFile.writable.write({
        type: "write",
        position: frame.byteOffset,
        data: payloadCopy,
      });
    } else {
      this.activeFile.chunks.push(payloadCopy);
    }

    this.activeFile.bytesWritten += payloadCopy.byteLength;
    this.bytesReceived += payloadCopy.byteLength;

    if (
      this.activeFile.bytesWritten - this.activeFile.lastAckBytes >=
      ACK_INTERVAL_BYTES
    ) {
      this.activeFile.lastAckBytes = this.activeFile.bytesWritten;
      this.sendControl({
        kind: "ack",
        transferId: this.manifest.transferId,
        fileIndex: this.activeFile.fileIndex,
        bytesReceived: this.activeFile.bytesWritten,
      });
    }

    this.updateSpeed();
    this.emitProgress(false);
  }

  private async handleControlMessage(msg: ControlMessage): Promise<void> {
    switch (msg.kind) {
      case "manifest":
        this.manifest = msg.manifest;
        this.phase = "connected";
        this.statusMessage = `Incoming ${msg.manifest.files.length} file(s). Ready to accept.`;
        this.options.onManifest(msg.manifest);
        this.emitProgress(true);
        break;

      case "file-start": {
        if (!this.manifest) return;
        const entry = this.manifest.files[msg.fileIndex];
        this.currentFileIndex = msg.fileIndex;
        this.currentFileName = entry.relativePath;
        const useDirectWritable =
          msg.fileIndex === 0 &&
          this.manifest.files.length === 1 &&
          this.directWritable !== null;

        this.activeFile = {
          fileIndex: msg.fileIndex,
          hasher: new BoundedSha256(),
          chunks: [],
          writable: useDirectWritable ? this.directWritable : null,
          bytesWritten: 0,
          lastAckBytes: 0,
        };
        if (useDirectWritable) {
          this.directWritable = null;
        }
        this.statusMessage = `Receiving ${entry.relativePath}…`;
        this.emitProgress(true);
        break;
      }

      case "file-complete": {
        if (!this.manifest || !this.activeFile) return;
        const entry = this.manifest.files[msg.fileIndex];
        const computedSha256 = await this.activeFile.hasher.finalize();
        const verified = computedSha256 === msg.sha256;

        let blobUrl: string | undefined;
        const savedDirectly = this.activeFile.writable !== null;
        if (this.activeFile.writable) {
          await this.activeFile.writable.close();
          this.activeFile.writable = null;
        } else {
          const blob = new Blob(this.activeFile.chunks, {
            type: entry.mimeType || "application/octet-stream",
          });
          blobUrl = URL.createObjectURL(blob);
        }

        const receivedItem: ReceivedFileItem = {
          index: entry.index,
          name: entry.name,
          relativePath: entry.relativePath,
          size: entry.size,
          mimeType: entry.mimeType,
          sha256: computedSha256,
          verified,
          savedDirectly,
          blobUrl,
        };

        this.receivedFiles.push(receivedItem);
        this.activeFile = null;
        this.activeFilesCompleted += 1;

        this.sendControl({
          kind: "verify-result",
          transferId: this.manifest.transferId,
          fileIndex: entry.index,
          verified,
          sha256: computedSha256,
        });

        this.options.onFileReceived(receivedItem);

        if (this.activeFilesCompleted >= this.manifest.files.length) {
          const durationMs = Math.max(1, performance.now() - this.startedAt);
          const averageSpeed = (this.manifest.totalBytes / durationMs) * 1000;
          const verifiedCount = this.receivedFiles.filter((f) => f.verified).length;
          this.phase = "completed";
          this.statusMessage = `Transfer complete. ${verifiedCount}/${this.manifest.files.length} file(s) SHA-256 verified.`;
          this.emitProgress(true);

          this.options.onCompleted?.({
            id: this.manifest.transferId,
            direction: "received",
            fileNames: this.manifest.files.map((f) => f.relativePath),
            totalBytes: this.manifest.totalBytes,
            durationMs,
            averageSpeedBytesPerSec: averageSpeed,
            verifiedCount,
            totalFiles: this.manifest.files.length,
            iceRoute: this.iceRoute,
            completedAt: Date.now(),
          });
        } else {
          this.emitProgress(true);
        }
        break;
      }

      case "pause":
        this.isPaused = true;
        this.phase = "paused";
        this.statusMessage = "Transfer paused by sender.";
        this.emitProgress(true);
        break;

      case "resume":
        this.isPaused = false;
        this.phase = "transferring";
        this.statusMessage = `Receiving ${this.currentFileName}…`;
        this.emitProgress(true);
        break;

      case "cancel":
        this.isCancelled = true;
        this.phase = "error";
        this.errorMessage = msg.reason || "Transfer cancelled by sender.";
        this.statusMessage = this.errorMessage;
        this.emitProgress(true);
        this.destroy();
        break;

      default:
        break;
    }
  }

  private sendControl(msg: ControlMessage): void {
    if (this.dc && this.dc.readyState === "open") {
      this.dc.send(encodeControlMessage(msg));
    }
  }

  private async refreshIceRoute(): Promise<void> {
    if (!this.pc) return;
    const inspection = await inspectActiveIceRoute(this.pc);
    this.iceRoute = inspection.routeType;
    this.iceSummary = inspection.summary;
    this.emitProgress(true);
  }

  private updateSpeed(): void {
    const now = performance.now();
    const dt = (now - this.lastSampleTime) / 1000;
    if (dt >= 0.25) {
      const instantSpeed = (this.bytesReceived - this.lastSampleBytes) / dt;
      this.smoothedSpeed =
        this.smoothedSpeed === 0
          ? instantSpeed
          : this.smoothedSpeed * 0.65 + instantSpeed * 0.35;
      this.lastSampleTime = now;
      this.lastSampleBytes = this.bytesReceived;
    }
  }

  private emitProgress(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastEmitTime < 80) return;
    this.lastEmitTime = now;

    const totalBytes = this.manifest?.totalBytes ?? 0;
    const remaining = Math.max(0, totalBytes - this.bytesReceived);
    const etaSeconds =
      this.smoothedSpeed > 100 ? remaining / this.smoothedSpeed : null;

    this.options.onProgress({
      phase: this.phase,
      iceRoute: this.iceRoute,
      iceCandidatePairSummary: this.iceSummary,
      currentFileIndex: this.currentFileIndex,
      currentFileName: this.currentFileName,
      bytesTransferred: this.bytesReceived,
      totalBytes,
      speedBytesPerSec: this.phase === "transferring" ? this.smoothedSpeed : 0,
      etaSeconds: this.phase === "transferring" ? etaSeconds : null,
      activeFilesCompleted: this.activeFilesCompleted,
      totalFiles: this.manifest?.files.length ?? 0,
      statusMessage: this.statusMessage,
      errorMessage: this.errorMessage,
    });
  }
}
