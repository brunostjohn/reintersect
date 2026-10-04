import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest, NotificationsTest } from "@reintersect/background-jobs/test";
import { FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { markCallLive } from "@reintersect/effect/calls";
import { Array, Effect } from "effect";
import { CallRoutesTestLayer, CallsConfigProvider, seedCall } from "./callTestFixtures";

describe("markCallLive", () => {
  it.effect(
    "takes the conversation over from a call that is no longer live",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const endedId = createId();
        const callId = createId();
        const ended = yield* seedCall({ callId: endedId, status: "ended", startedAt: new Date(0) });

        yield* db.teamMessageBoardPost.update({
          where: { id: ended.postId },
          data: { liveCallId: endedId },
        });
        yield* seedCall({ callId, status: "scheduled", postId: ended.postId });

        const result = yield* markCallLive({
          callId,
          starter: { kind: "member", memberId: FABIA_MEMBER_ID },
          nowMs: 1000,
        });
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ended.postId },
        });

        expect(result.claimed).toBe(true);
        expect(post.liveCallId).toBe(callId);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "refuses to start while another call on the conversation is live",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const liveId = createId();
        const callId = createId();
        const live = yield* seedCall({ callId: liveId, status: "live", startedAt: new Date(0) });

        yield* db.teamMessageBoardPost.update({
          where: { id: live.postId },
          data: { liveCallId: liveId },
        });
        yield* seedCall({ callId, status: "scheduled", postId: live.postId });

        const error = yield* markCallLive({
          callId,
          starter: { kind: "member", memberId: FABIA_MEMBER_ID },
          nowMs: 1000,
        }).pipe(Effect.flip);

        expect(error).toMatchObject({
          _tag: "AnotherCallLiveError",
          postId: live.postId,
          callId: liveId,
        });
        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          status: "scheduled",
          startedAt: null,
        });
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "claims the start once when two joins race",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const notifications = yield* NotificationsTest;

        const callId = createId();

        yield* seedCall({ callId, status: "scheduled" });

        const results = yield* Effect.all(
          [
            markCallLive({
              callId,
              starter: { kind: "member", memberId: FABIA_MEMBER_ID },
              nowMs: 1000,
            }),
            markCallLive({
              callId,
              starter: { kind: "member", memberId: FABIA_MEMBER_ID },
              nowMs: 2000,
            }),
          ],
          { concurrency: "unbounded" },
        );
        const events = yield* db.teamMessageBoardPostEvent.findMany({
          where: { callId, kind: "callStarted" },
        });

        expect(Array.filter(results, ({ claimed }) => claimed)).toHaveLength(1);
        expect(events).toHaveLength(1);
        expect(yield* notifications.getScheduledNotifications).toHaveLength(1);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "dispatches the room listener once the call goes live",
    Effect.fn(
      function* () {
        const backgroundJobs = yield* BackgroundJobsTest;

        const callId = createId();

        yield* seedCall({ callId, status: "scheduled" });
        yield* markCallLive({
          callId,
          starter: { kind: "member", memberId: FABIA_MEMBER_ID },
          nowMs: 1000,
        });

        const scheduled = yield* backgroundJobs.getScheduledJobs;

        expect(Array.filter(scheduled, ({ jobId }) => jobId === "listen-call")).toStrictEqual([
          expect.objectContaining({
            payload: { callId },
            idempotencyKey: expect.stringMatching(new RegExp(`^listen:${callId}:\\d+$`)),
            options: { attempts: 1 },
          }),
        ]);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );
});
