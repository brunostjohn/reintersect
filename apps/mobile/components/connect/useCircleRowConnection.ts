import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { circleConnectionMark, circleDetachment } from "@/components/connect/circleConnectionMark";

interface CircleRowConnectionOptions {
  team: { id: string; external: boolean };
  connectPeer?: OwnConnectPeer;
}

export const useCircleRowConnection = ({ team, connectPeer }: CircleRowConnectionOptions) => {
  const lookup = team.external && connectPeer === undefined;
  const [peer, details] = useQuery(lookup && queries.connect.forCircle({ teamId: team.id }));
  const own = connectPeer ?? peer;
  const connection = own ? connectIdentity(own) : undefined;
  const counterpart = connection?.counterpart;
  const detached = circleDetachment({
    hasCounterpart: counterpart !== undefined,
    notFound: lookup && details.type === "complete" && peer === undefined,
    own: peer,
  });

  return { counterpart, mark: circleConnectionMark({ connection, detached }) };
};
