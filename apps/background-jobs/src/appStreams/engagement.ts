import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Clock, Effect } from "effect";
import { MemoryScheduling } from "#memory/scheduling";

export interface EngageAppConversationOptions {
  readonly conversationId: string;
  readonly streamId: string;
}

export const engageAppConversationOnAgentRead = Effect.fn("appStreams.engageOnAgentRead")(
  function* ({ conversationId, streamId }: EngageAppConversationOptions) {
    const user = yield* CurrentUser;
    const db = yield* PrismaService;
    const memoryScheduling = yield* MemoryScheduling;
    const analytics = yield* AnalyticsService;

    const now = yield* Clock.currentTimeMillis;
    const { count } = yield* db.teamMessageBoardPost.updateMany({
      where: {
        id: conversationId,
        appStreamId: { not: null },
        promotedAt: null,
        engagedAt: null,
      },
      data: { engagedAt: new Date(now) },
    });

    if (count !== 1) return;

    yield* memoryScheduling.schedulePostExtraction({ postId: conversationId });
    yield* analytics.forSubject(user).capture("app_conversation_engaged", {
      stream_id: streamId,
      conversation_id: conversationId,
      signal: "agent_read",
    });
  },
);
