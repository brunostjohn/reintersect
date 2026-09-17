import type { Prisma } from "@reintersect/database";
import type { MemoryRouteResolution } from "#memory/route";
import type {
  MemoryConversationOwner,
  MemoryConversationRouting,
  RenderedMemoryEntry,
} from "#memory/types";
import { AgentMemory, EXTRACTION_PROMPT_VERSION } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, HashMap, Option, pipe } from "effect";
import { resolveSensitiveValues } from "#ai/sensitiveValues";
import { buildConversationMemorySource } from "#memory/conversationSource";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { localDateFor, memberTimeZones, timeZoneLookup } from "#memory/observedOn";
import { OPENROUTER_ROUTE, resolveConversationMemoryRoute } from "#memory/route";
import { runMemoryExtraction } from "#memory/runExtraction";
import { MEMORY_CONVERSATION_EXTRACTION_DELAY_MS, MemoryScheduling } from "#memory/scheduling";
import { clip, PRIOR_MESSAGE_MAX_CHARS, renderMemoryTranscript } from "#memory/transcript";
import { capMemoryWindow, loadMemoryWindow, MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";
import { isPrivateConversation } from "#services/conversationPrivacy";

const MUTEX_WAIT = Duration.seconds(20);
const IMMEDIATE_RESCHEDULE_MS = 0;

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
  _count: { select: { sharedWithMembers: true, sharedWithCircles: true } },
} satisfies Prisma.MemberAgentConversationSelect;

type Conversation = Prisma.MemberAgentConversationGetPayload<{
  select: typeof CONVERSATION_SELECT;
}>;

interface ExtractOptions {
  readonly conversation: Conversation;
  readonly owner: MemoryConversationOwner;
  readonly routing: MemoryConversationRouting;
}

const extractConversationWindow = Effect.fn("memory.extractConversationWindow")(function* ({
  conversation,
  owner,
  routing,
}: ExtractOptions) {
  const agentMemory = yield* AgentMemory;
  const memoryScheduling = yield* MemoryScheduling;

  const window = yield* loadMemoryWindow(conversation.id);

  if (Array.isEmptyReadonlyArray(window.events) || window.unchanged) return NOTHING_EXTRACTED;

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

  if (Array.isEmptyReadonlyArray(rendered)) return NOTHING_EXTRACTED;
  if (!hasPerson && conversation.purpose !== "execute") return NOTHING_EXTRACTED;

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
      Effect.succeed({
        route: OPENROUTER_ROUTE,
        fallbackReason: "routing_disabled",
      } satisfies MemoryRouteResolution),
  });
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
    route: routed.route,
    routeFallbackReason: routed.fallbackReason,
    source: built.source,
  });

  yield* memoryScheduling
    .rescheduleConversationExtraction({
      conversationId: conversation.id,
      delayMs: IMMEDIATE_RESCHEDULE_MS,
    })
    .pipe(Effect.when(() => eventsRemain && routing === "member_subscription"));

  return { counters, eventsRemain };
});

export interface ExtractConversationMemoriesOptions {
  readonly conversationId: string;
  readonly routing: MemoryConversationRouting;
}

export const extractConversationMemoriesOnce = Effect.fn("memory.conversationExtraction.once")(
  function* ({ conversationId, routing }: ExtractConversationMemoriesOptions) {
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;
    const memoryScheduling = yield* MemoryScheduling;

    const found = yield* db.memberAgentConversation
      .findUnique({ where: { id: conversationId }, select: CONVERSATION_SELECT })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(found) || found.value.deletedAt !== null) return NOTHING_EXTRACTED;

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

      return NOTHING_EXTRACTED;
    }

    const mutex = redis.synchronizedMutex(`agent-memory::extract::conversation::${conversationId}`);

    return yield* Effect.scoped(
      Effect.gen(function* () {
        const locked = yield* mutex.awaitLock.pipe(
          Effect.timeout(MUTEX_WAIT),
          Effect.as(true),
          Effect.catchTag("TimeoutException", () => Effect.succeed(false)),
        );

        if (!locked) {
          yield* memoryScheduling.rescheduleConversationExtraction({
            conversationId,
            delayMs: MEMORY_CONVERSATION_EXTRACTION_DELAY_MS,
          });

          return NOTHING_EXTRACTED;
        }

        return yield* extractConversationWindow({ conversation, owner, routing });
      }),
    ).pipe(
      Effect.catchTag("MemoryCursorConflictError", (error) =>
        Effect.logInfo("Another run already advanced the memory cursor", {
          conversationId,
          message: error.message,
        }).pipe(Effect.as(NOTHING_EXTRACTED)),
      ),
    );
  },
);
