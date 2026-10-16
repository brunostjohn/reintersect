import type { AppliedMessage } from "#circleChat/place/apply";
import type { PlacementFollowUps, PlacementPass } from "#circleChat/types";
import { Array, Option, pipe, Record } from "effect";
import { RECHECK_DELAY } from "#circleChat/constants";

export const NO_FOLLOW_UPS: PlacementFollowUps = {
  recheck: Option.none(),
  cardRefresh: [],
  memoryExtraction: [],
  searchSync: [],
  burstNotifications: [],
  filed: [],
  continuePlacement: false,
  promises: false,
};

export interface FollowUpsOptions {
  readonly pass: PlacementPass;
  readonly applied: ReadonlyArray<AppliedMessage>;
  readonly unsettledIds: ReadonlyArray<string>;
  readonly remaining: boolean;
}

export const placementFollowUps = ({
  pass,
  applied,
  unsettledIds,
  remaining,
}: FollowUpsOptions): PlacementFollowUps => {
  const moved = Array.filter(applied, ({ outcome }) => outcome === "applied");
  const firstFiled = Array.filter(
    moved,
    ({ fromPostId, toPostId }) => fromPostId === null && toPostId !== null,
  );

  return {
    recheck: pipe(
      Option.liftPredicate(Array.dedupe(unsettledIds), Array.isNonEmptyReadonlyArray),
      Option.filter(() => pass === "place"),
      Option.map((messageIds) => ({ messageIds, delay: RECHECK_DELAY })),
    ),
    cardRefresh: Array.dedupe(
      Array.flatMap(moved, ({ fromPostId, toPostId }) =>
        Array.filterMap([fromPostId, toPostId], Option.fromNullable),
      ),
    ),
    memoryExtraction: Array.dedupe(
      Array.filterMap(moved, ({ fromPostId, toPostId }) =>
        Option.filter(Option.fromNullable(toPostId), (postId) => postId !== fromPostId),
      ),
    ),
    searchSync: Array.map(moved, ({ messageId }) => messageId),
    burstNotifications:
      pass === "place"
        ? pipe(
            Array.groupBy(firstFiled, ({ toPostId }) => toPostId ?? ""),
            Record.toEntries,
            Array.map(([postId, messages]) => ({
              postId,
              messageIds: Array.map(messages, ({ messageId }) => messageId),
            })),
          )
        : [],
    filed: Array.filterMap(moved, ({ messageId, fromPostId, toPostId }) =>
      Option.liftPredicate({ messageId, fromPostId, toPostId }, () => fromPostId !== toPostId),
    ),
    continuePlacement: remaining,
    promises: false,
  };
};
