import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect } from "effect";
import { FABIA_CTX, runMutator } from "#__test__/index";
import { BlocksTestLayer, seedBlocksApp } from "#apps/blocks/testFixtures";
import { commentServerMutators } from "#mutations/server/comment";
import { postServerMutators } from "#mutations/server/post";

const EVENT_JOB = "emit-app-conversation-events";

const createPost = Effect.gen(function* () {
  const id = `events-test-${createId().slice(0, 8)}`;
  const now = Date.now();

  yield* runMutator(postServerMutators.create, {
    args: {
      id,
      title: textDocument("Launch plan"),
      content: textDocument("Ship on Thursday"),
      teamSlug: "all-hands",
      createdAt: now,
      eventId: createUlid(now),
    },
    ctx: FABIA_CTX,
  });

  return id;
});

const createReply = Effect.fn("test.appEvents.createReply")(function* (postId: string) {
  const id = createId();
  const now = Date.now();

  yield* runMutator(commentServerMutators.create, {
    args: {
      id,
      postId,
      content: textDocument("Load test passed"),
      createdAt: now,
      eventId: createUlid(now),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    },
    ctx: FABIA_CTX,
  });

  return id;
});

const eventJobs = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
  Effect.map(Array.filter(({ jobId }) => jobId === EVENT_JOB)),
);

describe("scheduleAppConversationEvents", () => {
  it.effect("stays quiet for workspaces without live installs", () =>
    Effect.gen(function* () {
      yield* createPost;

      expect(yield* eventJobs).toEqual([]);
    }).pipe(Effect.provide(BlocksTestLayer)),
  );

  it.effect("schedules one keyed job per created post and reply once an app is installed", () =>
    Effect.gen(function* () {
      yield* seedBlocksApp();

      const postId = yield* createPost;
      const replyId = yield* createReply(postId);

      expect(yield* eventJobs).toMatchObject([
        { payload: { kind: "post", id: postId }, idempotencyKey: `post-${postId}` },
        { payload: { kind: "reply", id: replyId }, idempotencyKey: `reply-${replyId}` },
      ]);
    }).pipe(Effect.provide(BlocksTestLayer)),
  );
});
