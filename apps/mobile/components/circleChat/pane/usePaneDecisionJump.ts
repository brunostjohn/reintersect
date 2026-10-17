import type { CircleChatPaneEventRow } from "@reintersect/zero";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import { useMemo } from "react";
import { paneRowKey } from "./paneTimeline";

interface PaneDecisionJumpOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly decisionId: string | null;
  readonly rows: ReadonlyArray<CircleChatPaneEventRow>;
  readonly jumpTo: (key: string) => void;
}

export const usePaneDecisionJump = ({
  teamId,
  postId,
  decisionId,
  rows,
  jumpTo,
}: PaneDecisionJumpOptions) => {
  const [found] = useQuery(
    decisionId !== null && queries.circleChat.paneDecisionEvent({ teamId, postId, decisionId }),
    { ttl: "1m" },
  );

  const target = pipe(
    Option.fromNullable(decisionId),
    Option.flatMap((id) =>
      Option.orElse(
        Array.findFirst(rows, (row) => row.decisionId === id),
        () => Option.filter(Option.fromNullable(found), (row) => row.decisionId === id),
      ),
    ),
    Option.map(paneRowKey),
    Option.getOrNull,
  );

  return useMemo(() => (target === null ? null : () => jumpTo(target)), [target, jumpTo]);
};
