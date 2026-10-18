import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { useZeroQuery } from "$lib/components/zero";

export const useReintersectRosterPeers = (teamId: () => string | null | undefined) => {
  const connection = useZeroQuery(() => {
    const id = teamId();

    return id ? queries.connect.forCircle({ teamId: id }) : undefined;
  });

  const peers = $derived.by(() => {
    const own = connection.stale ? undefined : connection.current;

    if (!(own && Array.contains(CONNECT_RECEIVING_PEER_STATUSES, own.status))) return [];
    if (!(own.connection && ["active", "paused"].includes(own.connection.status))) return [];

    return own.connection.peers.filter(
      (candidate) =>
        candidate.id !== own.id &&
        candidate.kind === "reintersect" &&
        Array.contains(CONNECT_RECEIVING_PEER_STATUSES, candidate.status),
    );
  });
  const live = $derived.by(() => {
    const own = connection.stale ? undefined : connection.current;

    return (
      own !== undefined &&
      Array.contains(CONNECT_RECEIVING_PEER_STATUSES, own.status) &&
      own.connection !== undefined &&
      ["active", "paused"].includes(own.connection.status)
    );
  });

  return {
    get peers() {
      return peers;
    },
    get complete() {
      return connection.complete && !connection.stale;
    },
    get live() {
      return live;
    },
    get error() {
      return connection.stale ? undefined : connection.error;
    },
  };
};
