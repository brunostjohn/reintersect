import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { BRUNO_CTX, createAllDbsLayer } from "@reintersect/zero/test";
import { Clock, Duration, Effect, Equal, Exit, Layer, Ref } from "effect";
import { StructuringSchedulingLive } from "#circleChat/jobs/scheduler";
import { AgentMentionPlacementChangedError, MentionPlacementWait } from "#circleChat/mention/file";
import { agentMentionRequestKey, runAgentMention } from "#circleChat/mention/run";
import { machinePostId } from "#circleChat/place/apply";
import { CircleChatSchedulingLive } from "#circleChat/schedulingLive";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { NotificationsTestLayer } from "#testFixtures/notifications";

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.mergeAll(CircleChatSchedulingLive, StructuringSchedulingLive).pipe(
    Layer.provideMerge(Layer.merge(BackgroundJobsTestLayer, RedisTestLayer)),
  ),
  NotificationsTestLayer,
  Layer.succeed(MentionPlacementWait, Duration.zero),
);

describe("agent mention reverse-commit placement races", () => {
  it.effect.each(["conversation", "smalltalk"] as const)(
    "preserves a background %s placement committed after the mention read",
    (winner) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const zero = yield* ServerZero;
        const jobs = yield* BackgroundJobsTest;

        const messageId = createId();
        const winnerPostId = createId();
        const winningPostId = winner === "conversation" ? winnerPostId : null;
        const createdAt = yield* Clock.currentTimeMillis;
        const injected = yield* Ref.make(false);

        const postCount = yield* db.teamMessageBoardPost.count({
          where: { teamId: ALL_HANDS_TEAM_ID },
        });
        yield* zero.runMutator(circleChatClientMutators.send, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            id: messageId,
            eventId: createUlid(createdAt),
            createdAt,
            content: textDocument("@Reintersect check the deploy"),
          },
          ctx: BRUNO_CTX,
        });

        const competing = zero
          .runMutator(circleChatSystemMutators.applyStructuring, {
            args: {
              teamId: ALL_HANDS_TEAM_ID,
              requestKey: createId(),
              newConversations:
                winner === "conversation"
                  ? [{ key: "winner", postId: winnerPostId, titleText: "Deploy" }]
                  : [],
              placements: [
                {
                  messageId,
                  conversation: winner === "conversation" ? "new:winner" : "smalltalk",
                  expected: { postId: null, filing: "pending" },
                },
              ],
              cardUpdates: [],
              phaseChanges: [],
            },
            ctx: BRUNO_CTX,
          })
          .pipe(Effect.orDie);
        const runMutator: ServerZero["runMutator"] = (mutator, options) =>
          Ref.getAndSet(injected, true).pipe(
            Effect.flatMap((already) => (already ? Effect.void : competing)),
            Effect.andThen(zero.runMutator(mutator, options)),
          );
        const mention = runAgentMention({
          teamId: ALL_HANDS_TEAM_ID,
          messageId,
          triggeredByMemberId: BRUNO_CTX.memberId,
          reason: "mention",
        }).pipe(Effect.provideService(ServerZero, ServerZero.make({ ...zero, runMutator })));
        const first = yield* Effect.exit(mention);
        const mentionPostId = machinePostId(agentMentionRequestKey(messageId), "mention");

        expect(yield* Ref.get(injected)).toBe(true);
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: messageId },
            select: { postId: true, filing: true },
          }),
        ).toEqual({ postId: winningPostId, filing: "machine" });
        expect(
          yield* db.teamMessageBoardPost.findUnique({ where: { id: mentionPostId } }),
        ).toBeNull();
        expect(yield* db.conversationCard.findUnique({ where: { id: mentionPostId } })).toBeNull();
        expect(yield* db.teamMessageBoardPost.count({ where: { teamId: ALL_HANDS_TEAM_ID } })).toBe(
          postCount + Number(winningPostId !== null),
        );

        if (winner === "smalltalk") {
          expect(
            Equal.equals(
              first,
              Exit.fail(
                new AgentMentionPlacementChangedError({ teamId: ALL_HANDS_TEAM_ID, messageId }),
              ),
            ),
          ).toBe(true);
          expect(
            (yield* jobs.getScheduledJobs).filter(({ jobId }) => jobId === "circle-agent-turn"),
          ).toEqual([]);

          yield* mention;

          expect(
            yield* db.messagePlacementLog.findFirst({
              where: { requestKey: agentMentionRequestKey(messageId), messageId, role: "primary" },
              select: { outcome: true, chosen: true },
            }),
          ).toEqual({ outcome: "applied", chosen: mentionPostId });
        } else {
          expect(Exit.isSuccess(first)).toBe(true);
        }

        const expectedPostId = winningPostId ?? mentionPostId;
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: messageId },
            select: { postId: true, filing: true },
          }),
        ).toEqual({ postId: expectedPostId, filing: "machine" });
        expect(yield* db.teamMessageBoardPost.count({ where: { teamId: ALL_HANDS_TEAM_ID } })).toBe(
          postCount + 1,
        );
        expect(yield* db.conversationCard.count({ where: { id: expectedPostId } })).toBe(1);
        expect(
          (yield* jobs.getScheduledJobs).filter(({ jobId }) => jobId === "circle-agent-turn"),
        ).toMatchObject([
          {
            payload: {
              postId: expectedPostId,
              sourceReplyId: messageId,
              triggeredByMemberId: BRUNO_CTX.memberId,
              mode: "explicit",
              repliesToId: null,
            },
          },
        ]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("agent mention pinned placement groups", () => {
  it.effect.each([
    { sourceFiling: "pending", pinnedFiling: "explicit" },
    { sourceFiling: "pending", pinnedFiling: "corrected" },
    { sourceFiling: "machine", pinnedFiling: "explicit" },
    { sourceFiling: "machine", pinnedFiling: "corrected" },
  ] as const)(
    "does not retry an unchanged $sourceFiling mention with an $pinnedFiling child",
    ({ sourceFiling, pinnedFiling }) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const zero = yield* ServerZero;
        const jobs = yield* BackgroundJobsTest;

        const messageId = createId();
        const childId = createId();
        const createdAt = yield* Clock.currentTimeMillis;
        const postCount = yield* db.teamMessageBoardPost.count({
          where: { teamId: ALL_HANDS_TEAM_ID },
        });

        yield* Effect.forEach([messageId, childId], (id) =>
          zero.runMutator(circleChatClientMutators.send, {
            args: {
              teamId: ALL_HANDS_TEAM_ID,
              id,
              eventId: createUlid(createdAt),
              createdAt,
              content: textDocument("@Reintersect check the deploy"),
            },
            ctx: BRUNO_CTX,
          }),
        );
        yield* db.teamMessageBoardPostComment.update({
          where: { id: messageId },
          data: { filing: sourceFiling },
        });
        yield* db.teamMessageBoardPostComment.update({
          where: { id: childId },
          data: { repliesToId: messageId, filing: pinnedFiling },
        });

        yield* runAgentMention({
          teamId: ALL_HANDS_TEAM_ID,
          messageId,
          triggeredByMemberId: BRUNO_CTX.memberId,
          reason: "mention",
        });

        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: messageId },
            select: { postId: true, filing: true },
          }),
        ).toEqual({ postId: null, filing: sourceFiling });
        expect(yield* db.teamMessageBoardPost.count({ where: { teamId: ALL_HANDS_TEAM_ID } })).toBe(
          postCount,
        );
        expect(
          (yield* jobs.getScheduledJobs).filter(({ jobId }) => jobId === "circle-agent-turn"),
        ).toEqual([]);
        expect(
          yield* db.messagePlacementLog.findFirst({
            where: { requestKey: agentMentionRequestKey(messageId), messageId, role: "primary" },
            select: { outcome: true },
          }),
        ).toEqual({
          outcome: pinnedFiling === "corrected" ? "skipped_person" : "skipped_explicit",
        });
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
