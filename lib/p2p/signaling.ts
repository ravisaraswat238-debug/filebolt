import type {
  PeerRole,
  RoomPeer,
  SignalEnvelope,
  SignalMessageType,
} from "@/lib/p2p/types";

export interface SignalClientCallbacks {
  onJoined?: (peers: RoomPeer[]) => void;
  onPeerJoined?: (peer: RoomPeer) => void;
  onPeerLeft?: (peer: { peerId: string; role: PeerRole }) => void;
  onSignal?: (envelope: SignalEnvelope) => void;
  onError?: (error: string) => void;
}

interface PolledSignalMessage {
  id: number;
  roomCode: string;
  fromPeer: string;
  toPeer: string | null;
  role: PeerRole;
  type: SignalMessageType;
  payload: unknown;
}

export class SignalClient {
  private eventSource: EventSource | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private closed = false;
  private lastSeenId = 0;
  private seenIds = new Set<number>();

  constructor(
    private readonly room: string,
    private readonly peerId: string,
    private readonly role: PeerRole,
    private readonly callbacks: SignalClientCallbacks,
  ) {}

  connect(): void {
    if (this.closed) return;
    const params = new URLSearchParams({
      room: this.room,
      peerId: this.peerId,
      role: this.role,
    });

    const source = new EventSource(`/api/signal?${params.toString()}`);
    this.eventSource = source;

    source.addEventListener("joined", (event) => {
      try {
        const data = JSON.parse((event as MessageEvent<string>).data) as {
          peers: RoomPeer[];
        };
        this.callbacks.onJoined?.(data.peers);
      } catch {
        // Ignore malformed SSE payloads.
      }
    });

    source.addEventListener("peer-joined", (event) => {
      try {
        const peer = JSON.parse((event as MessageEvent<string>).data) as RoomPeer;
        this.callbacks.onPeerJoined?.(peer);
      } catch {
        // Ignore malformed SSE payloads.
      }
    });

    source.addEventListener("peer-left", (event) => {
      try {
        const peer = JSON.parse((event as MessageEvent<string>).data) as {
          peerId: string;
          role: PeerRole;
        };
        this.callbacks.onPeerLeft?.(peer);
      } catch {
        // Ignore malformed SSE payloads.
      }
    });

    source.addEventListener("signal", (event) => {
      try {
        const envelope = JSON.parse(
          (event as MessageEvent<string>).data,
        ) as SignalEnvelope & { id?: number };
        this.deliverSignal(envelope, envelope.id);
      } catch {
        // Ignore malformed SSE payloads.
      }
    });

    // Hybrid polling ensures signaling works across serverless instances (e.g. Vercel).
    void this.pollMessages();
    this.pollTimer = setInterval(() => {
      void this.pollMessages();
    }, 900);
  }

  private deliverSignal(envelope: SignalEnvelope, messageId?: number): void {
    if (this.closed) return;
    if (typeof messageId === "number") {
      if (this.seenIds.has(messageId)) return;
      this.seenIds.add(messageId);
      if (messageId > this.lastSeenId) {
        this.lastSeenId = messageId;
      }
    }
    this.callbacks.onSignal?.(envelope);
  }

  private async pollMessages(): Promise<void> {
    if (this.closed) return;
    try {
      const params = new URLSearchParams({
        mode: "poll",
        room: this.room,
        peerId: this.peerId,
        role: this.role,
        afterId: String(this.lastSeenId),
      });
      const res = await fetch(`/api/signal?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { messages?: PolledSignalMessage[] };
      for (const msg of data.messages ?? []) {
        this.deliverSignal(
          {
            room: msg.roomCode,
            from: msg.fromPeer,
            to: msg.toPeer ?? undefined,
            role: msg.role,
            type: msg.type,
            payload: msg.payload,
          },
          msg.id,
        );
      }
    } catch {
      // Transient polling errors are ignored; next tick retries.
    }
  }

  async send(
    type: SignalMessageType,
    payload?: unknown,
    to?: string,
  ): Promise<number> {
    if (this.closed) return 0;
    const res = await fetch("/api/signal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        room: this.room,
        from: this.peerId,
        to,
        role: this.role,
        type,
        payload,
      } satisfies SignalEnvelope),
    });

    if (!res.ok) {
      throw new Error(`Signaling failed with status ${res.status}`);
    }
    const data = (await res.json()) as { delivered: number };
    return data.delivered;
  }

  disconnect(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.eventSource?.close();
    this.eventSource = null;
  }
}
