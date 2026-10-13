import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { extractConversationMemoriesOnce } from "#memory/conversationExtraction";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { refreshProfilesPromptly } from "#memory/followups";
import { SearchSyncScheduler } from "#services/searchSync";

export const ReExtractEditedMessage = createJob({
  id: "re-extract-edited-message",
  payload: Schema.Struct({ conversationId: Schema.String, userMessageId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("jobs.reExtractEditedMessage")(function* ({ conversationId, userMessageId }) {
    const db = yield* PrismaService;
    const agentMemory = yield* AgentMemory;
    const searchSync = yield* SearchSyncScheduler;

    const conversation = yield* db.memberAgentConversation
      .findUnique({
        where: { id: conversationId },
        select: { organizationId: true, member: { select: { userId: true } } },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(conversation)) return;

    const { member, organizationId } = conversation.value;
    const enabled = yield* memoryEnabled({ organizationId, userId: member.userId });

    if (!enabled) {
      yield* logMemoryOff({ job: "re-extract-edited-message", organizationId });

      return;
    }

    const event = yield* db.memberAgentConversationEvent
      .findFirst({ where: { conversationId, userMessageId }, select: { id: true, sortPath: true } })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(event)) return;

    const { retracted, touchedScopes } = yield* agentMemory.retractSourceEvents({
      conversationId,
      missingEventIds: [event.value.id],
    });

    yield* Effect.forEach(retracted, (memoryId) => searchSync.scheduleMemorySync(memoryId), {
      concurrency: 4,
      discard: true,
    });
    yield* refreshProfilesPromptly(touchedScopes);
    yield* agentMemory.cursors.rewindConversation({
      beforeSortPath: event.value.sortPath,
      conversationId,
    });
    yield* Effect.annotateCurrentSpan({ "memory.edit.retracted": retracted.length });
    yield* extractConversationMemoriesOnce({ conversationId, routing: "member_subscription" });
  }),
});
