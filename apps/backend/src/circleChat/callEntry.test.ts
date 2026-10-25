import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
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
import { callServerMutators } from "#mutations/server/calls";
import { circleChatServerMutators } from "#mutations/server/circleChat";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

const instantCall = (postId: string) => ({
  callId: createId(),
  postId,
  teamId: ALL_HANDS_TEAM_ID,
  mode: "instant" as const,
  scheduledFor: null,
  invitees: [],
  inviteEmails: [],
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

const withServer = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.provide(createServerTestLayer({ seed: true })),
    Effect.withConfigProvider(MockConfigProvider),
  );

describe("calls in chat circles", () => {
  it.effect("starts a call from the chat as a new conversation with a call card", () =>
    withServer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const createdAt = Date.now();
        const call = { ...instantCall(createId()), title: "Pricing sync" };

        yield* runMutator(circleChatServerMutators.startCall, {
          args: { teamId: ALL_HANDS_TEAM_ID, entryId: createUlid(createdAt), createdAt, call },
          ctx: BRUNO_CTX,
        });

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: call.postId },
          select: { fromChat: true, teamId: true },
        });
        const card = yield* db.conversationCard.findUniqueOrThrow({
          where: { id: call.postId },
          select: { titleText: true, titleSource: true },
        });

        expect(post).toEqual({ fromChat: true, teamId: ALL_HANDS_TEAM_ID });
        expect(card).toEqual({ titleText: "Pricing sync", titleSource: "person" });
        expect(
          yield* db.call.findUniqueOrThrow({
            where: { id: call.callId },
            select: { postId: true, status: true },
          }),
        ).toEqual({ postId: call.postId, status: "scheduled" });
        expect(
          yield* db.circleStreamEntry.findMany({
            where: { callId: call.callId },
            select: { kind: true, teamId: true },
          }),
        ).toEqual([{ kind: "call", teamId: ALL_HANDS_TEAM_ID }]);
      }),
    ),
  );

  it.effect("indexes the meeting's conversation in search once it commits", () =>
    withServer(
      Effect.gen(function* () {
        const jobs = yield* BackgroundJobsTest;

        const createdAt = Date.now();
        const call = { ...instantCall(createId()), title: "Pricing sync" };

        yield* runMutator(circleChatServerMutators.startCall, {
          args: { teamId: ALL_HANDS_TEAM_ID, entryId: createUlid(createdAt), createdAt, call },
          ctx: BRUNO_CTX,
        });

        const scheduled = yield* jobs.getScheduledJobs;

        expect(
          scheduled.filter(
            (job) => job.jobId === "sync-post-to-meilisearch" && job.payload.postId === call.postId,
          ),
        ).toHaveLength(1);
      }),
    ),
  );

  it.effect("puts a call started from a conversation in the chat once", () =>
    withServer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* startConversation;
        const call = instantCall(postId);

        yield* runMutator(callServerMutators.create, { args: call, ctx: BRUNO_CTX });
        yield* runMutator(callServerMutators.create, { args: call, ctx: BRUNO_CTX });

        expect(
          yield* db.circleStreamEntry.findMany({
            where: { callId: call.callId },
            select: { kind: true },
          }),
        ).toEqual([{ kind: "call" }]);
      }),
    ),
  );
});
