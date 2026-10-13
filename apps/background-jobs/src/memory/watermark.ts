import type { Prisma } from "@reintersect/database";
import type { MemoryConversationEvent } from "#memory/types";
import { createHash } from "node:crypto";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  assembleAssistantMessageRow,
  assistantTranscriptInclude,
} from "@reintersect/database/agentTranscript/prisma";
import { Array, Clock, Effect, HashSet, Option, pipe } from "effect";
import { refreshProfilesPromptly } from "#memory/followups";
import {
  MEMORY_ATTACHMENT_DERIVATIVE_SELECT,
  MEMORY_ATTACHMENT_VIDEO_SELECT,
} from "#memory/sourceAttachments";
import { clip } from "#memory/transcript";

export const MEMORY_WINDOW_MAX_EVENTS = 200;
export const MEMORY_WINDOW_MAX_CHARS = 60_000;
export const MEMORY_PRIOR_TAIL_EVENTS = 6;

const WINDOW_HASH_LENGTH = 32;

export const MEMORY_EVENT_SELECT = {
  id: true,
  sortPath: true,
  userMessage: {
    select: {
      id: true,
      authorId: true,
      content: true,
      createdAt: true,
      author: { select: { user: { select: { firstName: true, lastName: true } } } },
      attachments: {
        orderBy: { position: "asc" },
        select: {
          position: true,
          fileUpload: {
            select: {
              id: true,
              fileName: true,
              mimeType: true,
              fileSize: true,
              status: true,
              objectUrl: true,
              derivative: { select: MEMORY_ATTACHMENT_DERIVATIVE_SELECT },
              videoAsset: { select: MEMORY_ATTACHMENT_VIDEO_SELECT },
            },
          },
        },
      },
    },
  },
  assistantMessage: {
    select: {
      id: true,
      message: true,
      modelProvider: true,
      triggeredById: true,
      createdAt: true,
      ...assistantTranscriptInclude,
    },
  },
  systemEvent: { select: { id: true, kind: true, data: true, actorId: true, createdAt: true } },
} satisfies Prisma.MemberAgentConversationEventSelect;

export const memoryWindowHash = (events: ReadonlyArray<{ readonly id: string }>) =>
  createHash("sha256")
    .update(events.map(({ id }) => id).join("\u0000"))
    .digest("hex")
    .slice(0, WINDOW_HASH_LENGTH);

interface MemoryEventQuery {
  readonly where: Prisma.MemberAgentConversationEventWhereInput;
  readonly orderBy: Prisma.MemberAgentConversationEventOrderByWithRelationInput[];
  readonly take: number;
}

const loadMemoryEvents = Effect.fn("memory.watermark.events")(function* (
  conversationId: string,
  query: MemoryEventQuery,
) {
  const db = yield* PrismaService;

  const rows = yield* db.memberAgentConversationEvent.findMany({
    ...query,
    select: MEMORY_EVENT_SELECT,
  });

  return yield* Effect.forEach(rows, ({ assistantMessage, ...event }) =>
    Option.match(Option.fromNullable(assistantMessage), {
      onNone: () => Effect.succeed<MemoryConversationEvent>({ ...event, assistantMessage: null }),
      onSome: (reply) =>
        assembleAssistantMessageRow(reply).pipe(
          Effect.catchTag("AssistantTranscriptIncompleteError", ({ itemIds }) =>
            Effect.logWarning("Read an assistant reply with missing item details as empty", {
              conversationId,
              assistantMessageId: reply.id,
              itemIds,
            }).pipe(Effect.as({ ...reply.message, parts: [] })),
          ),
          Effect.map(
            (message): MemoryConversationEvent => ({
              ...event,
              assistantMessage: {
                id: reply.id,
                message,
                modelProvider: reply.modelProvider,
                triggeredById: reply.triggeredById,
                createdAt: reply.createdAt,
              },
            }),
          ),
        ),
    }),
  );
});

const retractRemovedEvents = Effect.fn("memory.watermark.retract")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;

  const provenance = yield* db.agentMemoryProvenance.findMany({
    where: { conversationId, eventId: { not: null } },
    select: { eventId: true },
    distinct: ["eventId"],
  });
  const recordedIds = pipe(
    provenance,
    Array.filterMap(({ eventId }) => Option.fromNullable(eventId)),
  );

  if (Array.isEmptyReadonlyArray(recordedIds)) return;

  const surviving = yield* db.memberAgentConversationEvent.findMany({
    where: { conversationId, parentId: null, id: { in: [...recordedIds] } },
    select: { id: true },
  });
  const survivingIds = HashSet.fromIterable(surviving.map(({ id }) => id));
  const missingEventIds = pipe(
    recordedIds,
    Array.filter((eventId) => !HashSet.has(survivingIds, eventId)),
  );

  if (Array.isEmptyReadonlyArray(missingEventIds)) return;

  const { touchedScopes } = yield* agentMemory.retractSourceEvents({
    conversationId,
    missingEventIds,
  });

  yield* refreshProfilesPromptly(touchedScopes);
});

