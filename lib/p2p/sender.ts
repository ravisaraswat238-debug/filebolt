import { generateId, type SelectedFileItem } from "@/lib/p2p/format";
import {
  buildRtcConfiguration,
  inspectActiveIceRoute,
  type CustomTurnConfig,
} from "@/lib/p2p/ice";
import {
  BoundedSha256,
  CHUNK_SIZE,
  HIGH_WATER_MARK,
  LOW_WATER_MARK,
  decodeControlMessage,
  encodeChunkFrame,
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

export interface SenderSessionOptions {
  room: string;
  files: SelectedFileItem[];
  customTurn?: CustomTurnConfig | null;
  onProgress: (snapshot: TransferProgressSnapshot) => void;
  onVerifiedFile?: (fileIndex: number, verified: boolean, sha256: string) => void;
  onCompleted?: (record: CompletedTransferRecord) => void;
}

export class SenderSession {
  private readonly peerId = generateId("snd");
  private readonly transferId = generateId("tx");
  private readonly signal: SignalClient;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private targetPeerId: string | null = null;
  private pendingIceCandidates: RTCIceCandidateInit[] = [];
  private manifest: TransferManifest;

  private isPaused = false;
  private isCancelled = false;
  private isStarted = false;
  private isNegotiating = false;
  private resumeResolver: (() => void) | null = null;

  private startedAt = 0;
  private bytesSent = 0;
  private smoothedSpeed = 0;
  private lastSampleTime = 0;
  private lastSampleBytes = 0;
  private lastEmitTime = 0;
  private verifiedCount = 0;

  private currentFileIndex = 0;
  private currentFileName = "";
  private activeFilesCompleted = 0;
  private iceRoute: IceRouteType = "unknown";
  private iceSummary = "Waiting for peer…";
  private phase: TransferProgressSnapshot["phase"] = "waiting-for-peer";
  private statusMessage = "Waiting for receiver to join with room code…";
  private errorMessage: string | null = null;

  constructor(private readonly options: SenderSessionOptions) {
    const totalBytes = options.files.reduce((sum, item) => sum + item.file.size, 0);
    this.manifest = {
      transferId: this.transferId,
      createdAt: Date.now(),
      totalBytes,
      chunkSize: CHUNK_SIZE,
      files: options.files.map((item, index) => ({
        index,
        name: item.file.name,
        relativePath: item.relativePath,
        size: item.file.size,
        mimeType: item.file.type || "application/octet-stream",
        lastModified: item.file.lastModified,
      })),
    };

    this.signal = new SignalClient(options.room, this.peerId, "sender", {
      onJoined: (peers) => {
        const receiver = peers.find((p) => p.role === "receiver");
        if (receiver) {
          void this.initiateConnection(receiver.peerId);
        } else {
          this.emitProgress(true);
        }
      },
      onPeerJoined: (peer) => {
        if (peer.role === "receiver") {
          void this.initiateConnection(peer.peerId);
        }
      },
      onPeerLeft: (peer) => {
        if (peer.peerId === this.targetPeerId && this.phase !== "completed") {
          this.phase = "waiting-for-peer";
          this.statusMessage = "Receiver disconnected. Waiting for reconnect…";
          this.resetPeerConnection();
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

  pause(): void {
    if (this.phase !== "transferring" || this.isPaused) return;
    this.isPaused = true;
    this.phase = "paused";
    this.statusMessage = "Transfer paused by sender.";
    this.sendControl({ kind: "pause", transferId: this.transferId });
    this.emitProgress(true);
  }

  resume(): void {
    if (!this.isPaused) return;
    this.isPaused = false;
    this.phase = "transferring";
    this.statusMessage = `Resuming ${this.currentFileName}…`;
    this.lastSampleTime = performance.now();
    this.lastSampleBytes = this.bytesSent;
    this.sendControl({
      kind: "resume",
      transferId: this.transferId,
      fileIndex: this.currentFileIndex,
      byteOffset: 0,
    });
    this.resumeResolver?.();
    this.resumeResolver = null;
    this.emitProgress(true);
  }

  cancel(reason = "Transfer cancelled by sender."): void {
    if (this.isCancelled) return;
    this.isCancelled = true;
    this.isPaused = false;
    this.resumeResolver?.();
    this.resumeResolver = null;
    this.sendControl({ kind: "cancel", transferId: this.transferId, reason });
    this.phase = "error";
    this.errorMessage = reason;
    this.statusMessage = reason;
    this.emitProgress(true);
    this.destroy();
  }

  destroy(): void {
    this.resumeResolver?.();
    this.resumeResolver = null;
    this.resetPeerConnection();
    this.signal.disconnect();
  }

  private resetPeerConnection(): void {
    this.isNegotiating = false;
    this.pendingIceCandidates = [];
    if (this.dc) {
      this.dc.onmessage = null;
      this.dc.onopen = null;
      this.dc.onclose = null;
      this.dc.close();
      this.dc = null;
    }
    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.onconnectionstatechange = null;
      this.pc.close();
      this.pc = null;
    }
  }

  private async initiateConnection(receiverPeerId: string): Promise<void> {
    if (this.isCancelled || this.isNegotiating) return;
    if (this.targetPeerId === receiverPeerId && this.pc) return;

    this.resetPeerConnection();
    this.targetPeerId = receiverPeerId;
    this.isNegotiating = true;
    this.phase = "negotiating";
    this.statusMessage = "Receiver found. Negotiating P2P WebRTC link…";
    this.emitProgress(true);

    const pc = new RTCPeerConnection(buildRtcConfiguration(this.options.customTurn));
    this.pc = pc;

    const dc = pc.createDataChannel("filebolt", { ordered: true });
    dc.binaryType = "arraybuffer";
    dc.bufferedAmountLowThreshold = LOW_WATER_MARK;
    this.dc = dc;

    dc.onopen = () => {
      this.phase = "connected";
      this.statusMessage = "P2P channel open. Waiting for receiver to accept…";
      void this.refreshIceRoute();
      this.sendControl({ kind: "manifest", manifest: this.manifest });
      this.emitProgress(true);
    };

    dc.onmessage = (event) => {
      if (typeof event.data === "string") {
        this.handleControlMessage(decodeControlMessage(event.data));
      }
    };

    dc.onclose = () => {
      if (!this.isCancelled && this.phase !== "completed") {
        this.phase = "error";
        this.errorMessage = "DataChannel closed unexpectedly.";
        this.statusMessage = "DataChannel closed.";
        this.emitProgress(true);
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && this.targetPeerId) {
        void this.signal.send(
          "ice-candidate",
          event.candidate.toJSON(),
          this.targetPeerId,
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
          "Direct P2P connection failed (NAT/firewall). Try configuring a TURN server.";
        this.statusMessage = this.errorMessage;
        this.emitProgress(true);
      }
    };

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await this.signal.send("offer", offer, receiverPeerId);
    } catch (err) {
      this.isNegotiating = false;
      this.phase = "error";
      this.errorMessage =
        err instanceof Error ? err.message : "Failed to create WebRTC offer.";
      this.statusMessage = this.errorMessage;
      this.emitProgress(true);
    }
  }

  private async handleSignal(envelope: SignalEnvelope): Promise<void> {
    if (this.isCancelled) return;

    if (envelope.type === "ready" && envelope.from) {
      if (!this.pc || this.targetPeerId !== envelope.from) {
        await this.initiateConnection(envelope.from);
      }
      return;
    }

    if (!this.pc || envelope.from !== this.targetPeerId) return;

    if (envelope.type === "answer" && envelope.payload) {
      const answer = envelope.payload as RTCSessionDescriptionInit;
      if (this.pc.signalingState === "have-local-offer") {
        try {
          await this.pc.setRemoteDescription(new RTCSessionDescription(answer));
          for (const candidate of this.pendingIceCandidates) {
            try {
              await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch {
              // Ignore stale or invalid ICE candidates.
            }
          }
          this.pendingIceCandidates = [];
        } catch (err) {
          this.phase = "error";
          this.errorMessage =
            err instanceof Error
              ? err.message
              : "Failed to apply WebRTC answer.";
          this.statusMessage = this.errorMessage;
          this.emitProgress(true);
        }
      }
      return;
    }

    if (envelope.type === "ice-candidate" && envelope.payload) {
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

  private handleControlMessage(msg: ControlMessage): void {
    switch (msg.kind) {
      case "accept":
        if (!this.isStarted) {
          this.isStarted = true;
          void this.streamAllFiles(msg.resumeFrom);
        }
        break;
      case "reject":
        this.isCancelled = true;
        this.phase = "error";
        this.errorMessage = msg.reason || "Receiver declined the transfer.";
        this.statusMessage = this.errorMessage;
        this.emitProgress(true);
        this.destroy();
        break;
      case "pause":
        if (!this.isPaused && this.phase === "transferring") {
          this.isPaused = true;
          this.phase = "paused";
          this.statusMessage = "Paused by receiver.";
          this.emitProgress(true);
        }
        break;
      case "resume":
        if (this.isPaused) {
          this.isPaused = false;
          this.phase = "transferring";
          this.statusMessage = `Resuming ${this.currentFileName}…`;
          this.resumeResolver?.();
          this.resumeResolver = null;
          this.emitProgress(true);
        }
        break;
      case "verify-result":
        if (msg.verified) {
          this.verifiedCount += 1;
        }
        this.options.onVerifiedFile?.(msg.fileIndex, msg.verified, msg.sha256);
        break;
      case "cancel":
        this.isCancelled = true;
        this.resumeResolver?.();
        this.phase = "error";
        this.errorMessage = msg.reason || "Transfer cancelled by receiver.";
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

  private async waitForBufferDrain(): Promise<void> {
    const dc = this.dc;
    if (!dc || dc.bufferedAmount <= HIGH_WATER_MARK) return;

    await new Promise<void>((resolve) => {
      let pollId: ReturnType<typeof setInterval> | null = null;
      const onLow = () => {
        cleanup();
        resolve();
      };
      const onClose = () => {
        cleanup();
        resolve();
      };
      const cleanup = () => {
        if (pollId) {
          clearInterval(pollId);
          pollId = null;
        }
        dc.removeEventListener("bufferedamountlow", onLow);
        dc.removeEventListener("close", onClose);
      };
      dc.addEventListener("bufferedamountlow", onLow, { once: true });
      dc.addEventListener("close", onClose, { once: true });
      pollId = setInterval(() => {
        if (this.isCancelled || dc.readyState !== "open" || dc.bufferedAmount <= LOW_WATER_MARK) {
          cleanup();
          resolve();
        }
      }, 150);
    });
  }

  private async waitWhilePaused(): Promise<void> {
    while (this.isPaused && !this.isCancelled) {
      await new Promise<void>((resolve) => {
        this.resumeResolver = resolve;
      });
    }
  }

  private async streamAllFiles(
    resumeFrom?: { fileIndex: number; byteOffset: number },
  ): Promise<void> {
    this.startedAt = performance.now();
    this.lastSampleTime = this.startedAt;
    this.lastSampleBytes = 0;
    this.phase = "transferring";
    await this.refreshIceRoute();

    const startFileIdx = resumeFrom?.fileIndex ?? 0;

    try {
      for (let i = 0; i < this.options.files.length; i += 1) {
        if (this.isCancelled) return;
        const item = this.options.files[i];

        if (i < startFileIdx) {
          this.bytesSent += item.file.size;
          this.activeFilesCompleted += 1;
          continue;
        }

        this.currentFileIndex = i;
        this.currentFileName = item.relativePath;
        this.statusMessage = `Sending ${item.relativePath}…`;
        this.emitProgress(true);

        this.sendControl({
          kind: "file-start",
          transferId: this.transferId,
          fileIndex: i,
        });

        const hasher = new BoundedSha256();
        let offset = 0;
        const resumeByteOffset = i === startFileIdx ? (resumeFrom?.byteOffset ?? 0) : 0;

        while (offset < item.file.size) {
          if (this.isCancelled) return;
          await this.waitWhilePaused();
          if (this.isCancelled) return;

          const end = Math.min(offset + CHUNK_SIZE, item.file.size);
          const sliceBuffer = await item.file.slice(offset, end).arrayBuffer();
          const bytes = new Uint8Array(sliceBuffer);
          await hasher.update(bytes);

          if (offset >= resumeByteOffset) {
            await this.waitForBufferDrain();
            if (this.isCancelled || !this.dc || this.dc.readyState !== "open") {
              return;
            }
            const frame = encodeChunkFrame(i, offset, bytes);
            this.dc.send(frame);
            this.bytesSent += bytes.byteLength;
            this.updateSpeed();
            this.emitProgress(false);
          } else {
            this.bytesSent += bytes.byteLength;
          }

          offset = end;
        }

        const sha256 = await hasher.finalize();
        this.sendControl({
          kind: "file-complete",
          transferId: this.transferId,
          fileIndex: i,
          sha256,
        });

        this.activeFilesCompleted += 1;
        this.emitProgress(true);
      }

      if (this.isCancelled) return;

      const durationMs = Math.max(1, performance.now() - this.startedAt);
      const averageSpeed = (this.manifest.totalBytes / durationMs) * 1000;
      this.phase = "completed";
      this.statusMessage = `All ${this.options.files.length} file(s) sent directly over P2P.`;
      this.emitProgress(true);

      this.options.onCompleted?.({
        id: this.transferId,
        direction: "sent",
        fileNames: this.options.files.map((f) => f.relativePath),
        totalBytes: this.manifest.totalBytes,
        durationMs,
        averageSpeedBytesPerSec: averageSpeed,
        verifiedCount: this.verifiedCount,
        totalFiles: this.options.files.length,
        iceRoute: this.iceRoute,
        completedAt: Date.now(),
      });
    } catch (err) {
      if (!this.isCancelled) {
        this.phase = "error";
        this.errorMessage =
          err instanceof Error ? err.message : "Unexpected transfer error.";
        this.statusMessage = this.errorMessage;
        this.emitProgress(true);
      }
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
      const instantSpeed = (this.bytesSent - this.lastSampleBytes) / dt;
      this.smoothedSpeed =
        this.smoothedSpeed === 0
          ? instantSpeed
          : this.smoothedSpeed * 0.65 + instantSpeed * 0.35;
      this.lastSampleTime = now;
      this.lastSampleBytes = this.bytesSent;
    }
  }

  private emitProgress(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastEmitTime < 80) return;
    this.lastEmitTime = now;

    const remaining = Math.max(0, this.manifest.totalBytes - this.bytesSent);
    const etaSeconds =
      this.smoothedSpeed > 100 ? remaining / this.smoothedSpeed : null;

    this.options.onProgress({
      phase: this.phase,
      iceRoute: this.iceRoute,
      iceCandidatePairSummary: this.iceSummary,
      currentFileIndex: this.currentFileIndex,
      currentFileName: this.currentFileName,
      bytesTransferred: this.bytesSent,
      totalBytes: this.manifest.totalBytes,
      speedBytesPerSec: this.phase === "transferring" ? this.smoothedSpeed : 0,
      etaSeconds: this.phase === "transferring" ? etaSeconds : null,
      activeFilesCompleted: this.activeFilesCompleted,
      totalFiles: this.manifest.files.length,
      statusMessage: this.statusMessage,
      errorMessage: this.errorMessage,
    });
  }
}
