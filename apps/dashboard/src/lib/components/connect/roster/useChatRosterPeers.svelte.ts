import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";
import { chatRosterPeers, liveChatRosterPeer } from "./rosterPeers.ts";

export const useChatRosterPeers = (teamId: () => string | null | undefined) => {
  const query = useZeroQuery(() => {
    const id = teamId();

    return id ? queries.connect.forCircle({ teamId: id }) : undefined;
  });

  const peers = $derived(
    chatRosterPeers({
      ownStatus: query.current?.status,
      peers: query.current?.connection?.peers ?? [],
    }),
  );
  const live = $derived(liveChatRosterPeer(peers));

  return {
    get peers() {
      return peers;
    },
    get live() {
      return live;
    },
  };
};
