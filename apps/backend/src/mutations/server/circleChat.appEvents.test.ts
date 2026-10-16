import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { seedApp, seedAppInstall } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { circleChatServerMutators } from "#mutations/server/circleChat";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

const seedLiveApp = Effect.gen(function* () {
  const { appId, versionId } = yield* seedApp();

  yield* seedAppInstall({ appId, versionId });
});

const scheduled = (jobId: string) =>
  Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
    Effect.map(Array.filter((job) => job.jobId === jobId)),
  );

const sendUnfiled = Effect.gen(function* () {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatServerMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: validParagraphContent,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const startConversation = Effect.fn("test.appEvents.startConversation")(function* (
  messageId: string,
) {
  const postId = createId();
  const correctionId = createId();

  yield* runMutator(circleChatServerMutators.startConversation, {
    args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId },
    ctx: BRUNO_CTX,
  });

  return { postId, correctionId };
});

const moveMessages = Effect.fn("test.appEvents.moveMessages")(function* (
  messageIds: ReadonlyArray<string>,
  toPostId: string | null,
) {
  const correctionId = createId();

  yield* runMutator(circleChatServerMutators.moveMessages, {
    args: { teamId: ALL_HANDS_TEAM_ID, messageIds: [...messageIds], toPostId, correctionId },
    ctx: BRUNO_CTX,
  });

  return correctionId;
});

describe("[zero.server] circle chat app structure events", () => {
  it.effect(
    "schedules message.filed for each correction that moves messages, once an app is live",
    Effect.fn(
      function* () {
        const quiet = yield* sendUnfiled;

        yield* startConversation(quiet);

        expect(yield* scheduled("emit-app-message-filed-events")).toEqual([]);

        yield* seedLiveApp;

        const message = yield* sendUnfiled;
        const started = yield* startConversation(message);
        const other = yield* startConversation(yield* sendUnfiled);
        const moved = yield* moveMessages([message], other.postId);
        const unfiled = yield* moveMessages([message], null);
        const filed = yield* scheduled("emit-app-message-filed-events");
        const payloadFor = (correctionId: string) =>
          Option.getOrNull(
            Option.map(
              Array.findFirst(filed, ({ idempotencyKey }) => idempotencyKey === correctionId),
              ({ payload }) => payload,
            ),
          );

        expect(payloadFor(started.correctionId)).toEqual({
          teamId: ALL_HANDS_TEAM_ID,
          filing: "corrected",
          changes: [{ messageId: message, fromPostId: null, toPostId: started.postId }],
        });
        expect(payloadFor(moved)).toEqual({
          teamId: ALL_HANDS_TEAM_ID,
          filing: "corrected",
          changes: [{ messageId: message, fromPostId: started.postId, toPostId: other.postId }],
        });
        expect(payloadFor(unfiled)).toEqual({
          teamId: ALL_HANDS_TEAM_ID,
          filing: "corrected",
          changes: [{ messageId: message, fromPostId: other.postId, toPostId: null }],
        });
        expect(filed).toHaveLength(4);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "schedules a coalesced conversation.updated with the card as it was before a person's status",
    Effect.fn(
      function* () {
        yield* seedLiveApp;

        const { postId } = yield* startConversation(yield* sendUnfiled);

        yield* runMutator(circleChatServerMutators.setStatus, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            phase: "done",
            changeId: createId(),
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* scheduled("emit-app-conversation-updated-events")).toEqual([
          expect.objectContaining({
            payload: {
              teamId: ALL_HANDS_TEAM_ID,
              postId,
              baseline: { title: "", line: null, phase: "discussing", label: null, waitingOn: [] },
            },
            options: expect.objectContaining({
              delay: 30_000,
              deduplication: { id: `app-conversation-updated:${postId}`, ttl: 29_000 },
            }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "schedules conversation.agreed from a person confirming the agreement",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedLiveApp;

        const agreedMessageId = yield* sendUnfiled;
        const { postId } = yield* startConversation(agreedMessageId);
        const correctionId = createId();

        yield* db.conversationCard.update({
          where: { id: postId },
          data: {
            phase: "agreed",
            agreedMessageId,
            agreedStatement: "Ship the pricing page on Thursday",
          },
        });
        yield* runMutator(circleChatServerMutators.confirmAgreed, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            decisionRunId: createId(),
            resultDecisionId: createId(),
            correctionId,
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* scheduled("emit-app-conversation-agreed-events")).toEqual([
          expect.objectContaining({
            idempotencyKey: correctionId,
            payload: {
              teamId: ALL_HANDS_TEAM_ID,
              postId,
              statement: "Ship the pricing page on Thursday",
              sourceMessageIds: [agreedMessageId],
              source: "person",
              revision: 0,
            },
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
