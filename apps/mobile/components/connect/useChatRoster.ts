import type { CircleConnection } from "./useCircleConnection";
import { chatRosterPeers, liveChatRosterPeer } from "./chatRoster";
import { useCircleConnectionState } from "./circleConnectionContext";

export const chatRosterOf = ({ peer }: Pick<CircleConnection, "peer">) => {
  const peers = chatRosterPeers({
    ownStatus: peer?.status,
    peers: peer?.connection?.peers ?? [],
  });

  return { live: liveChatRosterPeer(peers), peers };
};

export const useChatRoster = () => chatRosterOf(useCircleConnectionState());
