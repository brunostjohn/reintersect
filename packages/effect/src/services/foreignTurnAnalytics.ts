import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { AnalyticsService } from "#services/analytics/index";

interface ForeignTurnOptions {
  readonly conversationId: string;
  readonly ownerMemberId: string;
  readonly organizationId: string;
  readonly userMessageId?: string;
  readonly queuedMessageId?: string;
}

export const captureFirstForeignTurn = Effect.fn("analytics.captureFirstForeignTurn")(
  function* ({
    conversationId,
    ownerMemberId,
    organizationId,
    userMessageId,
    queuedMessageId,
  }: ForeignTurnOptions) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const queued =
      queuedMessageId === undefined
        ? null
        : yield* db.memberAgentConversationQueuedMessage.findUnique({
            where: { id: queuedMessageId, conversationId },
            select: { id: true, eventId: true },
          });
    const queuedEvent =
      queued?.eventId == null
        ? null
        : yield* db.memberAgentConversationEvent.findUnique({
            where: { id: queued.eventId, conversationId },
            select: { userMessageId: true },
          });
    const initiatingMessageId = userMessageId ?? queuedEvent?.userMessageId ?? queued?.id;

    if (initiatingMessageId === undefined) return;

    const first = yield* db.memberAgentConversationUserMessage.findFirst({
      where: { conversationId, authorId: { not: ownerMemberId } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, createdAt: true, authorId: true, author: { select: { userId: true } } },
    });

    if (first?.id !== initiatingMessageId) return;

    yield* analytics
      .forSubject({
        memberId: first.authorId,
        orgId: organizationId,
        userId: first.author.userId,
      })
      .capture(
        "agent_conversation_foreign_turn",
        {
          conversation_id: conversationId,
          owner_member_id: ownerMemberId,
          first_foreign_turn: true,
          $insert_id: `agent-first-foreign-turn-${conversationId}`,
        },
        { timestamp: first.createdAt },
      );
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Failed to capture the first foreign conversation turn", { cause }),
  ),
);
