import type { IceRouteType } from "@/lib/p2p/types";

export interface CustomTurnConfig {
  urls: string;
  username?: string;
  credential?: string;
}

export function buildRtcConfiguration(
  customTurn?: CustomTurnConfig | null,
): RTCConfiguration {
  const iceServers: RTCIceServer[] = [
    {
      urls: [
        "stun:stun.l.google.com:19302",
        "stun:stun1.l.google.com:19302",
      ],
    },
  ];

  if (customTurn?.urls.trim()) {
    const server: RTCIceServer = { urls: customTurn.urls.trim() };
    if (customTurn.username?.trim()) {
      server.username = customTurn.username.trim();
    }
    if (customTurn.credential?.trim()) {
      server.credential = customTurn.credential.trim();
    }
    iceServers.push(server);
  }

  return {
    iceServers,
    iceCandidatePoolSize: 4,
  };
}

export interface IceRouteInspection {
  routeType: IceRouteType;
  summary: string;
}

export async function inspectActiveIceRoute(
  pc: RTCPeerConnection,
): Promise<IceRouteInspection> {
  try {
    const stats = await pc.getStats();
    let selectedPair: Record<string, unknown> | null = null;
    const candidates = new Map<string, Record<string, unknown>>();

    stats.forEach((report) => {
      if (report.type === "local-candidate" || report.type === "remote-candidate") {
        candidates.set(report.id, report as unknown as Record<string, unknown>);
      }
      if (
        report.type === "candidate-pair" &&
        (report.nominated === true || report.state === "succeeded")
      ) {
        if (!selectedPair || report.nominated === true) {
          selectedPair = report as unknown as Record<string, unknown>;
        }
      }
    });

    if (!selectedPair) {
      return { routeType: "unknown", summary: "Negotiating ICE route…" };
    }

    const pair = selectedPair as Record<string, unknown>;
    const local = candidates.get(String(pair.localCandidateId ?? ""));
    const remote = candidates.get(String(pair.remoteCandidateId ?? ""));
    const localType = String(local?.candidateType ?? "unknown");
    const remoteType = String(remote?.candidateType ?? "unknown");
    const protocol = String(local?.protocol ?? "udp").toUpperCase();

    if (localType === "relay" || remoteType === "relay") {
      return {
        routeType: "turn-relay",
        summary: `TURN Relay (${protocol})`,
      };
    }

    if (localType === "host" && remoteType === "host") {
      return {
        routeType: "direct-lan",
        summary: `Direct LAN P2P (${protocol})`,
      };
    }

    if (
      localType === "srflx" ||
      localType === "prflx" ||
      remoteType === "srflx" ||
      remoteType === "prflx"
    ) {
      return {
        routeType: "p2p-stun",
        summary: `Direct Internet P2P (${protocol})`,
      };
    }

    return {
      routeType: "p2p-stun",
      summary: `P2P (${localType} ↔ ${remoteType})`,
    };
  } catch {
    return { routeType: "unknown", summary: "P2P Connected" };
  }
}
