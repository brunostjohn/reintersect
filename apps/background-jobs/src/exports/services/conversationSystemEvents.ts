import type { AgentSystemEventPayload } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { updateConversationState } from "@reintersect/database/turnState";
import { clampSortPath, createUlid } from "@reintersect/database/ulid";
import { Clock, Effect } from "effect";

export interface AppendConversationSystemEventOptions {
  readonly conversationId: string;
  readonly kind: string;
  readonly data: AgentSystemEventPayload;
}

export const appendConversationSystemEvent = Effect.fn("conversationSystemEvents.append")(
  function* ({ conversationId, kind, data }: AppendConversationSystemEventOptions) {
    const db = yield* PrismaService;

    yield* db.$transaction(
      Effect.gen(function* () {
        const lastEvent = yield* db.memberAgentConversationEvent.findFirst({
          where: { conversationId, parentId: null },
          orderBy: { sortPath: "desc" },
          select: { sortPath: true },
        });
        const now = yield* Clock.currentTimeMillis;
        const eventId = clampSortPath({
          candidate: createUlid(now),
          lastSortPath: lastEvent?.sortPath ?? null,
          nowMs: now,
        });
        const systemEvent = yield* db.memberAgentConversationSystemEvent.create({
          data: { conversationId, kind, data },
        });

        yield* db.memberAgentConversationEvent.create({
          data: {
            id: eventId,
            conversationId,
            sortPath: eventId,
            systemEventId: systemEvent.id,
          },
        });
        yield* updateConversationState({
          conversationId,
          data: { eventCount: { increment: 1 } },
        });
      }),
    );
  },
);
