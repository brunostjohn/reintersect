import type {
  MemoryConversationOwner,
  MemoryConversationRouting,
  MemoryExtractionOutcome,
} from "#memory/types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import {
  EXTRACTION_CONVERSATION_SELECT,
  extractConversationWindow,
} from "#memory/conversationWindow";
import { withMemoryExtractionLock } from "#memory/extractionLock";
import { NOTHING_EXTRACTED } from "#memory/extractionOutcome";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { MEMORY_EXTRACTION_DELAY_MS, MemoryScheduling } from "#memory/scheduling";

export type { MemoryExtractionCounters, MemoryExtractionOutcome } from "#memory/types";
export { IMMEDIATE_RESCHEDULE_MS, NOTHING_EXTRACTED } from "#memory/extractionOutcome";

export interface ExtractConversationMemoriesOptions {
  readonly attachmentsWaited?: boolean;
  readonly conversationId: string;
  readonly cutoff?: Date;
  readonly routing: MemoryConversationRouting;
}

export const extractConversationMemoriesOnce = Effect.fn("memory.conversationExtraction.once")(
  function* ({
    attachmentsWaited = false,
    conversationId,
    cutoff,
    routing,
  }: ExtractConversationMemoriesOptions) {
    const db = yield* PrismaService;
    const memoryScheduling = yield* MemoryScheduling;

    const found = yield* db.memberAgentConversation
      .findUnique({ where: { id: conversationId }, select: EXTRACTION_CONVERSATION_SELECT })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(found) || found.value.deletedAt !== null) {
      return { ...NOTHING_EXTRACTED, skipped: "source_removed" };
    }
    if (found.value.member.deactivated) {
      return { ...NOTHING_EXTRACTED, skipped: "owner_deactivated" };
    }

    const conversation = found.value;
    const owner: MemoryConversationOwner = {
      memberId: conversation.memberId,
      orgId: conversation.organizationId,
      userId: conversation.member.userId,
    };
    const enabled = yield* memoryEnabled({
      organizationId: owner.orgId,
      userId: owner.userId,
    });

    if (!enabled) {
      yield* logMemoryOff({
        job: "extract-conversation-memories",
        organizationId: owner.orgId,
      });

      return { ...NOTHING_EXTRACTED, skipped: "feature_disabled" };
    }

    return yield* withMemoryExtractionLock({
      key: `agent-memory::extract::conversation::${conversationId}`,
      onBusy:
        cutoff === undefined
          ? memoryScheduling
              .rescheduleConversationExtraction({
                attachmentsWaited,
                conversationId,
                delayMs: MEMORY_EXTRACTION_DELAY_MS,
              })
              .pipe(Effect.as(NOTHING_EXTRACTED))
          : Effect.succeed<MemoryExtractionOutcome>({
              ...NOTHING_EXTRACTED,
              eventsRemain: true,
              pending: "lock_busy",
            }),
      run: extractConversationWindow({ attachmentsWaited, conversation, cutoff, owner, routing }),
    }).pipe(
      Effect.catchTag("MemoryCursorConflictError", (error) =>
        Effect.logInfo("Another run already advanced the memory cursor", {
          conversationId,
          message: error.message,
        }).pipe(
          Effect.as(
            cutoff === undefined
              ? NOTHING_EXTRACTED
              : {
                  ...NOTHING_EXTRACTED,
                  eventsRemain: true,
                  pending: "cursor_conflict" as const,
                },
          ),
        ),
      ),
    );
  },
);
