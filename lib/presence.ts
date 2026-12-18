export interface UserStreamHandle {
  connectionId: string;
  userId: string;
  send: (event: string, data: unknown) => void;
  close: () => void;
}

type UserStreamMap = Map<string, Map<string, UserStreamHandle>>;

const globalForPresence = globalThis as typeof globalThis & {
  __fileboltUserStreams?: UserStreamMap;
};

function getStreamMap(): UserStreamMap {
  if (!globalForPresence.__fileboltUserStreams) {
    globalForPresence.__fileboltUserStreams = new Map();
  }
  return globalForPresence.__fileboltUserStreams;
}

export function registerUserStream(handle: UserStreamHandle): () => void {
  const map = getStreamMap();
  let userConns = map.get(handle.userId);
  if (!userConns) {
    userConns = new Map();
    map.set(handle.userId, userConns);
  }
  userConns.set(handle.connectionId, handle);

  return () => {
    const current = map.get(handle.userId);
    if (!current) return;
    if (current.get(handle.connectionId) === handle) {
      current.delete(handle.connectionId);
    }
    if (current.size === 0) {
      map.delete(handle.userId);
    }
  };
}

export function isUserOnline(userId: string): boolean {
  const conns = getStreamMap().get(userId);
  return Boolean(conns && conns.size > 0);
}

export function pushUserEvent(
  userId: string,
  event: string,
  data: unknown,
): number {
  const conns = getStreamMap().get(userId);
  if (!conns || conns.size === 0) return 0;

  let sent = 0;
  for (const handle of conns.values()) {
    handle.send(event, data);
    sent += 1;
  }
  return sent;
}
