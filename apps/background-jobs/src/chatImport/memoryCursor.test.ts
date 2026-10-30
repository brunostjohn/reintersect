import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  emptyContent,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import {
  advanceImportedPostMemoryCursor,
  advanceImportedPostMemoryCursors,
} from "#chatImport/memoryCursor";
import { queueChatImportMemory } from "#chatImport/memoryTrack";
import { loadPostMemoryWindow } from "#memory/postMemoryWindow";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const IMPORT_ID = "chat-import-memory-cursor";
const CONVERSATION_ID = "memory-cursor-conversation";
const AHEAD_ID = "memory-cursor-ahead";
const BEHIND_ID = "memory-cursor-behind";
const PROMOTED_ID = "memory-cursor-promoted";
const WRITTEN_AT = new Date("2026-08-01T10:00:00.000Z");
const LIVE_EXTRACTED_AT = new Date("2026-10-01T10:00:00.000Z");

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer, MemorySchedulingNoop),
  ),
);

const seedImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      historyMode: "chat",
      status: "completed",
      messagesStatus: "completed",
    },
  });
});

const seedConversation = Effect.fn("test.seedConversation")(function* (postId: string) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      authorId: BRUNO_MEMBER_ID,
      content: emptyContent,
      teamId: ALL_HANDS_TEAM_ID,
      title: emptyContent,
      createdAt: WRITTEN_AT,
      updatedAt: WRITTEN_AT,
    },
  });
});

interface SeedReplyOptions {
  readonly postId: string;
  readonly sortPath: string;
}

const commentIdOf = ({ postId, sortPath }: SeedReplyOptions) => `${postId}-comment-${sortPath}`;

const seedLiveReply = Effect.fn("test.seedLiveReply")(function* (options: SeedReplyOptions) {
  const db = yield* PrismaService;

  const commentId = commentIdOf(options);

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: commentId,
      authorId: BRUNO_MEMBER_ID,
      content: textDocument(`Reply ${options.sortPath}`),
      postId: options.postId,
      teamId: ALL_HANDS_TEAM_ID,
      createdAt: WRITTEN_AT,
      updatedAt: WRITTEN_AT,
    },
  });
  yield* db.teamMessageBoardPostEvent.create({
    data: {
      id: `${options.postId}-event-${options.sortPath}`,
      replyId: commentId,
      rootPostId: options.postId,
      sortPath: options.sortPath,
    },
  });
});

const seedImportedReply = Effect.fn("test.seedImportedReply")(function* (
  options: SeedReplyOptions,
) {
  const db = yield* PrismaService;

  const commentId = commentIdOf(options);

  yield* seedLiveReply(options);
  yield* db.circleStreamEntry.create({
    data: {
      id: `${options.postId}-entry-${options.sortPath}`,
      teamId: ALL_HANDS_TEAM_ID,
      kind: "message",
      messageId: commentId,
      createdAt: WRITTEN_AT,
    },
  });
  yield* db.chatArchiveMessage.create({
    data: {
      id: `${options.postId}-archive-${options.sortPath}`,
      organizationId: REINTERSECT_ORG_ID,
      importId: IMPORT_ID,
      provider: "slack",
      teamId: ALL_HANDS_TEAM_ID,
      sourceChannelId: "C_ENG",
      sourceChannelName: "eng",
      sourceMessageId: `${options.postId}-${options.sortPath}`,
      kind: "message",
      plainText: `Reply ${options.sortPath}`,
      commentId,
      materializedAt: WRITTEN_AT,
      createdAt: WRITTEN_AT,
    },
  });
});

const seedPromotedThread = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedConversation(PROMOTED_ID);
  yield* db.chatArchiveMessage.create({
    data: {
      id: `${PROMOTED_ID}-archive-parent`,
      organizationId: REINTERSECT_ORG_ID,
      importId: IMPORT_ID,
      provider: "slack",
      teamId: ALL_HANDS_TEAM_ID,
      sourceChannelId: "C_ENG",
      sourceChannelName: "eng",
      sourceMessageId: `${PROMOTED_ID}-parent`,
      kind: "threadParent",
      plainText: "The thread this conversation was promoted from",
      postId: PROMOTED_ID,
      promotedAt: WRITTEN_AT,
      materializedAt: WRITTEN_AT,
      createdAt: WRITTEN_AT,
    },
  });
  yield* seedImportedReply({ postId: PROMOTED_ID, sortPath: "a1" });
});

const eventSortPaths = (postId: string) =>
  Effect.map(loadPostMemoryWindow(postId), ({ events, includePost }) => ({
    includePost,
    sortPaths: Array.map(events, ({ sortPath }) => sortPath),
  }));

