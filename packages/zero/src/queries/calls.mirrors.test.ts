import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { callQueries } from "#queries/calls";

type CallStatus = "scheduled" | "live" | "ended" | "cancelled";

const HOUR_MS = 3_600_000;

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const seedOrigin = Effect.gen(function* () {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({ data: { status: "active" } });
  const originPeer = yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "host",
      status: "active",
      displayName: "Rocicorp",
    },
  });
  const starter = yield* db.actor.create({
    data: {
      kind: "external",
      sourcePeerId: originPeer.id,
      externalUserId: createId(),
      displayName: "Dana",
      externalWorkspaceName: "Rocicorp",
    },
  });

  return { originPeerId: originPeer.id, starterId: starter.id };
});

interface SeedMirrorOptions {
  readonly originPeerId: string;
  readonly starterId: string;
  readonly postId: string;
  readonly teamId: string;
  readonly status: CallStatus;
  readonly scheduledFor?: number;
  readonly createdAt?: number;
}

const seedMirror = Effect.fn("test.seedMirror")(function* ({
  originPeerId,
  starterId,
  postId,
  teamId,
  status,
  scheduledFor,
  createdAt,
}: SeedMirrorOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.connectCallMirror.create({
    data: {
      id,
      originPeerId,
      originCallId: createId(),
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      createdByActorId: starterId,
      originWorkspaceName: "Rocicorp",
      status,
      scheduledFor: scheduledFor === undefined ? undefined : new Date(scheduledFor),
      createdAt: createdAt === undefined ? undefined : new Date(createdAt),
      people: [
        {
          key: starterId,
          identity: `external:${starterId}`,
          kind: "external",
          actorId: starterId,
          name: "Dana",
          workspaceName: "Rocicorp",
          avatarUrl: null,
          present: status === "live",
          joined: status !== "scheduled",
          invited: false,
          rsvp: null,
          handle: null,
        },
      ],
    },
  });

  return id;
});

