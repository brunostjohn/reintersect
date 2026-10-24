import { TransactionService } from "@reintersect/effect/clientServices";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Effect, Option } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { lockSystemCircle } from "#mutations/circleChat/access";
import { circleMessages } from "#mutations/circleChat/groups";
import { placeMessages } from "#mutations/circleChat/placement";
import { CircleChatServerLog } from "#mutations/circleChat/serverHooks";
import { createChatConversation } from "#mutations/circleChat/surface";
import {
  applyMirroredCard,
  enqueueStructure,
  markMirrorApply,
  SILENT_SERVER_LOG,
  writeCircleStatus,
} from "#server/circleChat/connectApply";
import {
  MirrorCardArgsSchema,
  MirrorCircleStatusArgsSchema,
  MirrorConversationArgsSchema,
  MirrorFilingArgsSchema,
} from "#server/circleChat/connectSchemas";
import { ServerDbTransaction } from "#server/circleChat/dbTransaction";

const MIRROR_LOG = {
  source: "structurer",
  requestKey: "connect-mirror",
  actorId: null,
  correctionId: null,
} as const;

const INSERT_REPLICA_SQL = `
  INSERT INTO "ConnectReplica" ("id", "objectId", "peerId", "postId", "state", "createdAt", "updatedAt")
  VALUES ($1, $2, $3, $4, 'live', (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC'))
  ON CONFLICT ("objectId", "peerId") DO NOTHING
`;

export const circleChatConnectMirrorMutators = {
  mirrorConversation: defineEffectMutator(
    MirrorConversationArgsSchema,
    Effect.fn("circleChat.connect.mirrorConversation")(function* ({ args }) {
      const tx = yield* TransactionService;
      const db = yield* ServerDbTransaction;

      yield* markMirrorApply;
      yield* lockSystemCircle(args.teamId);

      const existing = yield* tx.run(
        builder.teamMessageBoardPost.where("id", "=", args.postId).one(),
      );

      yield* createChatConversation({
        engaged: false,
        postId: args.postId,
        teamId: args.teamId,
        titleText: args.titleText,
        titleSource: args.titleSource,
        authorId: CIRCLE_AGENT_ACTOR_ID,
        createdAt: args.createdAt,
        participantMemberIds: [],
      }).pipe(Effect.when(() => existing === undefined));
      yield* db.query(INSERT_REPLICA_SQL, [
        args.replicaId,
        args.objectId,
        args.peerId,
        args.postId,
      ]);
      yield* Effect.transposeMapOption(Option.fromNullable(args.card), (card) =>
        applyMirroredCard({ teamId: args.teamId, postId: args.postId, card }),
      );
    }),
  ),
  mirrorCard: defineEffectMutator(
    MirrorCardArgsSchema,
    Effect.fn("circleChat.connect.mirrorCard")(function* ({ args }) {
      yield* markMirrorApply;
      yield* lockSystemCircle(args.teamId);

      yield* applyMirroredCard(args);
    }),
  ),
  mirrorFiling: defineEffectMutator(
    MirrorFilingArgsSchema,
    Effect.fn("circleChat.connect.mirrorFiling")(function* ({
      args: { teamId, messageId, toPostId, filing },
    }) {
      const tx = yield* TransactionService;

      yield* markMirrorApply;

      const team = yield* lockSystemCircle(teamId);
      const message = yield* tx
        .run(circleMessages(teamId).where("id", "=", messageId).one())
        .pipe(Effect.map(Option.fromNullable));
      const settled = Option.exists(
        message,
        (row) => (row.postId ?? null) === toPostId && row.filing === filing,
      );

      if (team.kind !== "chat" || Option.isNone(message) || settled || filing === "pending") return;

      const placed = yield* placeMessages({
        teamId,
        messageIds: [messageId],
        toPostId,
        filing: filing === "machine" ? "machine" : "corrected",
        log: MIRROR_LOG,
      }).pipe(Effect.provideService(CircleChatServerLog, SILENT_SERVER_LOG));

      yield* tx.mutate.teamMessageBoardPostComment
        .update({ id: messageId, filing })
        .pipe(Effect.when(() => filing === "explicit" && placed.movedIds.length > 0));
    }),
  ),
  mirrorCircleStatus: defineEffectMutator(
    MirrorCircleStatusArgsSchema,
    Effect.fn("circleChat.connect.mirrorCircleStatus")(function* ({
      args: { teamId, status, correction },
    }) {
      yield* markMirrorApply;
      yield* lockSystemCircle(teamId);
      yield* writeCircleStatus(teamId, status);
      yield* enqueueStructure({ teamId, kind: "circleStatus", rowIds: [status.id] }).pipe(
        Effect.when(() => correction),
      );
    }),
  ),
};
