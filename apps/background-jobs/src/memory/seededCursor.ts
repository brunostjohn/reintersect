import { EXTRACTION_PROMPT_VERSION } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { memoryWindowHash } from "#memory/watermark";

interface SkipSeededConversationEventsOptions {
  readonly conversationId: string;
  readonly throughEventId: string;
  readonly extractedAt: Date;
}

export const skipSeededConversationEvents = Effect.fn("memory.skipSeededConversationEvents")(
  function* ({ conversationId, throughEventId, extractedAt }: SkipSeededConversationEventsOptions) {
    const db = yield* PrismaService;

    const events = yield* db.memberAgentConversationEvent.findMany({
      where: { conversationId, parentId: null },
      orderBy: [{ sortPath: "asc" }, { id: "asc" }],
      select: { id: true, sortPath: true },
    });
    const through = Array.findFirst(events, ({ id }) => id === throughEventId);

    if (Option.isNone(through)) return false;

    const seeded = Array.filter(events, ({ sortPath }) => sortPath <= through.value.sortPath);
    const { count } = yield* db.agentMemoryConversationCursor.createMany({
      data: [
        {
          conversationId,
          lastExtractedEventId: through.value.id,
          lastExtractedSortPath: through.value.sortPath,
          lastWindowHash: memoryWindowHash(seeded),
          lastExtractedAt: extractedAt,
          extractionVersion: EXTRACTION_PROMPT_VERSION,
        },
      ],
      skipDuplicates: true,
    });

    yield* Effect.annotateCurrentSpan({
      "gen_ai.conversation.id": conversationId,
      "memory.seeded_events": seeded.length,
      "memory.cursor_started": count === 1,
    });

    return count === 1;
  },
);
