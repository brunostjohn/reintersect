import type { ReintersectRosterOptions } from "./reintersectRosterTypes.ts";
import { CONNECT_ROSTER_LIMIT_MAX, queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

export const useReintersectRosterCount = (options: () => ReintersectRosterOptions) => {
  const people = useZeroQuery(() =>
    queries.connect.reintersectRoster({
      teamId: options().teamId,
      peerId: options().peer.id,
      limit: CONNECT_ROSTER_LIMIT_MAX,
    }),
  );

  return {
    get current() {
      if (people.stale || !people.complete || people.error !== undefined) return undefined;

      const loaded = people.current?.length ?? 0;

      return {
        value: Math.min(loaded, CONNECT_ROSTER_LIMIT_MAX - 1),
        capped: loaded >= CONNECT_ROSTER_LIMIT_MAX,
      };
    },
  };
};
