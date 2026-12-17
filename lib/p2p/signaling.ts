import type { PeerRole, RoomPeer, SignalEnvelope, SignalMessageType } from "@/lib/p2p/types";

export interface SignalClientCallbacks {
  onJoined?: (peers: RoomPeer[]) => void;
  onPeerJoined?: (peer: RoomPeer) => void;
  onPeerLeft?: (peer: { peerId: string; role: PeerRole }) => void;
  onSignal?: (envelope: SignalEnvelope) => void;
  onError?: (error: string) => void;
}

export class SignalClient {
  private eventSource: EventSource | null = null;
  private closed = false;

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
      const data = JSON.parse((event as MessageEvent<string>).data) as {
        peers: RoomPeer[];
      };
      this.callbacks.onJoined?.(data.peers);
    });

    source.addEventListener("peer-joined", (event) => {
      const peer = JSON.parse((event as MessageEvent<string>).data) as RoomPeer;
      this.callbacks.onPeerJoined?.(peer);
    });

    source.addEventListener("peer-left", (event) => {
      const peer = JSON.parse((event as MessageEvent<string>).data) as {
        peerId: string;
        role: PeerRole;
      };
      this.callbacks.onPeerLeft?.(peer);
    });

    source.addEventListener("signal", (event) => {
      const envelope = JSON.parse(
        (event as MessageEvent<string>).data,
      ) as SignalEnvelope;
      this.callbacks.onSignal?.(envelope);
    });

    source.onerror = () => {
      if (!this.closed && source.readyState === EventSource.CLOSED) {
        this.callbacks.onError?.("Signaling stream disconnected.");
      }
    };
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
    this.eventSource?.close();
    this.eventSource = null;
  }
}
