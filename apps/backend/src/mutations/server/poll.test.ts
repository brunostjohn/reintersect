import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { NotificationKeys } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { documentNode, makePollNode, textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Exit } from "effect";
import {
  BRUNO_CTX,
  createServerTestLayer,
  FABIA_CTX,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";
import { pollServerMutators } from "#mutations/server/poll";
import { postServerMutators } from "#mutations/server/post";

const publishPoll = Effect.fn("test.publishPoll")(function* () {
  const pollId = createId();
  const replyId = createId();
  const postId = `poll-test-${createId().slice(0, 8)}`;
  const optionIds = [createId(), createId()];
  const now = Date.now();

  yield* runMutator(postServerMutators.create, {
    args: {
      id: postId,
      title: textDocument("Poll test"),
      content: textDocument("Choose a day"),
      teamSlug: "all-hands",
      createdAt: now,
      eventId: createUlid(now),
    },
    ctx: BRUNO_CTX,
  });
  yield* runMutator(commentServerMutators.create, {
    args: {
      id: replyId,
      postId,
      eventId: createUlid(now),
      createdAt: now,
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
      content: documentNode([
        makePollNode({
          id: pollId,
          question: "Which day?",
          options: optionIds.map((id, index) => ({
            id,
            label: index === 0 ? "Monday" : "Tuesday",
          })),
          allowMultiple: false,
          closesAt: null,
          published: false,
        }),
      ]),
    },
    ctx: BRUNO_CTX,
  });

  return { pollId, postId, replyId, optionIds };
});

describe("poll committed outcomes", () => {
  it.effect(
    "captures changed responses once, schedules closure, and cleans up a removed poll",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;
        const jobs = yield* BackgroundJobsTest;

        const { pollId, postId, replyId, optionIds } = yield* publishPoll();
        const response = { args: { pollId, optionIds: optionIds.slice(0, 1) }, ctx: FABIA_CTX };
        yield* runMutator(pollServerMutators.setResponse, response);
        yield* runMutator(pollServerMutators.setResponse, response);
        yield* runMutator(pollServerMutators.close, { args: { pollId }, ctx: BRUNO_CTX });
        yield* runMutator(pollServerMutators.close, { args: { pollId }, ctx: BRUNO_CTX });

        const events = (yield* posthog.getCapturedEvents).filter(({ event }) =>
          event.startsWith("poll_"),
        );
        expect(events.map(({ event }) => event)).toEqual([
          "poll_created",
          "poll_response_changed",
          "poll_closed",
        ]);
        expect(events[0]?.properties).toMatchObject({
          poll_id: pollId,
          conversation_id: postId,
          reply_id: replyId,
          option_count: 2,
          allow_multiple: false,
        });
        expect(events[1]).toMatchObject({
          distinctId: FABIA_CTX.userId,
          properties: { selected_count: 1, previous_selected_count: 0 },
        });
        expect(events[2]?.properties).toMatchObject({
          reason: "manual",
          respondent_count: 1,
          closure_version: 1,
        });
        expect(
          events.every(({ properties }) => !JSON.stringify(properties).includes("Which day?")),
        ).toBe(true);
        expect(yield* jobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({ jobId: "process-poll-closures", payload: { pollId } }),
        );

        const reopen = { args: { pollId, closesAt: null }, ctx: BRUNO_CTX };
        yield* runMutator(pollServerMutators.reopen, reopen);
        yield* runMutator(pollServerMutators.reopen, reopen);
        const deadline = { args: { pollId, closesAt: 4_000_000_000_000 }, ctx: BRUNO_CTX };
        yield* runMutator(pollServerMutators.setDeadline, deadline);
        yield* runMutator(pollServerMutators.setDeadline, deadline);
        const management = (yield* posthog.getCapturedEvents).filter(({ event }) =>
          ["poll_reopened", "poll_deadline_changed"].includes(event),
        );
        expect(management.map(({ event }) => event)).toEqual([
          "poll_reopened",
          "poll_deadline_changed",
        ]);
        expect(management[0]?.properties).toMatchObject({ poll_id: pollId, has_deadline: false });
        expect(management[1]?.properties).toMatchObject({ poll_id: pollId, has_deadline: true });

        yield* runMutator(commentServerMutators.edit, {
          args: { id: replyId, content: textDocument("Done"), confirmedRemovedPollIds: [pollId] },
          ctx: BRUNO_CTX,
        });
        expect(yield* db.poll.count({ where: { id: pollId } })).toBe(0);
        expect(yield* jobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "remove-notifications",
            payload: { deleteKey: NotificationKeys.poll(pollId) },
          }),
        );
      }).pipe(
        Effect.provide(createServerTestLayer({ seed: true })),
        Effect.withConfigProvider(MockConfigProvider),
      ),
  );

  it.effect(
    "does not capture rejected votes and keeps committed responses when analytics fails",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const { pollId, optionIds } = yield* publishPoll();
        const rejected = yield* runMutator(pollServerMutators.setResponse, {
          args: { pollId, optionIds },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);
        expect(Exit.isFailure(rejected)).toBe(true);
        expect(
          (yield* posthog.getCapturedEvents).filter(
            ({ event }) => event === "poll_response_changed",
          ),
        ).toEqual([]);

        yield* posthog.failCaptures;
        yield* runMutator(pollServerMutators.setResponse, {
          args: { pollId, optionIds: optionIds.slice(0, 1) },
          ctx: FABIA_CTX,
        });
        expect(yield* db.pollVote.count({ where: { pollId, memberId: FABIA_CTX.memberId } })).toBe(
          1,
        );
      }).pipe(
        Effect.provide(createServerTestLayer({ seed: true })),
        Effect.withConfigProvider(MockConfigProvider),
      ),
  );
});