describe("calls.mirrorsForPost", () => {
  it.effect(
    "returns the conversation's mirrored calls newest first without cancelled ones",
    Effect.fn(
      function* () {
        const origin = yield* seedOrigin;
        const mirror = {
          ...origin,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
        };
        const olderId = yield* seedMirror({ ...mirror, status: "ended", createdAt: 1000 });
        const newerId = yield* seedMirror({ ...mirror, status: "live", createdAt: 2000 });

        yield* seedMirror({ ...mirror, status: "cancelled", createdAt: 3000 });

        const mirrors = yield* runZQL(
          callQueries.mirrorsForPost.fn({
            args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: fabiaCtx,
          }),
        );

        expect(mirrors.map(({ id }) => id)).toStrictEqual([newerId, olderId]);
        expect(mirrors[0]?.createdByActor?.externalWorkspaceName).toBe("Rocicorp");
        expect(mirrors[0]?.people).toHaveLength(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing to a member outside the mirror's circle",
    Effect.fn(
      function* () {
        const origin = yield* seedOrigin;

        yield* seedMirror({
          ...origin,
          postId: testPostId(0),
          teamId: FRENS_TEAM_ID,
          status: "live",
        });

        const visible = yield* runZQL(
          callQueries.mirrorsForPost.fn({
            args: { postId: testPostId(0), teamId: FRENS_TEAM_ID },
            ctx: brunoCtx,
          }),
        );
        const hidden = yield* runZQL(
          callQueries.mirrorsForPost.fn({
            args: { postId: testPostId(0), teamId: FRENS_TEAM_ID },
            ctx: fabiaCtx,
          }),
        );

        expect(visible).toHaveLength(1);
        expect(hidden).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("calls.mirrorsForTeam", () => {
  it.effect(
    "returns every conversation's mirrored calls in the circle without cancelled ones",
    Effect.fn(
      function* () {
        const origin = yield* seedOrigin;
        const inCircle = { ...origin, teamId: ALL_HANDS_TEAM_ID };
        const discussionId = yield* seedMirror({
          ...inCircle,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          status: "live",
        });
        const retroId = yield* seedMirror({
          ...inCircle,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          status: "ended",
        });

        yield* seedMirror({
          ...inCircle,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          status: "cancelled",
        });
        yield* seedMirror({
          ...origin,
          postId: testPostId(0),
          teamId: FRENS_TEAM_ID,
          status: "live",
        });

        const mirrors = yield* runZQL(
          callQueries.mirrorsForTeam.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: fabiaCtx }),
        );

        expect(mirrors.map(({ id }) => id).sort()).toStrictEqual([discussionId, retroId].sort());
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing to a member outside the circle",
    Effect.fn(
      function* () {
        const origin = yield* seedOrigin;

        yield* seedMirror({
          ...origin,
          postId: testPostId(0),
          teamId: FRENS_TEAM_ID,
          status: "live",
        });

        const visible = yield* runZQL(
          callQueries.mirrorsForTeam.fn({ args: { teamId: FRENS_TEAM_ID }, ctx: brunoCtx }),
        );
        const hidden = yield* runZQL(
          callQueries.mirrorsForTeam.fn({ args: { teamId: FRENS_TEAM_ID }, ctx: fabiaCtx }),
        );

        expect(visible).toHaveLength(1);
        expect(hidden).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("calls.mirrorById and calls.mirrorReference", () => {
  it.effect(
    "return the mirror to a circle member of its workspace only",
    Effect.fn(
      function* () {
        const origin = yield* seedOrigin;
        const mirrorId = yield* seedMirror({
          ...origin,
          postId: testPostId(0),
          teamId: FRENS_TEAM_ID,
          status: "ended",
        });

        const byId = yield* runZQL(
          callQueries.mirrorById.fn({ args: { mirrorId }, ctx: brunoCtx }),
        );
        const reference = yield* runZQL(
          callQueries.mirrorReference.fn({ args: { mirrorId }, ctx: brunoCtx }),
        );
        const outsider = yield* runZQL(
          callQueries.mirrorById.fn({ args: { mirrorId }, ctx: fabiaCtx }),
        );
        const otherWorkspace = yield* runZQL(
          callQueries.mirrorReference.fn({
            args: { mirrorId },
            ctx: { ...brunoCtx, orgId: SANDBOX_ORG_ID },
          }),
        );

        expect(byId?.id).toBe(mirrorId);
        expect(byId?.post?.id).toBe(testPostId(0));
        expect(byId?.createdByActor?.displayName).toBe("Dana");
        expect(reference?.team?.id).toBe(FRENS_TEAM_ID);
        expect(outsider).toBeUndefined();
        expect(otherWorkspace).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("calls.upcomingMirrorsForMember", () => {
  it.effect(
    "returns live mirrors and mirrors scheduled inside the window",
    Effect.fn(
      function* () {
        const origin = yield* seedOrigin;
        const nowMs = Date.now();
        const mirror = {
          ...origin,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
        };
        const liveId = yield* seedMirror({ ...mirror, status: "live" });
        const soonId = yield* seedMirror({
          ...mirror,
          status: "scheduled",
          scheduledFor: nowMs + HOUR_MS,
        });

        yield* seedMirror({ ...mirror, status: "scheduled", scheduledFor: nowMs + 48 * HOUR_MS });
        yield* seedMirror({ ...mirror, status: "ended" });

        const upcoming = yield* runZQL(
          callQueries.upcomingMirrorsForMember.fn({
            args: { nowMs, untilMs: nowMs + 24 * HOUR_MS },
            ctx: fabiaCtx,
          }),
        );

        expect(upcoming.map(({ id }) => id).sort()).toStrictEqual([liveId, soonId].sort());
        expect(upcoming.every(({ post }) => post?.id === ALL_HANDS_DISCUSSION_POST_ID)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("call participant actors", () => {
  it.effect(
    "carries an external participant's actor on calls.forPost",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const origin = yield* seedOrigin;
        const callId = createId();

        yield* db.call.create({
          data: {
            id: callId,
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            createdById: BRUNO_MEMBER_ID,
            status: "live",
            shareToken: callId,
            roomName: `call_${callId}`,
            participants: {
              create: {
                kind: "external",
                identity: `external:${origin.starterId}`,
                actorId: origin.starterId,
                present: true,
              },
            },
          },
        });

        const calls = yield* runZQL(
          callQueries.forPost.fn({
            args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: fabiaCtx,
          }),
        );
        const participant = calls.find(({ id }) => id === callId)?.participants[0];

        expect(participant?.kind).toBe("external");
        expect(participant?.actor?.displayName).toBe("Dana");
        expect(participant?.actor?.sourcePeer?.id).toBe(origin.originPeerId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
