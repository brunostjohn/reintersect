import type { Prisma } from "@reintersect/database/generatedClient";
import type { ApplyBase } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { surfaceTitle } from "@reintersect/zero/mutations";
import { circleChatConnectMirrorMutators } from "@reintersect/zero/server";
import { Effect, Either, Option } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { loadSourceCard, mirroredCard } from "#connect/reintersect/card";
import {
  conversationCopyId,
  conversationReplicaId,
  mirroredRowId,
} from "#connect/reintersect/structureIds";
import {
  structureCircle,
  structureContext,
  writeStructure,
} from "#connect/reintersect/structureRun";
import { ensureObject, ensureReplica, findReplica } from "#connect/replicas";

const SOURCE_CONVERSATION_SELECT = {
  id: true,
  fromChat: true,
  appStreamId: true,
  createdAt: true,
  title: true,
  aiGeneratedTitle: true,
  connectReplica: { select: { object: { select: { id: true, retractedAt: true } } } },
} satisfies Prisma.TeamMessageBoardPostSelect;

const sourceObject = Effect.fn("connect.structure.conversationObject")(function* (
  base: ApplyBase,
  post: Prisma.TeamMessageBoardPostGetPayload<{ select: typeof SOURCE_CONVERSATION_SELECT }>,
) {
  const registered = Option.map(Option.fromNullable(post.connectReplica), ({ object }) => object);

  if (Option.exists(registered, ({ retractedAt }) => retractedAt !== null)) {
    return Option.none<string>();
  }

  return yield* Option.match(registered, {
    onSome: ({ id }) => Effect.succeed(Option.some(id)),
    onNone: () =>
      ensureObject({
        connectionId: base.delivery.connectionId,
        originPeerId: base.sourcePeer.id,
        originRowId: post.id,
        kind: "post",
        rootObjectId: null,
        parentObjectId: null,
      }).pipe(
        Effect.tap(({ id }) =>
          ensureReplica({ objectId: id, peerId: base.sourcePeer.id, postId: post.id }),
        ),
        Effect.map(({ id }) => Option.some(id)),
      ),
  });
});

const shared = (postId: string): Either.Either<string, string> => Either.right(postId);

const notShared = (reason: string): Either.Either<string, string> => Either.left(reason);

export const sharedConversation = Effect.fn("connect.structure.sharedConversation")(function* (
  base: ApplyBase,
  sourcePostId: string,
) {
  const db = yield* PrismaService;

  const mapped = yield* mirroredRowId({
    targetPeerId: base.targetPeer.id,
    sourceRow: { postId: sourcePostId },
  });

  if (Option.isSome(mapped)) return shared(mapped.value);

  const post = yield* db.teamMessageBoardPost
    .findUnique({ where: { id: sourcePostId }, select: SOURCE_CONVERSATION_SELECT })
    .pipe(Effect.map(Option.fromNullable));
  const chatConversation = Option.filter(
    post,
    ({ fromChat, appStreamId }) => fromChat && appStreamId === null,
  );

  if (Option.isNone(chatConversation)) return notShared("conversation_not_shared");

  const objectId = yield* sourceObject(base, chatConversation.value);

  if (Option.isNone(objectId)) return notShared("retracted");

  const existing = yield* findReplica({ objectId: objectId.value, peerId: base.targetPeer.id });

  if (Option.isSome(existing)) return notShared("removed_locally");

  const circle = yield* structureCircle(base);
  const run = yield* structureContext(circle);

  if (Option.isNone(run)) return notShared("structure_unavailable");

  const postId = conversationCopyId(objectId.value, base.targetPeer.id);
  const source = yield* loadSourceCard(sourcePostId);
  const card = yield* Effect.transposeMapOption(source, (found) =>
    mirroredCard({
      base,
      card: found,
      targetTeamId: circle.teamId,
      targetPostId: Option.none(),
    }),
  );
  const title = Option.match(source, {
    onNone: () => surfaceTitle(chatConversation.value),
    onSome: ({ titleText, titleSource }) => ({ titleText, titleSource }),
  });

  yield* ensureAgentActor;

  const written = yield* writeStructure(
    run.value.zero.runMutator(circleChatConnectMirrorMutators.mirrorConversation, {
      args: {
        teamId: circle.teamId,
        postId,
        objectId: objectId.value,
        peerId: base.targetPeer.id,
        replicaId: conversationReplicaId(objectId.value, base.targetPeer.id),
        ...title,
        createdAt: chatConversation.value.createdAt.getTime(),
        card: Option.getOrNull(card),
      },
      ctx: run.value.ctx,
    }),
  );

  return Either.match(written, { onLeft: notShared, onRight: () => shared(postId) });
});
