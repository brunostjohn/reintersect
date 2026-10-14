import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { ALL_HANDS_TEAM_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { Effect } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { deferConversationStatusEvent } from "#circleChat/statusEvents";
import { circleChatServerMutators } from "#mutations/server/circleChat";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

const startConversation = Effect.gen(function* () {
  const createdAt = Date.now();
  const messageId = createId();
  const postId = createId();

  yield* runMutator(circleChatServerMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id: messageId,
      eventId: createUlid(createdAt),
      createdAt,
      content: validParagraphContent,
    },
    ctx: BRUNO_CTX,
  });
  yield* runMutator(circleChatServerMutators.startConversation, {
    args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
    ctx: BRUNO_CTX,
  });

  return postId;
});

describe("deferConversationStatusEvent", () => {
  it.effect("schedules a run's status for a chat conversation after commit, and only for one", () =>
    Effect.gen(function* () {
      const bgJobs = yield* BackgroundJobsTest;

      const postId = yield* startConversation;
      const event = { _tag: "Run", runId: "run-1", state: "started" } as const;

      yield* runInServerTransaction(
        Effect.all([
          deferConversationStatusEvent({ teamId: ALL_HANDS_TEAM_ID, postId, event, atMs: 1 }),
          deferConversationStatusEvent({
            teamId: ALL_HANDS_TEAM_ID,
            postId: createId(),
            event,
            atMs: 1,
          }),
        ]),
      );

      const jobs = yield* bgJobs.getScheduledJobs;

      expect(jobs.filter(({ jobId }) => jobId === "apply-conversation-status-event")).toEqual([
        expect.objectContaining({
          idempotencyKey: `${postId}-run-run-1-started`,
          payload: { teamId: ALL_HANDS_TEAM_ID, postId, event, atMs: 1 },
        }),
      ]);
    }).pipe(
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
