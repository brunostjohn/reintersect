import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { buildPostMemorySource, loadPostMemoryWindow, POST_SELECT } from "#memory/postSource";
import { memoryWindowHash } from "#memory/watermark";

const FIRST_RUN_POST_ID = "memory-post-source-first";
const SECOND_RUN_POST_ID = "memory-post-source-second";
const SECRET_POST_ID = "memory-post-source-secret";
const EDITED_REPLY_POST_ID = "memory-post-source-edited-reply";
const EDITED_BODY_POST_ID = "memory-post-source-edited-body";
const SETTLED_POST_ID = "memory-post-source-settled";
const CURRENT_DATE = "2026-09-14";
const WRITTEN_AT = new Date("2026-09-13T09:00:00.000Z");
const EXTRACTED_AT = new Date("2026-09-14T09:00:00.000Z");
const EDITED_AT = new Date("2026-09-14T10:00:00.000Z");

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer)),
);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface SeedReply {
  readonly authorId: string;
  readonly sortPath: string;
  readonly text: string;
}

const seedPost = Effect.fn("test.seedPost")(function* (options: {
  readonly postId: string;
  readonly replies: ReadonlyArray<SeedReply>;
}) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: options.postId,
      authorId: BRUNO_MEMBER_ID,
      content: doc("We ship the search rewrite on the last Thursday of September."),
      createdAt: WRITTEN_AT,
      teamId: ALL_HANDS_TEAM_ID,
      title: doc("Search rewrite ship date"),
      updatedAt: WRITTEN_AT,
    },
  });

  yield* Effect.forEach(
    options.replies,
    (reply) =>
      Effect.gen(function* () {
        const commentId = `${options.postId}-comment-${reply.sortPath}`;

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: commentId,
            authorId: reply.authorId,
            content: doc(reply.text),
            createdAt: WRITTEN_AT,
            postId: options.postId,
            updatedAt: WRITTEN_AT,
          },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: `${options.postId}-event-${reply.sortPath}`,
            replyId: commentId,
            rootPostId: options.postId,
            sortPath: reply.sortPath,
          },
        });
      }),
    { concurrency: 1, discard: true },
  );

  return yield* db.teamMessageBoardPost.findUniqueOrThrow({
    where: { id: options.postId },
    select: POST_SELECT,
  });
});

