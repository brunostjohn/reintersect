import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { documentNode, makePollNode, textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Equal, Exit, Record } from "effect";
import {
  BRUNO_CTX,
  createServerTestLayer,
  FABIA_CTX,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { pollServerMutators } from "#mutations/server/poll";
import { postServerMutators } from "#mutations/server/post";

const FUTURE_DEADLINE = 4_000_000_000_000;

const READ_ONLY = Exit.fail(new ConnectCircleReadOnlyError());

const disconnectAllHandsPeer = Effect.fn("test.disconnectAllHandsPeer")(function* () {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      secret: { create: { linkNonce: createId() } },
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "peer",
            status: "disconnected",
            teamId: ALL_HANDS_TEAM_ID,
            displayName: "Acme",
          },
        ],
      },
    },
  });
});

const publishPoll = Effect.fn("test.publishPoll")(function* () {
  const pollId = createId();
  const optionIds = [createId(), createId()];
  const now = Date.now();

  yield* runMutator(postServerMutators.create, {
    args: {
      id: `poll-test-${createId().slice(0, 8)}`,
      title: textDocument("Poll test"),
      content: documentNode([
        makePollNode({
          id: pollId,
          question: "Which day?",
          options: optionIds.map((id, index) => ({ id, label: `Day ${index + 1}` })),
          allowMultiple: false,
          closesAt: null,
          published: false,
        }),
      ]),
      teamSlug: "all-hands",
      createdAt: now,
      eventId: createUlid(now),
    },
    ctx: BRUNO_CTX,
  });

  return { pollId, optionIds };
});

describe("[zero.server] poll writes in a disconnected peer circle", () => {
  it.effect("refuses every poll write without deferring side effects", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;
      const jobs = yield* BackgroundJobsTest;

      const { pollId, optionIds } = yield* publishPoll();

      yield* disconnectAllHandsPeer();

      const eventsBefore = (yield* posthog.getCapturedEvents).length;
      const jobsBefore = (yield* jobs.getScheduledJobs).length;
      const results = yield* Effect.all({
        setResponse: runMutator(pollServerMutators.setResponse, {
          args: { pollId, optionIds: optionIds.slice(0, 1) },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit),
        setDeadline: runMutator(pollServerMutators.setDeadline, {
          args: { pollId, closesAt: FUTURE_DEADLINE },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        close: runMutator(pollServerMutators.close, { args: { pollId }, ctx: BRUNO_CTX }).pipe(
          Effect.exit,
        ),
        reopen: runMutator(pollServerMutators.reopen, {
          args: { pollId, closesAt: null },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
      });

      expect(Record.map(results, (exit) => Equal.equals(exit, READ_ONLY))).toStrictEqual({
        setResponse: true,
        setDeadline: true,
        close: true,
        reopen: true,
      });
      expect(yield* db.pollVote.count({ where: { pollId } })).toBe(0);
      expect(yield* db.poll.findUniqueOrThrow({ where: { id: pollId } })).toMatchObject({
        closesAt: null,
        closedAt: null,
      });
      expect((yield* posthog.getCapturedEvents).length).toBe(eventsBefore);
      expect((yield* jobs.getScheduledJobs).length).toBe(jobsBefore);
    }).pipe(
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
