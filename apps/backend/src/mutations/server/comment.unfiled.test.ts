import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { CircleChatUnavailableError } from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Cause, Effect, Exit, Option, Schema } from "effect";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { commentServerMutators } from "#mutations/server/comment";
import { evidenceKeys, purgedEvidence } from "#mutations/server/stories/testFixtures";

const sendUnfiled = Effect.fn("test.sendUnfiled")(function* (text: string) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatServerMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(text),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

describe("[zero.server] comment.edit on an unfiled chat message", () => {
  it.effect(
    "edits in place, keeps it unfiled and syncs search without memory work",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const id = yield* sendUnfiled("Shall we ship on Friday?");
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({ where: { messageId: id } });

        yield* runMutator(commentServerMutators.edit, {
          args: { id, content: textDocument("Shall we ship on Monday?") },
          ctx: BRUNO_CTX,
        });

        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id },
        });
        const jobs = yield* bgJobs.getScheduledJobs;

        expect(message).toMatchObject({
          postId: null,
          teamId: ALL_HANDS_TEAM_ID,
          filing: "pending",
          content: textDocument("Shall we ship on Monday?"),
        });
        expect(message.editedAt).not.toBeNull();
        expect(
          yield* db.circleStreamEntry.findUniqueOrThrow({ where: { messageId: id } }),
        ).toMatchObject({ id: entry.id });
        expect(jobs).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              jobId: "sync-comment-to-meilisearch",
              payload: { commentId: id },
            }),
          ]),
        );
        expect(jobs.some((job) => job.jobId === "extract-post-memories")).toBe(false);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "schedules a quiet hint once an edit turns it into a question",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        const id = yield* sendUnfiled("Morning all");

        expect(
          (yield* bgJobs.getScheduledJobs).filter((job) => job.jobId === "answer-reply-question"),
        ).toEqual([]);

        yield* runMutator(commentServerMutators.edit, {
          args: { id, content: textDocument("How long is the digest window now?") },
          ctx: BRUNO_CTX,
        });

        expect(
          (yield* bgJobs.getScheduledJobs).filter((job) => job.jobId === "answer-reply-question"),
        ).toEqual([
          expect.objectContaining({
            payload: { replyId: id },
            idempotencyKey: expect.stringMatching(`^reply-hint-${id}-\\d+$`),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses to edit while the circle is posts-only",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const id = yield* sendUnfiled("Shall we ship on Friday?");

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "posts" } });

        const result = yield* runMutator(commentServerMutators.edit, {
          args: { id, content: textDocument("Shall we ship on Monday?") },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const reason = Exit.match(result, {
          onSuccess: () => Option.none(),
          onFailure: (cause) =>
            Cause.failureOption(cause).pipe(
              Option.filter(Schema.is(CircleChatUnavailableError)),
              Option.map((error) => error.reason),
            ),
        });

        expect(Option.getOrNull(reason)).toBe("posts");
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } }),
        ).toMatchObject({ content: textDocument("Shall we ship on Friday?"), editedAt: null });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] comment.delete on an unfiled chat message", () => {
  it.effect(
    "deletes the message and its entry, moves the stream head back and removes its search document",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        const kept = yield* sendUnfiled("Morning all");
        const removed = yield* sendUnfiled("Typo, ignore me");
        const keptEntry = yield* db.circleStreamEntry.findUniqueOrThrow({
          where: { messageId: kept },
        });
        const removedEntry = yield* db.circleStreamEntry.findUniqueOrThrow({
          where: { messageId: removed },
        });

        expect(
          teamHead(
            yield* db.team.findUniqueOrThrow({
              where: { id: ALL_HANDS_TEAM_ID },
              select: teamHeadSelect,
            }),
          ).latestStreamEntryId,
        ).toBe(removedEntry.id);

        yield* runMutator(commentServerMutators.delete, { args: { id: removed }, ctx: BRUNO_CTX });

        const team = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );
        const jobs = yield* bgJobs.getScheduledJobs;
        const events = yield* posthog.getCapturedEvents;

        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: removed } }),
        ).toBeNull();
        expect(
          yield* db.circleStreamEntry.findUnique({ where: { messageId: removed } }),
        ).toBeNull();
        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: kept } }),
        ).not.toBeNull();
        expect(team.latestStreamEntryId).toBe(keptEntry.id);
        expect(jobs).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              jobId: "remove-comment-subtree-artifacts",
              payload: { commentIds: [removed] },
            }),
          ]),
        );
        expect(events).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "circle_chat_message_deleted",
              properties: expect.objectContaining({ message_id: removed, deleted_by: "author" }),
            }),
          ]),
        );
        expect(events.some(({ event }) => event === "message_board_post_comment_deleted")).toBe(
          false,
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "retracts a small-talk memory whose only source was the deleted message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const memoryId = createId();
        const id = yield* sendUnfiled("Happy Friday, everyone");

        yield* db.agentMemory.create({
          data: {
            id: memoryId,
            organizationId: REINTERSECT_ORG_ID,
            scopeKind: "workspace",
            scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
            kind: "knowledge",
            text: "The team says happy Friday every week.",
            contentHash: `unfiled-only-source-${memoryId}`,
            provenance: {
              create: {
                sourceKind: "reply",
                sourceKey: `reply:${id}`,
                replyId: id,
                observedAt: new Date(),
              },
            },
          },
        });

        yield* runMutator(commentServerMutators.delete, { args: { id }, ctx: BRUNO_CTX });

        const jobs = yield* bgJobs.getScheduledJobs;

        expect(jobs.filter((job) => job.jobId === "retract-memories")).toEqual([
          expect.objectContaining({
            payload: { organizationId: REINTERSECT_ORG_ID, memoryIds: [memoryId] },
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "lets the author delete an unfiled message after the circle goes posts-only",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const id = yield* sendUnfiled("Typo, ignore me");

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "posts" } });
        yield* runMutator(commentServerMutators.delete, { args: { id }, ctx: BRUNO_CTX });

        expect(yield* db.teamMessageBoardPostComment.findUnique({ where: { id } })).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] comment.delete story evidence purge on an unfiled chat message", () => {
  it.effect(
    "queues a purge for the deleted message only, after the delete commits",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const kept = yield* sendUnfiled("Morning all");
        const removed = yield* sendUnfiled("Typo, ignore me");

        yield* runMutator(commentServerMutators.delete, { args: { id: removed }, ctx: BRUNO_CTX });

        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: kept } }),
        ).not.toBeNull();
        expect(yield* purgedEvidence).toStrictEqual(evidenceKeys([["chatMessage", removed]]));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