describe("buildPostMemorySource", () => {
  it.effect(
    "never reads a replier's member profile or memories into the post source",
    () =>
      Effect.gen(function* () {
        const agentMemory = yield* AgentMemory;
        const post = yield* seedPost({
          postId: "memory-post-source-profiles",
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
          ],
        });

        yield* agentMemory.profile.put({
          factsRevision: 1,
          model: null,
          promptVersion: "test",
          scope: { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: FABIA_MEMBER_ID },
          summary: "Fabia is interviewing at Stripe next week.",
          summaryKind: "fallback",
        });

        const window = yield* loadPostMemoryWindow("memory-post-source-profiles");
        const built = yield* buildPostMemorySource({
          currentDate: CURRENT_DATE,
          events: window.events,
          includePost: window.includePost,
          post,
        });

        expect(built.source.peopleProfiles).toEqual([]);
        expect(built.scopes).toContainEqual({
          kind: "member",
          organizationId: REINTERSECT_ORG_ID,
          memberId: FABIA_MEMBER_ID,
        });
        expect(built.source.existingMemories.some((memory) => memory.scope.kind === "member")).toBe(
          false,
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "renders the post itself and every reply on the first run",
    () =>
      Effect.gen(function* () {
        const post = yield* seedPost({
          postId: FIRST_RUN_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
          ],
        });
        const window = yield* loadPostMemoryWindow(FIRST_RUN_POST_ID);
        const built = yield* buildPostMemorySource({
          currentDate: CURRENT_DATE,
          events: window.events,
          includePost: window.includePost,
          post,
        });

        expect(window.includePost).toBe(true);
        expect(window.expectedSortPath).toBeNull();
        expect(built.source.mode).toEqual({
          personalExtraction: false,
          sourceKind: "circle_conversation",
        });
        expect(built.source.newMessages.map(({ handle }) => handle)).toEqual(["s1", "s2"]);
        expect(built.source.newMessages[0]?.text).toContain("Search rewrite ship date");
        expect(built.source.newMessages[0]).toMatchObject({ role: "person", context: false });
        expect(built.source.newMessages[1]?.text).toContain("QA needs two days");
        expect(built.source.priorMessages).toEqual([]);
        expect(built.source.repositories).toEqual([]);
        expect(built.source.identities.messageIds).toEqual([
          {
            handle: "s1",
            kind: "post",
            postId: FIRST_RUN_POST_ID,
            authorMemberId: BRUNO_MEMBER_ID,
          },
          {
            handle: "s2",
            kind: "reply",
            postId: FIRST_RUN_POST_ID,
            replyId: `${FIRST_RUN_POST_ID}-comment-a1`,
            authorMemberId: FABIA_MEMBER_ID,
          },
        ]);
        expect(built.source.circles).toEqual([
          {
            handle: "c1",
            name: "All Hands",
            isPrimary: true,
            profile: expect.stringContaining("All Hands runs the launch"),
          },
        ]);
        expect(built.source.people.map(({ handle, isOwner }) => ({ handle, isOwner }))).toEqual([
          { handle: "m1", isOwner: true },
          { handle: "m2", isOwner: false },
        ]);
        expect(built.scopes).toEqual([
          { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID },
          { kind: "workspace", organizationId: REINTERSECT_ORG_ID },
          { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: BRUNO_MEMBER_ID },
          { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: FABIA_MEMBER_ID },
        ]);
        expect(built.advanceTo).toEqual({
          eventId: `${FIRST_RUN_POST_ID}-event-a1`,
          sortPath: "a1",
        });
        expect(built.truncated).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "scrubs a secret out of a reply before the model reads it",
    () =>
      Effect.gen(function* () {
        const post = yield* seedPost({
          postId: SECRET_POST_ID,
          replies: [
            {
              authorId: FABIA_MEMBER_ID,
              sortPath: "a1",
              text: "Staging points at postgres://app:S3cr3tP4ss@db.internal:5432/staging for now.",
            },
          ],
        });
        const window = yield* loadPostMemoryWindow(SECRET_POST_ID);
        const built = yield* buildPostMemorySource({
          currentDate: CURRENT_DATE,
          events: window.events,
          includePost: window.includePost,
          post,
        });
        const reply = built.source.newMessages[1]?.text ?? "";

        expect(reply).not.toContain("S3cr3tP4ss");
        expect(reply).toContain("postgres://[value omitted]@");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the post as context and extracts only new replies afterwards",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* seedPost({
          postId: SECOND_RUN_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
            {
              authorId: BRUNO_MEMBER_ID,
              sortPath: "a2",
              text: "Then we cut the branch on Monday.",
            },
          ],
        });

        yield* db.agentMemoryPostCursor.create({
          data: {
            postId: SECOND_RUN_POST_ID,
            lastExtractedEventId: `${SECOND_RUN_POST_ID}-event-a1`,
            lastExtractedSortPath: "a1",
            lastWindowHash: "stale-hash",
          },
        });

        const window = yield* loadPostMemoryWindow(SECOND_RUN_POST_ID);
        const built = yield* buildPostMemorySource({
          currentDate: CURRENT_DATE,
          events: window.events,
          includePost: window.includePost,
          post,
        });

        expect(window.includePost).toBe(false);
        expect(window.expectedSortPath).toBe("a1");
        expect(window.unchanged).toBe(false);
        expect(built.source.newMessages).toHaveLength(1);
        expect(built.source.newMessages[0]?.text).toContain("cut the branch on Monday");
        expect(built.source.priorMessages.map(({ handle }) => handle)).toEqual(["p1"]);
        expect(built.source.priorMessages[0]?.text).toContain("Search rewrite ship date");
        expect(built.source.identities.messageIds).toEqual([
          {
            handle: "s1",
            kind: "reply",
            postId: SECOND_RUN_POST_ID,
            replyId: `${SECOND_RUN_POST_ID}-comment-a2`,
            authorMemberId: BRUNO_MEMBER_ID,
          },
        ]);
        expect(built.advanceTo).toEqual({
          eventId: `${SECOND_RUN_POST_ID}-event-a2`,
          sortPath: "a2",
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("loadPostMemoryWindow", () => {
  it.effect(
    "re-reads a reply that was edited after the cursor passed it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedPost({
          postId: EDITED_REPLY_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
            {
              authorId: BRUNO_MEMBER_ID,
              sortPath: "a2",
              text: "Then we cut the branch on Monday.",
            },
          ],
        });
        yield* db.agentMemoryPostCursor.create({
          data: {
            postId: EDITED_REPLY_POST_ID,
            lastExtractedAt: EXTRACTED_AT,
            lastExtractedEventId: `${EDITED_REPLY_POST_ID}-event-a2`,
            lastExtractedSortPath: "a2",
            lastWindowHash: memoryWindowHash([{ id: `${EDITED_REPLY_POST_ID}-event-a2` }]),
          },
        });
        yield* db.teamMessageBoardPostComment.update({
          where: { id: `${EDITED_REPLY_POST_ID}-comment-a2` },
          data: { content: doc("Then we cut the branch on Tuesday."), updatedAt: EDITED_AT },
        });

        const window = yield* loadPostMemoryWindow(EDITED_REPLY_POST_ID);

        expect(window.events.map(({ sortPath }) => sortPath)).toEqual(["a2"]);
        expect(window.windowHash).toBe(
          memoryWindowHash([{ id: `${EDITED_REPLY_POST_ID}-event-a2` }]),
        );
        expect(window.includePost).toBe(false);
        expect(window.expectedSortPath).toBe("a2");
        expect(window.unchanged).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "re-reads the post itself after its body was edited",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* seedPost({
          postId: EDITED_BODY_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
          ],
        });

        yield* db.agentMemoryPostCursor.create({
          data: {
            postId: EDITED_BODY_POST_ID,
            lastExtractedAt: EXTRACTED_AT,
            lastExtractedEventId: `${EDITED_BODY_POST_ID}-event-a1`,
            lastExtractedSortPath: "a1",
            lastWindowHash: memoryWindowHash([
              { id: EDITED_BODY_POST_ID },
              { id: `${EDITED_BODY_POST_ID}-event-a1` },
            ]),
          },
        });

        const edited = yield* db.teamMessageBoardPost.update({
          where: { id: EDITED_BODY_POST_ID },
          data: { content: doc("We ship the search rewrite in October."), updatedAt: EDITED_AT },
          select: POST_SELECT,
        });
        const window = yield* loadPostMemoryWindow(EDITED_BODY_POST_ID);
        const built = yield* buildPostMemorySource({
          currentDate: CURRENT_DATE,
          events: window.events,
          includePost: window.includePost,
          post: edited,
        });

        expect(post.content).not.toEqual(edited.content);
        expect(window.includePost).toBe(true);
        expect(window.events.map(({ sortPath }) => sortPath)).toEqual(["a1"]);
        expect(window.expectedSortPath).toBe("a1");
        expect(window.unchanged).toBe(false);
        expect(built.source.newMessages[0]?.text).toContain("search rewrite in October");
        expect(built.source.priorMessages).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "short circuits an untouched window that hashes to what was last extracted",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedPost({
          postId: SETTLED_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
            {
              authorId: BRUNO_MEMBER_ID,
              sortPath: "a2",
              text: "Then we cut the branch on Monday.",
            },
          ],
        });
        yield* db.agentMemoryPostCursor.create({
          data: {
            postId: SETTLED_POST_ID,
            lastExtractedAt: EXTRACTED_AT,
            lastExtractedEventId: `${SETTLED_POST_ID}-event-a1`,
            lastExtractedSortPath: "a1",
            lastWindowHash: memoryWindowHash([{ id: `${SETTLED_POST_ID}-event-a2` }]),
          },
        });

        const window = yield* loadPostMemoryWindow(SETTLED_POST_ID);

        expect(window.events.map(({ sortPath }) => sortPath)).toEqual(["a2"]);
        expect(window.includePost).toBe(false);
        expect(window.unchanged).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
