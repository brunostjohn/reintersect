import { CONNECT_ROSTER_LIMIT_MAX, queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";
import { useChatRosterPeers } from "./useChatRosterPeers.svelte";
import { useReintersectRosterPeers } from "./useReintersectRosterPeers.svelte";

export const useConnectedCircleParticipants = (teamId: () => string | undefined) => {
  const reintersect = useReintersectRosterPeers(teamId);
  const chat = useChatRosterPeers(teamId);
  const people = useZeroQuery(() => {
    const id = teamId();

    return id && reintersect.peers.length > 0
      ? queries.connect.reintersectParticipants({ teamId: id, limit: CONNECT_ROSTER_LIMIT_MAX })
      : undefined;
  });

  const rows = $derived(
    people.stale || reintersect.peers.length === 0 ? [] : (people.current ?? []),
  );
  const count = $derived.by(() => {
    if (!reintersect.complete || reintersect.error) return;
    if (reintersect.peers.length > 0 && (!people.complete || people.stale || people.error)) return;

    return {
      count:
        Math.min(rows.length, CONNECT_ROSTER_LIMIT_MAX - 1) +
        (reintersect.live
          ? chat.peers
              .filter(({ live }) => live)
              .reduce((total, peer) => total + peer.rosterCount, 0)
          : 0),
      capped: rows.length >= CONNECT_ROSTER_LIMIT_MAX,
    };
  });

  return {
    get rows() {
      return rows;
    },
    get count() {
      return count;
    },
  };
};
