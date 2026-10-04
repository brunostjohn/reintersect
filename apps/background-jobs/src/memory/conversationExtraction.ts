import type { Prisma } from "@reintersect/database";
import type { MemoryRouteResolution } from "#memory/route";
import type {
  MemoryConversationEvent,
  MemoryConversationOwner,
  MemoryConversationRouting,
  RenderedMemoryEntry,
} from "#memory/types";
import { AgentMemory, EXTRACTION_PROMPT_VERSION } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, HashMap, Option, pipe } from "effect";
import { resolveSensitiveValues } from "#ai/sensitiveValues";
import { buildConversationMemorySource } from "#memory/conversationSource";
import { withMemoryExtractionLock } from "#memory/extractionLock";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { localDateFor, memberTimeZones, timeZoneLookup } from "#memory/observedOn";
import { OPENROUTER_ROUTE, resolveConversationMemoryRoute } from "#memory/route";
import { runMemoryExtraction } from "#memory/runExtraction";
import { MEMORY_EXTRACTION_DELAY_MS, MemoryScheduling } from "#memory/scheduling";
import { attachmentPending, conversationAttachments } from "#memory/sourceAttachments";
import { clip, PRIOR_MESSAGE_MAX_CHARS, renderMemoryTranscript } from "#memory/transcript";
import { capMemoryWindow, loadMemoryWindow, MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";
import { isPrivateConversation } from "#services/conversationPrivacy";

export const IMMEDIATE_RESCHEDULE_MS = 0;

export interface MemoryExtractionCounters {
  readonly added: number;
  readonly blockedByForget: number;
  readonly droppedInvalid: number;
  readonly droppedSecret: number;
  readonly skippedDuplicate: number;
  readonly superseded: number;
}

export interface MemoryExtractionOutcome {
  readonly counters: MemoryExtractionCounters;
  readonly eventsRemain: boolean;
  readonly pending?: "lock_busy" | "attachments_pending" | "cursor_conflict";
  readonly skipped?: string;
}

export const NOTHING_EXTRACTED: MemoryExtractionOutcome = {
  counters: {
    added: 0,
    blockedByForget: 0,
    droppedInvalid: 0,
    droppedSecret: 0,
    skippedDuplicate: 0,
    superseded: 0,
  },
  eventsRemain: false,
};

const CONVERSATION_SELECT = {
  id: true,
  deletedAt: true,
  hasMultipleParticipants: true,
  memberId: true,
  modelId: true,
  modelProvider: true,
  organizationId: true,
  purpose: true,
  member: { select: { deactivated: true, userId: true } },
  sharedWithCircles: { select: { teamId: true } },
  initiatedFromPost: { select: { teamId: true } },
  _count: { select: { sharedWithMembers: true, sharedWithCircles: true } },
} satisfies Prisma.MemberAgentConversationSelect;

type Conversation = Prisma.MemberAgentConversationGetPayload<{
  select: typeof CONVERSATION_SELECT;
}>;

interface ExtractOptions {
  readonly attachmentsWaited: boolean;
  readonly conversation: Conversation;
  readonly cutoff?: Date;
  readonly owner: MemoryConversationOwner;
  readonly routing: MemoryConversationRouting;
}

const windowAwaitsDerivation = (events: ReadonlyArray<MemoryConversationEvent>) =>
  Array.some(events, (event) =>
    Array.some(conversationAttachments(event.userMessage?.attachments), attachmentPending),
  );

const extractConversationWindow = Effect.fn("memory.extractConversationWindow")(function* ({
  attachmentsWaited,
  conversation,
  cutoff,
  owner,
  routing,
}: ExtractOptions) {
  const agentMemory = yield* AgentMemory;
  const memoryScheduling = yield* MemoryScheduling;

  const window = yield* loadMemoryWindow(conversation.id, cutoff);

  if (Array.isEmptyReadonlyArray(window.events) || window.unchanged) return NOTHING_EXTRACTED;

  if (!attachmentsWaited && windowAwaitsDerivation(window.events)) {
    yield* Effect.logInfo("Waiting once for attachment derivation before memory extraction", {
      conversationId: conversation.id,
    });
    if (cutoff !== undefined) {
      return { ...NOTHING_EXTRACTED, eventsRemain: true, pending: "attachments_pending" as const };
    }

    yield* memoryScheduling.rescheduleConversationExtraction({
      attachmentsWaited: true,
      conversationId: conversation.id,
      delayMs: MEMORY_EXTRACTION_DELAY_MS,
    });

    return NOTHING_EXTRACTED;
  }

  const privateConversation = isPrivateConversation(conversation, owner.memberId);
  const sensitiveValues = yield* resolveSensitiveValues({
    personalAvailable: privateConversation,
    user: owner,
  });
  const zones = yield* memberTimeZones({
    memberIds: [
      owner.memberId,
      ...Array.map(
        [...window.priorEvents, ...window.events],
        (event) => event.userMessage?.authorId ?? null,
      ),
    ],
    organizationId: owner.orgId,
  });
  const ownerTimeZone = Option.getOrUndefined(HashMap.get(zones, owner.memberId));
  const timeZoneFor = timeZoneLookup(zones, ownerTimeZone);
  const rendered = yield* renderMemoryTranscript({
    chat: conversation,
    events: window.events,
    sensitiveValues,
    timeZoneFor,
  });
  const priorEntries = yield* renderMemoryTranscript({
    chat: conversation,
    events: window.priorEvents,
    placement: "prior",
    sensitiveValues,
    timeZoneFor,
  }).pipe(
    Effect.map((tail) =>
      Array.map(
        tail,
        (entry): RenderedMemoryEntry => ({
          ...entry,
          placement: "prior",
          text: clip(entry.text, PRIOR_MESSAGE_MAX_CHARS),
        }),
      ),
    ),
  );
  const hasPerson = Array.some(rendered, ({ role }) => role === "person");

  if (Array.isEmptyReadonlyArray(rendered) || (!hasPerson && conversation.purpose !== "execute")) {
    if (cutoff === undefined) return NOTHING_EXTRACTED;

    const last = Array.last(window.events);

    yield* Option.match(last, {
      onNone: () => Effect.void,
      onSome: ({ id, sortPath }) =>
        agentMemory.cursors.advanceConversation({
          conversationId: conversation.id,
          expectedSortPath: window.expectedSortPath,
          extractedAt: window.readAt,
          next: {
            eventId: id,
            extractionVersion: EXTRACTION_PROMPT_VERSION,
            sortPath,
            windowHash: window.windowHash,
          },
        }),
    });

    return { ...NOTHING_EXTRACTED, eventsRemain: window.atEventCap };
  }

  const { entries, truncated } = capMemoryWindow({
    budgetChars: MEMORY_WINDOW_MAX_CHARS,
    entries: rendered,
  });
  const lastKept = Array.last(entries);
  const advanceTo = truncated
    ? Option.map(lastKept, ({ eventId, sortPath }) => ({ id: eventId, sortPath }))
    : Array.last(window.events).pipe(Option.map(({ id, sortPath }) => ({ id, sortPath })));

  if (Option.isNone(advanceTo)) return NOTHING_EXTRACTED;

  const events = pipe(
    window.events,
    Array.filter(({ sortPath }) => sortPath <= advanceTo.value.sortPath),
  );
  const now = new Date(yield* Clock.currentTimeMillis);
  const built = yield* buildConversationMemorySource({
    conversation,
    currentDate: localDateFor(now, ownerTimeZone),
    entries,
    events,
    owner,
    priorEntries,
    sensitiveValues,
  });

  const eventsRemain = truncated || window.atEventCap;
  const routed = yield* Effect.if(routing === "member_subscription", {
    onTrue: () => resolveConversationMemoryRoute({ conversation, events, owner }),
    onFalse: () =>
      Effect.succeed(
        Option.some<MemoryRouteResolution>({
          route: OPENROUTER_ROUTE,
          fallbackReason: "routing_disabled",
        }),
      ),
  });

  if (Option.isNone(routed)) {
    yield* Effect.logInfo("Skipped memory extraction for a fixture model turn", {
      conversationId: conversation.id,
    });

    return NOTHING_EXTRACTED;
  }

  const counters = yield* runMemoryExtraction({
    advanceCursor: agentMemory.cursors.advanceConversation({
      conversationId: conversation.id,
      expectedSortPath: window.expectedSortPath,
      extractedAt: window.readAt,
      next: {
        eventId: advanceTo.value.id,
        extractionVersion: EXTRACTION_PROMPT_VERSION,
        sortPath: advanceTo.value.sortPath,
        windowHash: window.windowHash,
      },
    }),
    analytics: {
      codingConversation: built.repositoryCount > 0,
      conversationId: conversation.id,
      insertId: `memory-extracted-agent_conversation-${conversation.id}-${advanceTo.value.sortPath}`,
      sourceKind: "agentConversation",
      toolEvidenceChars: built.evidenceChars,
      toolEvidenceParts: built.evidenceParts,
      trigger: "turn",
      windowTruncated: truncated,
    },
    now,
    organizationId: conversation.organizationId,
    owner: Option.some(owner),
    route: routed.value.route,
    routeFallbackReason: routed.value.fallbackReason,
    source: built.source,
  });

  yield* memoryScheduling
    .rescheduleConversationExtraction({
      conversationId: conversation.id,
      delayMs: IMMEDIATE_RESCHEDULE_MS,
    })
    .pipe(
      Effect.when(() => cutoff === undefined && eventsRemain && routing === "member_subscription"),
    );

  return { counters, eventsRemain };
});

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
      .findUnique({ where: { id: conversationId }, select: CONVERSATION_SELECT })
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