interface DriftOptions {
  readonly conversationId: string;
  readonly cutoff?: Date;
  readonly lastExtractedAt: Date;
  readonly lastExtractedSortPath: string;
}

const rewindForDrift = Effect.fn("memory.watermark.drift")(function* ({
  conversationId,
  cutoff,
  lastExtractedAt,
  lastExtractedSortPath,
}: DriftOptions) {
  const db = yield* PrismaService;

  const drifted = yield* db.memberAgentConversationEvent
    .findFirst({
      where: {
        conversationId,
        parentId: null,
        sortPath: { lte: lastExtractedSortPath },
        userMessage: { updatedAt: { gt: lastExtractedAt, lte: cutoff } },
      },
      orderBy: [{ sortPath: "asc" }, { id: "asc" }],
      select: { sortPath: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(drifted)) return lastExtractedSortPath;

  yield* Effect.logInfo("Rewound the memory cursor after an edited message", {
    conversationId,
    sortPath: drifted.value.sortPath,
  });
  yield* retractRemovedEvents(conversationId);

  const predecessor = yield* db.memberAgentConversationEvent
    .findFirst({
      where: { conversationId, parentId: null, sortPath: { lt: drifted.value.sortPath } },
      orderBy: [{ sortPath: "desc" }, { id: "desc" }],
      select: { sortPath: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.getOrNull(Option.map(predecessor, ({ sortPath }) => sortPath));
});

export const loadMemoryWindow = Effect.fn("memory.watermark.window")(function* (
  conversationId: string,
  cutoff?: Date,
) {
  const agentMemory = yield* AgentMemory;

  const readAt = cutoff ?? new Date(yield* Clock.currentTimeMillis);
  const cursor = yield* agentMemory.cursors.forConversation(conversationId);
  const expectedSortPath = Option.getOrNull(
    Option.flatMap(cursor, ({ lastExtractedSortPath }) =>
      Option.fromNullable(lastExtractedSortPath),
    ),
  );
  const after = yield* Option.match(cursor, {
    onNone: () => Effect.succeed(null),
    onSome: ({ lastExtractedAt, lastExtractedSortPath }) =>
      lastExtractedSortPath === null || lastExtractedAt === null
        ? Effect.succeed(lastExtractedSortPath)
        : rewindForDrift({ conversationId, cutoff, lastExtractedAt, lastExtractedSortPath }),
  });
  const bounded =
    cutoff === undefined
      ? {}
      : {
          OR: [
            { userMessage: { createdAt: { lte: cutoff } } },
            { assistantMessage: { createdAt: { lte: cutoff } } },
            { systemEvent: { createdAt: { lte: cutoff } } },
          ],
        };
  const events = yield* loadMemoryEvents(conversationId, {
    where: {
      conversationId,
      parentId: null,
      ...bounded,
      ...(after === null ? {} : { sortPath: { gt: after } }),
    },
    orderBy: [{ sortPath: "asc" }, { id: "asc" }],
    take: MEMORY_WINDOW_MAX_EVENTS,
  });
  const priorEvents = yield* Option.match(Option.fromNullable(after), {
    onNone: () => Effect.succeed(Array.empty<MemoryConversationEvent>()),
    onSome: (sortPath) =>
      loadMemoryEvents(conversationId, {
        where: { conversationId, parentId: null, ...bounded, sortPath: { lte: sortPath } },
        orderBy: [{ sortPath: "desc" }, { id: "desc" }],
        take: MEMORY_PRIOR_TAIL_EVENTS,
      }).pipe(Effect.map(Array.reverse)),
  });
  const windowHash = memoryWindowHash(events);
  const rewound = after !== expectedSortPath;
  const unchanged =
    !rewound &&
    Option.match(cursor, {
      onNone: () => false,
      onSome: ({ lastWindowHash }) => lastWindowHash === windowHash,
    });

  return {
    atEventCap: events.length === MEMORY_WINDOW_MAX_EVENTS,
    events,
    expectedSortPath,
    priorEvents,
    readAt,
    unchanged,
    windowHash,
  };
});

export interface CapMemoryWindowOptions<Entry extends { readonly text: string }> {
  readonly budgetChars: number;
  readonly entries: ReadonlyArray<Entry>;
}

export const capMemoryWindow = <Entry extends { readonly text: string }>({
  budgetChars,
  entries,
}: CapMemoryWindowOptions<Entry>) => {
  const capped = Array.reduce(
    entries,
    { chars: 0, kept: Array.empty<Entry>(), truncated: false },
    (accumulated, entry) => {
      const first = Array.isEmptyReadonlyArray(accumulated.kept);
      const kept = first ? { ...entry, text: clip(entry.text, budgetChars) } : entry;
      const chars = accumulated.chars + kept.text.length;
      const fits = first || chars <= budgetChars;

      return accumulated.truncated || !fits
        ? { ...accumulated, truncated: true }
        : { chars, kept: [...accumulated.kept, kept], truncated: false };
    },
  );

  return { chars: capped.chars, entries: capped.kept, truncated: capped.truncated };
};
