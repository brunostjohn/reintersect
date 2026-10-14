import type { CircleChatPaneEventRow } from "@reintersect/zero";
import type { ZeroVirtualListController } from "$lib/components/zero";
import type { PaneDecisionBody } from "./paneRows";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useZeroQuery } from "$lib/components/zero";
import { paneRowKey } from "./paneTimeline";

interface PaneDecisionJumpOptions {
  readonly teamId: () => string;
  readonly postId: () => string;
  readonly decision: () => PaneDecisionBody | null;
  readonly ready: () => boolean;
  readonly controller: () => ZeroVirtualListController<CircleChatPaneEventRow> | undefined;
}

export const usePaneDecisionJump = ({
  teamId,
  postId,
  decision,
  ready,
  controller,
}: PaneDecisionJumpOptions) => {
  const lookup = useZeroQuery(
    () => {
      const current = decision();

      return current === null || !ready()
        ? undefined
        : queries.circleChat.paneDecisionEvent({
            teamId: teamId(),
            postId: postId(),
            decisionId: current.id,
          });
    },
    { ttl: "1m" },
  );
  const row = $derived(
    Option.flatMap(Option.fromNullable(decision()), ({ id }) =>
      Option.orElse(
        Array.findFirst(controller()?.loadedRows ?? [], (loaded) => loaded.decisionId === id),
        () =>
          Option.filter(
            Option.fromNullable(lookup.stale ? undefined : lookup.current),
            (found) => found.decisionId === id,
          ),
      ),
    ),
  );
  const jump = $derived(
    Option.match(row, {
      onNone: () => null,
      onSome: (target) => () =>
        controller()?.navigateToKey(paneRowKey(target), {
          id: target.id,
          sortPath: target.sortPath,
        }),
    }),
  );

  return {
    get current() {
      return jump;
    },
  };
};
