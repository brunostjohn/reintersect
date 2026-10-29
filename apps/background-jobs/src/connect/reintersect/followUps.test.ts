import { describe, expect, it } from "@effect/vitest";
import {
  DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
  DECISION_DEMO_POST_ID,
  DECISION_DEMO_PUSHBACK_REPLY_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { runFollowUp } from "#connect/reintersect/followUps";
import { MirrorFollowUp } from "#connect/reintersect/types";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const testLayer = Layer.mergeAll(BackgroundJobsTestLayer, createAllDbsLayer({ seed: true }));

const run = (followUp: MirrorFollowUp) =>
  runFollowUp({
    followUp,
    delivery: { id: 7n } as never,
    connection: {} as never,
    sourcePeer: {} as never,
    targetPeer: {} as never,
  });

const scheduledBinds = Effect.gen(function* () {
  const jobs = yield* BackgroundJobsTest;

  return Array.filterMap(yield* jobs.getScheduledJobs, ({ jobId, payload, options }) =>
    jobId === "bind-post-resources" || jobId === "bind-post-links"
      ? Option.some({ jobId, payload, deduplicationId: options.deduplication?.id })
      : Option.none(),
  );
});

const bindsFor = (postId: string) => [
  {
    jobId: "bind-post-resources",
    payload: { postId },
    deduplicationId: `bind-post-resources:${postId}`,
  },
  {
    jobId: "bind-post-links",
    payload: { postId, derived: false },
    deduplicationId: `bind-post-links:reply:${postId}`,
  },
];

describe("runFollowUp reference bindings", () => {
  it.effect("rebinds a mirrored conversation whose post was edited", () =>
    Effect.gen(function* () {
      yield* run(MirrorFollowUp.PostEdited({ postId: DECISION_DEMO_POST_ID }));

      expect(yield* scheduledBinds).toEqual(bindsFor(DECISION_DEMO_POST_ID));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("binds the conversation a mirrored reply landed in", () =>
    Effect.gen(function* () {
      yield* run(
        MirrorFollowUp.ReplyCreated({
          postId: DECISION_DEMO_POST_ID,
          commentId: DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
          repliesToId: null,
          actorId: BRUNO_MEMBER_ID,
          backfill: true,
        }),
      );

      expect(yield* scheduledBinds).toEqual(bindsFor(DECISION_DEMO_POST_ID));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("rebinds the conversation of retracted replies once", () =>
    Effect.gen(function* () {
      yield* run(
        MirrorFollowUp.ReplyRetracted({
          commentIds: [DECISION_DEMO_LET_IT_RIDE_REPLY_ID, DECISION_DEMO_PUSHBACK_REPLY_ID],
          postId: DECISION_DEMO_POST_ID,
        }),
      );

      expect(yield* scheduledBinds).toEqual(bindsFor(DECISION_DEMO_POST_ID));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("rebinds the conversation of a reply that was hard-deleted", () =>
    Effect.gen(function* () {
      yield* run(
        MirrorFollowUp.ReplyRetracted({
          commentIds: ["followups-deleted-reply"],
          postId: DECISION_DEMO_POST_ID,
        }),
      );

      expect(yield* scheduledBinds).toEqual(bindsFor(DECISION_DEMO_POST_ID));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("binds nothing for a retracted chat message that was never filed", () =>
    Effect.gen(function* () {
      yield* run(MirrorFollowUp.ReplyRetracted({ commentIds: ["followups-chat"], postId: null }));

      expect(yield* scheduledBinds).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("binds nothing for an edited reply that no longer exists", () =>
    Effect.gen(function* () {
      yield* run(MirrorFollowUp.ReplyEdited({ commentId: "followups-gone-reply" }));

      expect(yield* scheduledBinds).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("runFollowUp story evidence purge", () => {
  const retract = (followUp: MirrorFollowUp) =>
    runFollowUp({
      followUp,
      delivery: { id: 8n } as never,
      connection: {} as never,
      sourcePeer: {} as never,
      targetPeer: { organizationId: REINTERSECT_ORG_ID, teamId: null } as never,
    });

  const scheduledPurges = Effect.gen(function* () {
    const jobs = yield* BackgroundJobsTest;

    return Array.filterMap(yield* jobs.getScheduledJobs, ({ jobId, payload }) =>
      jobId === "purge-story-evidence" ? Option.some(payload) : Option.none(),
    );
  });

  it.effect("purges a retracted conversation and the replies it took with it", () =>
    Effect.gen(function* () {
      yield* retract(
        MirrorFollowUp.PostRetracted({
          postId: "followups-gone-post",
          commentIds: ["followups-gone-reply"],
          callMirrorIds: [],
        }),
      );

      expect(yield* scheduledPurges).toStrictEqual([
        {
          organizationId: REINTERSECT_ORG_ID,
          refs: [
            { kind: "chatMessage", id: "followups-gone-reply" },
            { kind: "conversation", id: "followups-gone-post" },
          ],
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("purges retracted replies but never the conversation they sat in", () =>
    Effect.gen(function* () {
      yield* retract(
        MirrorFollowUp.ReplyRetracted({
          commentIds: [DECISION_DEMO_PUSHBACK_REPLY_ID],
          postId: DECISION_DEMO_POST_ID,
        }),
      );

      expect(yield* scheduledPurges).toStrictEqual([
        {
          organizationId: REINTERSECT_ORG_ID,
          refs: [{ kind: "chatMessage", id: DECISION_DEMO_PUSHBACK_REPLY_ID }],
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("queues nothing when the target peer has no workspace", () =>
    Effect.gen(function* () {
      yield* run(MirrorFollowUp.ReplyRetracted({ commentIds: ["followups-chat"], postId: null }));

      expect(yield* scheduledPurges).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
