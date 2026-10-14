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
  testPostId,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { CIRCLE_LIVE_CALLS_LIMIT, callQueries } from "#queries/calls";

type CallStatus = "scheduled" | "live" | "ended" | "cancelled";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const STARTED_AT = Date.UTC(2026, 9, 1, 12);

interface SeedCallOptions {
  readonly postId: string;
  readonly teamId: string;
  readonly status: CallStatus;
  readonly startedAt?: number;
}

const seedCall = Effect.fn("test.seedCall")(function* ({
  postId,
  teamId,
  status,
  startedAt,
}: SeedCallOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.call.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      createdById: BRUNO_MEMBER_ID,
      status,
      startedAt: startedAt === undefined ? undefined : new Date(startedAt),
      shareToken: id,
      roomName: `call_${id}`,
    },
  });

  return id;
});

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

  return originPeer.id;
});

interface SeedMirrorOptions {
  readonly originPeerId: string;
  readonly postId: string;
  readonly teamId: string;
  readonly status: CallStatus;
}

const seedMirror = Effect.fn("test.seedMirror")(function* ({
  originPeerId,
  postId,
  teamId,
  status,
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
      originWorkspaceName: "Rocicorp",
      status,
      startedAt: status === "live" ? new Date(STARTED_AT) : undefined,
    },
  });

  return id;
});

const ids = (rows: ReadonlyArray<{ readonly id: string }>) => rows.map(({ id }) => id).sort();

describe("calls.liveForTeam", () => {
  it.effect(
    "returns only the circle's live calls to a member and nothing to a non-member",
    Effect.fn(
      function* () {
        const live = yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "live",
          startedAt: STARTED_AT,
        });

        yield* Effect.forEach(
          ["scheduled", "ended", "cancelled"] as const,
          (status) =>
            seedCall({ postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID, status }),
          { discard: true },
        );
        yield* seedCall({ postId: testPostId(0), teamId: FRENS_TEAM_ID, status: "live" });

        const calls = yield* runZQL(
          callQueries.liveForTeam.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: brunoCtx }),
        );
        const outsider = yield* runZQL(
          callQueries.liveForTeam.fn({ args: { teamId: FRENS_TEAM_ID }, ctx: fabiaCtx }),
        );

        expect(ids(calls)).toStrictEqual([live]);
        expect(outsider).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "caps the live calls at the most recently started",
    Effect.fn(
      function* () {
        const started = yield* Effect.forEach(
          Array.from({ length: CIRCLE_LIVE_CALLS_LIMIT + 2 }, (_, index) => index),
          (index) =>
            seedCall({
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              teamId: ALL_HANDS_TEAM_ID,
              status: "live",
              startedAt: STARTED_AT + index * 60_000,
            }),
        );

        const calls = yield* runZQL(
          callQueries.liveForTeam.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: brunoCtx }),
        );

        expect(calls.map(({ id }) => id)).toStrictEqual(started.slice(2).reverse());
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("calls.liveMirrorsForTeam", () => {
  it.effect(
    "returns only the circle's live mirrored calls to a member",
    Effect.fn(
      function* () {
        const originPeerId = yield* seedOrigin;
        const inCircle = { originPeerId, teamId: ALL_HANDS_TEAM_ID };
        const live = yield* seedMirror({
          ...inCircle,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          status: "live",
        });

        yield* seedMirror({ ...inCircle, postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, status: "ended" });
        yield* seedMirror({
          ...inCircle,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          status: "scheduled",
        });
        yield* seedMirror({
          originPeerId,
          postId: testPostId(0),
          teamId: FRENS_TEAM_ID,
          status: "live",
        });

        const mirrors = yield* runZQL(
          callQueries.liveMirrorsForTeam.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: fabiaCtx }),
        );
        const outsider = yield* runZQL(
          callQueries.liveMirrorsForTeam.fn({ args: { teamId: FRENS_TEAM_ID }, ctx: fabiaCtx }),
        );

        expect(ids(mirrors)).toStrictEqual([live]);
        expect(outsider).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("calls.statesForPost", () => {
  it.effect(
    "returns one conversation's calls except cancelled ones to a member and nothing to a non-member",
    Effect.fn(
      function* () {
        const own = { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID };
        const live = yield* seedCall({ ...own, status: "live", startedAt: STARTED_AT });
        const ended = yield* seedCall({ ...own, status: "ended" });

        yield* seedCall({ ...own, status: "cancelled" });
        yield* seedCall({
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "ended",
        });
        yield* seedCall({ postId: testPostId(0), teamId: FRENS_TEAM_ID, status: "live" });

        const calls = yield* runZQL(callQueries.statesForPost.fn({ args: own, ctx: brunoCtx }));
        const outsider = yield* runZQL(
          callQueries.statesForPost.fn({
            args: { postId: testPostId(0), teamId: FRENS_TEAM_ID },
            ctx: fabiaCtx,
          }),
        );

        expect(ids(calls)).toStrictEqual([live, ended].sort());
        expect(outsider).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
