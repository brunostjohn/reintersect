import type { Outgoing } from "#connect/slack/render";
import type { SlackPlacement, SlackThread } from "#connect/slack/types";
import { Effect, Either, Option } from "effect";
import { mapToTarget } from "#connect/replicas";
import { CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

export const SLACK_TOP_LEVEL: SlackPlacement = {
  threadTs: Option.none(),
  rootObjectId: null,
  parentObjectId: null,
};

export interface SlackThreadOptions {
  readonly targetPeerId: string;
  readonly rootPostId: string;
  readonly repliesToId: string | null;
}

export const slackThread = Effect.fn("connect.slack.thread")(function* ({
  targetPeerId,
  rootPostId,
  repliesToId,
}: SlackThreadOptions) {
  const root = yield* mapToTarget({
    sourceRow: { postId: rootPostId },
    targetPeerId,
    column: "chatAnchor",
  });

  if (Option.isNone(root)) return Option.none<SlackThread>();

  const parent = yield* Effect.transposeMapOption(Option.fromNullable(repliesToId), (commentId) =>
    mapToTarget({ sourceRow: { commentId }, targetPeerId, column: "chatAnchor" }),
  );

  if (Option.exists(parent, Option.isNone)) return Option.none<SlackThread>();

  const { objectId: rootObjectId, rowId: anchorTs } = root.value;

  return Option.some<SlackThread>({
    rootObjectId,
    parentObjectId: Option.match(Option.flatten(parent), {
      onNone: () => rootObjectId,
      onSome: ({ objectId }) => objectId,
    }),
    anchorTs,
  });
});

export interface SlackPlacementOptions {
  readonly targetPeerId: string;
  readonly outgoing: Outgoing;
}

export const slackPlacement = Effect.fn("connect.slack.placement")(function* ({
  targetPeerId,
  outgoing,
}: SlackPlacementOptions) {
  const rootPostId = Option.filter(
    Option.fromNullable(outgoing.rootPostId),
    () => outgoing.kind === "reply",
  );

  if (Option.isNone(rootPostId)) return Either.right<SlackPlacement>(SLACK_TOP_LEVEL);

  const thread = yield* slackThread({
    targetPeerId,
    rootPostId: rootPostId.value,
    repliesToId: outgoing.repliesToId,
  });

  return Either.fromOption(
    Option.map(
      thread,
      ({ anchorTs, ...objects }): SlackPlacement => ({
        threadTs: Option.some(anchorTs),
        ...objects,
      }),
    ),
    () => CONNECT_PARENT_NOT_SHARED_CODE,
  );
});
