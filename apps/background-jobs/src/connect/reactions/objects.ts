import type { RegisteredReactionOptions, RegisterReactionOptions } from "#connect/reactions/types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { ensureObject } from "#connect/replicas";

export const registerReaction = Effect.fn("connect.reactions.register")(function* ({
  connectionId,
  originPeerId,
  reactionId,
  itemObjectId,
}: RegisterReactionOptions) {
  const db = yield* PrismaService;

  const item = yield* db.connectObject.findUniqueOrThrow({
    where: { id: itemObjectId },
    select: { rootObjectId: true },
  });

  yield* ensureObject({
    connectionId,
    originPeerId,
    originRowId: reactionId,
    kind: "reaction",
    rootObjectId: item.rootObjectId ?? itemObjectId,
    parentObjectId: itemObjectId,
  });
});

export const registeredReactionItem = Effect.fn("connect.reactions.registeredItem")(function* ({
  originPeerId,
  reactionId,
}: RegisteredReactionOptions) {
  const db = yield* PrismaService;

  const registered = yield* db.connectObject.findUnique({
    where: { originPeerId_originRowId: { originPeerId, originRowId: reactionId } },
    select: { parentObjectId: true },
  });

  return Option.flatMap(Option.fromNullable(registered), ({ parentObjectId }) =>
    Option.fromNullable(parentObjectId),
  );
});
