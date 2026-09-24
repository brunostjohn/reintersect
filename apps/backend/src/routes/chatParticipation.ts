import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { Effect } from "effect";

const reporting =
  (message: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.tapError((error) => Effect.logError(message, error)),
      Effect.mapError(() => new GenericError({ message })),
    );

export const recordChatParticipation = Effect.fn("chat.recordParticipation")(function* (options: {
  conversationId: string;
  memberId: string;
  now: number;
}) {
  const db = yield* PrismaService;
  const at = new Date(options.now);

  yield* db.memberAgentConversationParticipant
    .upsert({
      where: {
        memberId_conversationId: {
          memberId: options.memberId,
          conversationId: options.conversationId,
        },
      },
      create: {
        id: createId(),
        memberId: options.memberId,
        conversationId: options.conversationId,
        lastParticipatedAt: at,
      },
      update: { lastParticipatedAt: at },
    })
    .pipe(reporting("Failed to record participation"));

  yield* db.memberAgentConversationParticipant
    .updateMany({
      where: {
        conversationId: options.conversationId,
        memberId: options.memberId,
        sharedAt: { not: null },
        sharedReplyAt: null,
      },
      data: { sharedReplyAt: at, lastParticipatedAt: at },
    })
    .pipe(reporting("Failed to record a shared reply"));

  yield* db.memberAgentConversationParticipant
    .updateMany({
      where: {
        conversationId: options.conversationId,
        memberId: { not: options.memberId },
        sharedAt: { not: null },
        sharedReplyAt: { not: null },
      },
      data: { lastParticipatedAt: at },
    })
    .pipe(reporting("Failed to record shared participation"));
});