describe("advanceImportedPostMemoryCursors", () => {
  it.effect(
    "moves an imported conversation's cursor past its newest imported reply, so live extraction reads only what came after",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedImport;
        yield* seedConversation(CONVERSATION_ID);
        yield* seedImportedReply({ postId: CONVERSATION_ID, sortPath: "a1" });
        yield* seedImportedReply({ postId: CONVERSATION_ID, sortPath: "a2" });
        yield* seedPromotedThread;

        expect(yield* eventSortPaths(CONVERSATION_ID)).toEqual({
          includePost: true,
          sortPaths: ["a1", "a2"],
        });
        expect(yield* advanceImportedPostMemoryCursors(IMPORT_ID)).toBe(1);
        expect(
          yield* db.agentMemoryPostCursor.findUnique({
            where: { postId: CONVERSATION_ID },
            select: {
              lastExtractedEventId: true,
              lastExtractedSortPath: true,
              lastExtractedAt: true,
              lastWindowHash: true,
            },
          }),
        ).toEqual({
          lastExtractedEventId: `${CONVERSATION_ID}-event-a2`,
          lastExtractedSortPath: "a2",
          lastExtractedAt: null,
          lastWindowHash: null,
        });
        expect(yield* eventSortPaths(CONVERSATION_ID)).toEqual({
          includePost: false,
          sortPaths: [],
        });

        yield* seedLiveReply({ postId: CONVERSATION_ID, sortPath: "b1" });

        expect(yield* eventSortPaths(CONVERSATION_ID)).toEqual({
          includePost: false,
          sortPaths: ["b1"],
        });
        expect(
          yield* db.agentMemoryPostCursor.findUnique({ where: { postId: PROMOTED_ID } }),
        ).toBeNull();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never moves a cursor backwards, catches up one that is behind, and changes nothing on a rerun",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedImport;
        yield* seedConversation(AHEAD_ID);
        yield* seedImportedReply({ postId: AHEAD_ID, sortPath: "a1" });
        yield* seedConversation(BEHIND_ID);
        yield* seedImportedReply({ postId: BEHIND_ID, sortPath: "a1" });
        yield* seedImportedReply({ postId: BEHIND_ID, sortPath: "a3" });
        yield* db.agentMemoryPostCursor.createMany({
          data: [
            {
              postId: AHEAD_ID,
              lastExtractedAt: LIVE_EXTRACTED_AT,
              lastExtractedEventId: `${AHEAD_ID}-event-z9`,
              lastExtractedSortPath: "z9",
              lastWindowHash: "ahead-window",
            },
            {
              postId: BEHIND_ID,
              lastExtractedAt: LIVE_EXTRACTED_AT,
              lastExtractedEventId: `${BEHIND_ID}-event-a1`,
              lastExtractedSortPath: "a1",
              lastWindowHash: "behind-window",
            },
          ],
        });

        expect(yield* advanceImportedPostMemoryCursors(IMPORT_ID)).toBe(1);
        expect(yield* advanceImportedPostMemoryCursors(IMPORT_ID)).toBe(0);

        const cursors = yield* db.agentMemoryPostCursor.findMany({
          where: { postId: { in: [AHEAD_ID, BEHIND_ID] } },
          orderBy: { postId: "asc" },
          select: {
            postId: true,
            lastExtractedEventId: true,
            lastExtractedSortPath: true,
            lastExtractedAt: true,
            lastWindowHash: true,
          },
        });

        expect(cursors).toEqual([
          {
            postId: AHEAD_ID,
            lastExtractedEventId: `${AHEAD_ID}-event-z9`,
            lastExtractedSortPath: "z9",
            lastExtractedAt: LIVE_EXTRACTED_AT,
            lastWindowHash: "ahead-window",
          },
          {
            postId: BEHIND_ID,
            lastExtractedEventId: `${BEHIND_ID}-event-a3`,
            lastExtractedSortPath: "a3",
            lastExtractedAt: null,
            lastWindowHash: null,
          },
        ]);
        expect(yield* eventSortPaths(BEHIND_ID)).toEqual({ includePost: false, sortPaths: [] });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "fences off imported conversations when chat materialization queues the memory track",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedImport;
        yield* seedConversation(CONVERSATION_ID);
        yield* seedImportedReply({ postId: CONVERSATION_ID, sortPath: "a1" });

        const chatImport = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

        yield* queueChatImportMemory(chatImport);

        expect(
          yield* db.agentMemoryPostCursor.findUnique({
            where: { postId: CONVERSATION_ID },
            select: { lastExtractedSortPath: true },
          }),
        ).toEqual({ lastExtractedSortPath: "a1" });
        expect(
          yield* db.chatImport.findUniqueOrThrow({
            where: { id: IMPORT_ID },
            select: { memoryStatus: true },
          }),
        ).toEqual({ memoryStatus: "queued" });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "moves one conversation's cursor on its own, never backwards, and leaves the rest of the import alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedImport;
        yield* seedConversation(CONVERSATION_ID);
        yield* seedImportedReply({ postId: CONVERSATION_ID, sortPath: "a1" });
        yield* seedImportedReply({ postId: CONVERSATION_ID, sortPath: "a2" });
        yield* seedConversation(BEHIND_ID);
        yield* seedImportedReply({ postId: BEHIND_ID, sortPath: "a1" });
        yield* seedPromotedThread;

        expect(yield* advanceImportedPostMemoryCursor(CONVERSATION_ID)).toBe(1);
        expect(yield* advanceImportedPostMemoryCursor(CONVERSATION_ID)).toBe(0);
        expect(yield* advanceImportedPostMemoryCursor(PROMOTED_ID)).toBe(0);
        expect(
          yield* db.agentMemoryPostCursor.findMany({
            where: { postId: { in: [CONVERSATION_ID, BEHIND_ID, PROMOTED_ID] } },
            select: { postId: true, lastExtractedSortPath: true },
          }),
        ).toEqual([{ postId: CONVERSATION_ID, lastExtractedSortPath: "a2" }]);

        yield* db.agentMemoryPostCursor.update({
          where: { postId: CONVERSATION_ID },
          data: {
            lastExtractedSortPath: "z9",
            lastExtractedEventId: `${CONVERSATION_ID}-event-z9`,
          },
        });

        expect(yield* advanceImportedPostMemoryCursor(CONVERSATION_ID)).toBe(0);
        expect(
          yield* db.agentMemoryPostCursor.findUniqueOrThrow({
            where: { postId: CONVERSATION_ID },
            select: { lastExtractedSortPath: true },
          }),
        ).toEqual({ lastExtractedSortPath: "z9" });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
