import { RateLimiter } from "@effect/experimental";
import { expect, layer } from "@effect/vitest";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { PublicRecapQueries } from "@reintersect/effect/calls";
import { NotFoundError } from "@reintersect/effect/errors";
import { AnalyticsTestLayer, S3TestLayer } from "@reintersect/effect/test";
import { backendUrl } from "@reintersect/effect/utils";
import { Effect, Exit, Layer } from "effect";
import { PostgresTestLayer } from "#__test__/postgres";
import { FailingStorySchedulerLive } from "#mutations/server/stories/testFixtures";
import { seedReintersectPeer } from "./testFixtures";
import {
  mirrorPerson,
  seedCallParticipant,
  seedViewCall,
  seedViewMirror,
} from "./viewCallFixtures";
import { loadViewCallRecap } from "./viewCallRecap";
import { minutesAfterBase, seedConnection, seedPost } from "./viewTestFixtures";

const TestLayer = Layer.mergeAll(
  PublicRecapQueries.Default.pipe(Layer.provideMerge(PostgresTestLayer)),
  AnalyticsTestLayer,
  S3TestLayer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  FailingStorySchedulerLive,
);

const DANA_AVATAR_PATH = "/connect/avatar/actor_dana/key_dana";

const seedRecaps = Effect.gen(function* () {
  const link = yield* seedConnection;
  const originPeerId = yield* seedReintersectPeer(link.connectionId);

  const post = yield* seedPost({
    teamId: link.teamId,
    authorId: BRUNO_MEMBER_ID,
    title: "Launch plan",
    createdAt: minutesAfterBase(0),
  });
  const hostCall = yield* seedViewCall({
    teamId: link.teamId,
    postId: post.id,
    status: "ended",
    createdAt: minutesAfterBase(1),
    summarized: true,
  });

  yield* seedCallParticipant({
    callId: hostCall.id,
    kind: "member",
    memberId: BRUNO_MEMBER_ID,
    at: minutesAfterBase(1),
    joined: true,
  });

  const mirror = yield* seedViewMirror({
    teamId: link.teamId,
    postId: post.id,
    originPeerId,
    originCallId: "origin_call_partner_sync",
    status: "ended",
    createdAt: minutesAfterBase(2),
    summarized: true,
    people: [
      mirrorPerson({
        key: "actor_dana",
        kind: "external",
        name: "Dana",
        actorId: "actor_dana",
        workspaceName: "Sandbox",
        avatarUrl: DANA_AVATAR_PATH,
        handle: "m1",
      }),
      mirrorPerson({
        key: BRUNO_MEMBER_ID,
        kind: "local",
        name: "Bruno",
        actorId: BRUNO_MEMBER_ID,
        workspaceName: "Reintersect",
        handle: "g1",
      }),
      mirrorPerson({ key: "guest:origin-sam", kind: "guest", name: "Sam", handle: "g2" }),
    ],
  });
  const unsummarized = yield* seedViewMirror({
    teamId: link.teamId,
    postId: post.id,
    originPeerId,
    originCallId: "origin_call_unsummarized",
    status: "ended",
    createdAt: minutesAfterBase(3),
    people: [],
  });
  const scheduled = yield* seedViewCall({
    teamId: link.teamId,
    postId: post.id,
    status: "scheduled",
    createdAt: minutesAfterBase(4),
  });
  const otherPost = yield* seedPost({
    teamId: link.teamId,
    authorId: BRUNO_MEMBER_ID,
    title: "Hiring plan",
    createdAt: minutesAfterBase(5),
  });

  return {
    ...link,
    postId: post.id,
    otherPostId: otherPost.id,
    hostCall,
    mirror,
    unsummarized,
    scheduled,
  };
});

const summaryUnavailable = Exit.fail(
  new NotFoundError({ message: "The call summary is not available" }),
);

layer(TestLayer, { timeout: "180 seconds" })("connect view call recap", (it) => {
  it.effect("serves a hosted call's summary through the public recap chrome", () =>
    Effect.gen(function* () {
      const { connectionId, key, postId, hostCall } = yield* seedRecaps;

      const recap = yield* loadViewCallRecap({ connectionId, key, postId, callId: hostCall.id });

      expect(recap.summary.headline).toBe("Launch moves to Thursday");
      expect(recap.viewerParticipantIds).toStrictEqual([]);
      expect(recap.call).toMatchObject({ title: "Pricing review", workspaceName: "Reintersect" });
      expect(recap.participants).toMatchObject([{ kind: "member", joined: true, handle: "m1" }]);
    }),
  );

  it.effect("serves a mirrored call's summary from the origin's side by either id", () =>
    Effect.gen(function* () {
      const { connectionId, key, postId, mirror } = yield* seedRecaps;

      const byOrigin = yield* loadViewCallRecap({
        connectionId,
        key,
        postId,
        callId: mirror.originCallId,
      });
      const byMirror = yield* loadViewCallRecap({ connectionId, key, postId, callId: mirror.id });

      expect(byMirror).toStrictEqual(byOrigin);
      expect(byOrigin.call).toMatchObject({
        title: "Partner sync",
        workspaceName: "Sandbox",
        workspaceLogo: null,
        durationSeconds: 1800,
      });
      expect(byOrigin.participants).toStrictEqual([
        {
          id: "actor_dana",
          name: "Dana",
          kind: "member",
          image: new URL(DANA_AVATAR_PATH, backendUrl).toString(),
          imageTransformedAt: null,
          joined: true,
          handle: "m1",
        },
        {
          id: BRUNO_MEMBER_ID,
          name: "Bruno · Reintersect",
          kind: "guest",
          image: null,
          imageTransformedAt: null,
          joined: true,
          handle: "g1",
        },
        {
          id: "guest:origin-sam",
          name: "Sam",
          kind: "guest",
          image: null,
          imageTransformedAt: null,
          joined: true,
          handle: "g2",
        },
      ]);
      expect(byOrigin.summary.headline).toBe("Launch moves to Thursday");
    }),
  );

  it.effect("refuses calls without a ready summary and calls from another conversation", () =>
    Effect.gen(function* () {
      const { connectionId, key, postId, otherPostId, hostCall, unsummarized, scheduled } =
        yield* seedRecaps;

      const recapOf = (callId: string, inPost = postId) =>
        Effect.exit(loadViewCallRecap({ connectionId, key, postId: inPost, callId }));

      expect(yield* recapOf(unsummarized.id)).toStrictEqual(summaryUnavailable);
      expect(yield* recapOf(scheduled.id)).toStrictEqual(summaryUnavailable);
      expect(yield* recapOf(hostCall.id, otherPostId)).toStrictEqual(
        Exit.fail(new NotFoundError({ message: "The call is not part of this conversation" })),
      );
      expect(yield* recapOf(hostCall.id, "post_missing")).toStrictEqual(
        Exit.fail(new NotFoundError({ message: "The conversation is not part of this circle" })),
      );
    }),
  );
});
