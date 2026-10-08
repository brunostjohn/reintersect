import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";

export const useCircleConnection = (teamId: string | undefined) => {
  const [peer, details] = useQuery(teamId !== undefined && queries.connect.forCircle({ teamId }));
  const identity = peer ? connectIdentity(peer) : undefined;
  const readOnly = identity?.readOnly ?? false;
  const complete = details.type === "complete";

  return {
    complete,
    identity,
    notFound: complete && peer === undefined,
    peer,
    readOnly,
    writable: !readOnly,
  };
};

export type CircleConnection = ReturnType<typeof useCircleConnection>;
