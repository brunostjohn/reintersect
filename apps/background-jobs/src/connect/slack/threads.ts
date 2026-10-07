import type { SlackThread } from "#connect/slack/types";
import { Effect, Option } from "effect";
import { mapToTarget } from "#connect/replicas";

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
