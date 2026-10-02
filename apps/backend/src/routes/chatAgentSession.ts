import { HarnessSessions } from "@reintersect/background-jobs/services";
import { agentConversationWritableBy, PrismaService } from "@reintersect/database";
import { GenericError, NotAllowedError, NotFoundError } from "@reintersect/effect/errors";
import { lockedModelProvider } from "@reintersect/effect/schema";
import { AnalyticsService, RedisClientService, S3Service } from "@reintersect/effect/services";
import { acquireGenerationLock } from "@reintersect/zero/server";
import { Effect, Option } from "effect";
import { CurrentPaid } from "#middleware/paid/definition";

const KEEPS_NO_SESSION = "Only Claude Code and Codex conversations keep a session to start over.";
const REPLY_RUNNING = "Wait for the current reply to finish before starting a fresh session.";
const RESET_UNAVAILABLE = "The agent's session couldn't be reset right now.";

const resetUnavailable = () => new GenericError({ message: RESET_UNAVAILABLE });

export const resetAgentSession = Effect.fn("chat.agentSession.reset")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;
  const s3 = yield* S3Service;
  const sessions = yield* HarnessSessions;
  const analytics = yield* AnalyticsService;
  const { member, org, user } = yield* CurrentPaid;

  yield* Effect.annotateCurrentSpan("gen_ai.conversation.id", conversationId);

  const conversation = yield* db.memberAgentConversation
    .findFirst({
      where: {
        id: conversationId,
        AND: [agentConversationWritableBy({ memberId: member.id, orgId: org.id, userId: user.id })],
      },
      select: { conversationType: true },
    })
    .pipe(
      Effect.mapError(resetUnavailable),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag(
        "NoSuchElementException",
        () => new NotFoundError({ message: "Chat not found" }),
      ),
    );

  if (Option.isNone(lockedModelProvider(conversation.conversationType))) {
    return yield* new NotAllowedError({ message: KEEPS_NO_SESSION });
  }

  yield* Effect.acquireRelease(acquireGenerationLock(conversationId), (unlockId) =>
    redis.synchronizedMutex(conversationId, { unlockId }).unlock.pipe(Effect.ignore),
  ).pipe(
    Effect.catchTags({
      GenerationInProgressException: () => new NotAllowedError({ message: REPLY_RUNNING }),
      MutexLockNotOwnedError: resetUnavailable,
      ParseError: resetUnavailable,
      RedisError: resetUnavailable,
    }),
  );

  const session = yield* sessions.load(conversationId).pipe(Effect.mapError(resetUnavailable));
  const backupKey = Option.flatMapNullable(session, (row) => row.backupKey);
  const hadEarlierSession = Option.exists(
    session,
    (row) => row.resumeState !== null || row.backupKey !== null,
  );

  yield* Effect.transposeMapOption(backupKey, (key) => s3.deleteAgentAttachment(key)).pipe(
    Effect.tapError((error) =>
      Effect.logError("Failed to delete an agent session backup", { conversationId, error }),
    ),
    Effect.mapError(resetUnavailable),
  );
  yield* sessions.startFresh(conversationId).pipe(Effect.mapError(resetUnavailable));

  yield* analytics
    .sessionFromAuth({ member, org, user })
    .capture("agent_harness_session_reset", {
      conversation_id: conversationId,
      agent_kind: conversation.conversationType,
      reason: Option.isSome(backupKey) ? "backup_unreadable" : "backup_missing",
    })
    .pipe(Effect.when(() => hadEarlierSession));
}, Effect.scoped);
