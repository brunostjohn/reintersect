import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { MemoryCursorConflictError } from "#errors";

export interface MemoryCursorAdvance {
  readonly eventId: string;
  readonly extractionVersion: string;
  readonly sortPath: string;
  readonly windowHash: string;
}

export interface AdvanceConversationCursorOptions {
  readonly conversationId: string;
  readonly expectedSortPath: string | null;
  readonly extractedAt: Date;
  readonly next: MemoryCursorAdvance;
}

export interface AdvancePostCursorOptions {
  readonly expectedSortPath: string | null;
  readonly extractedAt: Date;
  readonly next: MemoryCursorAdvance;
  readonly postId: string;
}

const CURSOR_SELECT = {
  lastExtractedEventId: true,
  lastExtractedSortPath: true,
  lastWindowHash: true,
  lastExtractedAt: true,
  extractionVersion: true,
  attempts: true,
} satisfies Prisma.AgentMemoryConversationCursorSelect & Prisma.AgentMemoryPostCursorSelect;

const CURSOR_CONFLICT_MESSAGE =
  "Memory extraction already moved this cursor. Read it again and retry.";

const cursorData = (next: MemoryCursorAdvance, extractedAt: Date) => ({
  lastExtractedEventId: next.eventId,
  lastExtractedSortPath: next.sortPath,
  lastWindowHash: next.windowHash,
  extractionVersion: next.extractionVersion,
  lastExtractedAt: extractedAt,
  attempts: 0,
  lastFailureAt: null,
});

export const getConversationCursor = Effect.fn("agentMemory.cursors.forConversation")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  return yield* db.agentMemoryConversationCursor
    .findUnique({ where: { conversationId }, select: CURSOR_SELECT })
    .pipe(Effect.map(Option.fromNullable));
});

export const getPostCursor = Effect.fn("agentMemory.cursors.forPost")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.agentMemoryPostCursor
    .findUnique({ where: { postId }, select: CURSOR_SELECT })
    .pipe(Effect.map(Option.fromNullable));
});

interface AdvanceCursorOptions<E, R> {
  readonly create: Effect.Effect<{ readonly count: number }, E, R>;
  readonly expectedSortPath: string | null;
  readonly sourceId: string;
  readonly update: Effect.Effect<{ readonly count: number }, E, R>;
}

const advanceCursor = <E, R>({
  create,
  expectedSortPath,
  sourceId,
  update,
}: AdvanceCursorOptions<E, R>) =>
  Effect.gen(function* () {
    const advanced = yield* update;

    if (advanced.count > 0) return;

    if (expectedSortPath !== null)
      return yield* new MemoryCursorConflictError({ sourceId, message: CURSOR_CONFLICT_MESSAGE });

    const started = yield* create;

    if (started.count === 0)
      return yield* new MemoryCursorConflictError({ sourceId, message: CURSOR_CONFLICT_MESSAGE });
  });

export const advanceConversationCursor = Effect.fn("agentMemory.cursors.advanceConversation")(
  function* ({
    conversationId,
    expectedSortPath,
    extractedAt,
    next,
  }: AdvanceConversationCursorOptions) {
    const db = yield* PrismaService;

    return yield* advanceCursor({
      create: db.agentMemoryConversationCursor.createMany({
        data: [{ conversationId, ...cursorData(next, extractedAt) }],
        skipDuplicates: true,
      }),
      expectedSortPath,
      sourceId: conversationId,
      update: db.agentMemoryConversationCursor.updateMany({
        where: { conversationId, lastExtractedSortPath: expectedSortPath },
        data: cursorData(next, extractedAt),
      }),
    });
  },
);

export const advancePostCursor = Effect.fn("agentMemory.cursors.advancePost")(function* ({
  expectedSortPath,
  extractedAt,
  next,
  postId,
}: AdvancePostCursorOptions) {
  const db = yield* PrismaService;

  return yield* advanceCursor({
    create: db.agentMemoryPostCursor.createMany({
      data: [{ postId, ...cursorData(next, extractedAt) }],
      skipDuplicates: true,
    }),
    expectedSortPath,
    sourceId: postId,
    update: db.agentMemoryPostCursor.updateMany({
      where: { postId, lastExtractedSortPath: expectedSortPath },
      data: cursorData(next, extractedAt),
    }),
  });
});

export interface RewindConversationCursorOptions {
  readonly beforeSortPath: string;
  readonly conversationId: string;
}

export const rewindConversationCursor = Effect.fn("agentMemory.cursors.rewindConversation")(
  function* ({ beforeSortPath, conversationId }: RewindConversationCursorOptions) {
    const db = yield* PrismaService;

    const previous = yield* db.memberAgentConversationEvent
      .findFirst({
        where: { conversationId, parentId: null, sortPath: { lt: beforeSortPath } },
        orderBy: { sortPath: "desc" },
        select: { id: true, sortPath: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    return yield* Option.match(previous, {
      onNone: () =>
        db.agentMemoryConversationCursor
          .deleteMany({ where: { conversationId } })
          .pipe(Effect.map(({ count }) => count > 0)),
      onSome: (event) =>
        db.agentMemoryConversationCursor
          .updateMany({
            where: { conversationId, lastExtractedSortPath: { gte: beforeSortPath } },
            data: {
              lastExtractedEventId: event.id,
              lastExtractedSortPath: event.sortPath,
              lastWindowHash: null,
            },
          })
          .pipe(Effect.map(({ count }) => count > 0)),
    });
  },
);
