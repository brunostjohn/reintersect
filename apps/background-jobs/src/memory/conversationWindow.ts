import type { Prisma } from "@reintersect/database";
import type {
  MemoryConversationEvent,
  MemoryConversationOwner,
  MemoryConversationRouting,
  RenderedMemoryEntry,
} from "#memory/types";
import { AgentMemory, EXTRACTION_PROMPT_VERSION } from "@reintersect/agent-memory";
import { Array, Clock, Effect, HashMap, Option, pipe } from "effect";
import { resolveSensitiveValues } from "#ai/sensitiveValues";
import { buildConversationMemorySource } from "#memory/conversationSource";
import { NOTHING_EXTRACTED } from "#memory/extractionOutcome";
import { localDateFor, memberTimeZones, timeZoneLookup } from "#memory/observedOn";
import { MEMORY_EXTRACTION_DELAY_MS, MemoryScheduling } from "#memory/scheduling";
import { attachmentPending, conversationAttachments } from "#memory/sourceAttachments";
import { clip, PRIOR_MESSAGE_MAX_CHARS, renderMemoryTranscript } from "#memory/transcript";
import { capMemoryWindow, loadMemoryWindow, MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";
import { extractWindowSource, skipUnwritableWindow } from "#memory/windowExtraction";
import { isPrivateConversation } from "#services/conversationPrivacy";

export const EXTRACTION_CONVERSATION_SELECT = {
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

type ExtractionConversation = Prisma.MemberAgentConversationGetPayload<{
  select: typeof EXTRACTION_CONVERSATION_SELECT;
}>;

interface ExtractConversationWindowOptions {
  readonly attachmentsWaited: boolean;
  readonly conversation: ExtractionConversation;
  readonly cutoff?: Date;
  readonly owner: MemoryConversationOwner;
  readonly routing: MemoryConversationRouting;
}

const windowAwaitsDerivation = (events: ReadonlyArray<MemoryConversationEvent>) =>
  Array.some(events, (event) =>
    Array.some(conversationAttachments(event.userMessage?.attachments), attachmentPending),
  );

export const extractConversationWindow = Effect.fn("memory.extractConversationWindow")(function* ({
  attachmentsWaited,
  conversation,
  cutoff,
  owner,
  routing,
}: ExtractConversationWindowOptions) {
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
  const advanceCursor = agentMemory.cursors.advanceConversation({
    conversationId: conversation.id,
    expectedSortPath: window.expectedSortPath,
    extractedAt: window.readAt,
    next: {
      eventId: advanceTo.value.id,
      extractionVersion: EXTRACTION_PROMPT_VERSION,
      sortPath: advanceTo.value.sortPath,
      windowHash: window.windowHash,
    },
  });
  const sourced = yield* buildConversationMemorySource({
    conversation,
    currentDate: localDateFor(now, ownerTimeZone),
    entries,
    events,
    owner,
    priorEntries,
    sensitiveValues,
  });

  const eventsRemain = truncated || window.atEventCap;

  return yield* Option.match(sourced, {
    onNone: () =>
      skipUnwritableWindow({ advanceCursor, conversationId: conversation.id, eventsRemain }),
    onSome: (built) =>
      extractWindowSource({
        advanceCursor,
        built,
        conversation,
        cutoff,
        events,
        eventsRemain,
        now,
        owner,
        routing,
        sortPath: advanceTo.value.sortPath,
        truncated,
      }),
  });
});
