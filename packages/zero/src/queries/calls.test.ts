import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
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
import { createAllDbsLayer, runZQL, seedPerson } from "#__test__/index";
import { callQueries } from "#queries/calls";

type CallStatus = "scheduled" | "live" | "ended" | "cancelled";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

interface SeedCallOptions {
  postId: string;
  teamId: string;
  status: CallStatus;
  scheduledFor?: number;
  title?: string;
}

const seedCall = Effect.fn("test.seedCall")(function* ({
  postId,
  teamId,
  status,
  scheduledFor,
  title,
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
      title,
      scheduledFor: scheduledFor === undefined ? undefined : new Date(scheduledFor),
      shareToken: id,
      roomName: `call_${id}`,
      participants: {
        create: {
          kind: "member",
          identity: `member:${FABIA_MEMBER_ID}`,
          memberId: FABIA_MEMBER_ID,
          invitedAt: new Date(),
          rsvp: "maybe",
        },
      },
      invites: {
        create: { email: "guest@example.com", invitedById: BRUNO_MEMBER_ID, rsvp: "going" },
      },
    },
  });

  return id;
});

describe("calls.forPost", () => {
  it.effect(
    "returns the post's calls with participants to a circle member and hides cancelled calls",
    Effect.fn(
      function* () {
        const liveId = yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "live",
        });
        yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "cancelled",
        });

        const calls = yield* runZQL(
          callQueries.forPost.fn({
            args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: fabiaCtx,
          }),
        );

        expect(calls.map(({ id }) => id)).toStrictEqual([liveId]);
        expect(calls[0]?.participants[0]?.member?.id).toBe(FABIA_MEMBER_ID);
        expect(calls[0]?.createdBy?.id).toBe(BRUNO_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing to a member outside the circle",
    Effect.fn(
      function* () {
        yield* seedCall({ postId: testPostId(0), teamId: FRENS_TEAM_ID, status: "scheduled" });

        const calls = yield* runZQL(
          callQueries.forPost.fn({
            args: { postId: testPostId(0), teamId: FRENS_TEAM_ID },
            ctx: fabiaCtx,
          }),
        );

        expect(calls).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("calls.byId", () => {
  it.effect(
    "returns the call to a circle member only",
    Effect.fn(
      function* () {
        const callId = yield* seedCall({
          postId: testPostId(0),
          teamId: FRENS_TEAM_ID,
          status: "scheduled",
        });

        const visible = yield* runZQL(callQueries.byId.fn({ args: { callId }, ctx: brunoCtx }));
        const hidden = yield* runZQL(callQueries.byId.fn({ args: { callId }, ctx: fabiaCtx }));

        expect(visible?.id).toBe(callId);
        expect(visible?.participants).toHaveLength(1);
        expect(hidden).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "relates each voice participant's person and the member behind a member person",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = yield* seedCall({
          postId: testPostId(0),
          teamId: FRENS_TEAM_ID,
          status: "ended",
        });
        const device = yield* db.callParticipant.findFirstOrThrow({
          where: { callId },
          select: { id: true },
        });
        const externalId = yield* seedPerson({ name: "Dana Okafor" });
        const memberPersonId = yield* seedPerson({
          name: "Bruno",
          kind: "member",
          memberId: BRUNO_MEMBER_ID,
        });

        yield* db.callParticipant.createMany({
          data: [
            {
              callId,
              kind: "voice",
              identity: `voice:${device.id}:0`,
              deviceParticipantId: device.id,
              voiceIndex: 0,
              voiceResolution: "auto",
              personId: externalId,
            },
            {
              callId,
              kind: "voice",
              identity: `voice:${device.id}:1`,
              deviceParticipantId: device.id,
              voiceIndex: 1,
              voiceResolution: "labeled",
              personId: memberPersonId,
              memberId: BRUNO_MEMBER_ID,
            },
          ],
        });

        const call = yield* runZQL(callQueries.byId.fn({ args: { callId }, ctx: brunoCtx }));
        const voices = (call?.participants ?? [])
          .filter(({ kind }) => kind === "voice")
          .sort((left, right) => (left.voiceIndex ?? 0) - (right.voiceIndex ?? 0));

        expect(voices.map(({ person }) => person?.name)).toStrictEqual(["Dana Okafor", "Bruno"]);
        expect(voices[0]?.person?.member ?? null).toBeNull();
        expect(voices[1]?.person?.member?.user?.id).toBe(BRUNO_USER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "carries the call's off-the-record periods in the order they started",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = yield* seedCall({
          postId: testPostId(0),
          teamId: FRENS_TEAM_ID,
          status: "ended",
        });

        yield* db.callOffRecordPeriod.createMany({
          data: [
            { callId, startedAt: new Date(20_000), startedById: BRUNO_MEMBER_ID },
            {
              callId,
              startedAt: new Date(10_000),
              endedAt: new Date(15_000),
              startedById: BRUNO_MEMBER_ID,
            },
          ],
        });

        const call = yield* runZQL(callQueries.byId.fn({ args: { callId }, ctx: brunoCtx }));

        expect(
          call?.offRecordPeriods.map(({ startedAt, endedAt }) => [startedAt, endedAt ?? null]),
        ).toStrictEqual([
          [10_000, 15_000],
          [20_000, null],
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("calls.reference", () => {
  it.effect(
    "returns the call with its conversation and circle to a circle member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "ended",
          title: "Pricing review",
        });
        yield* db.call.update({
          where: { id: callId },
          data: {
            startedAt: new Date(Date.UTC(2026, 8, 24, 9)),
            durationSeconds: 1500,
            summary: {
              schemaVersion: 2,
              headline: "Pricing ships Thursday",
              overview: { text: "The team settled the launch.", cites: ["s1"] },
              purposes: ["decide"],
              counterpart: null,
              nextSteps: [],
              topics: [],
            },
          },
        });

        const call = yield* runZQL(callQueries.reference.fn({ args: { callId }, ctx: fabiaCtx }));

        expect(call?.id).toBe(callId);
        expect(call?.title).toBe("Pricing review");
        expect(call?.status).toBe("ended");
        expect(call?.durationSeconds).toBe(1500);
        expect(call?.summary).toMatchObject({ headline: "Pricing ships Thursday" });
        expect(call?.post?.id).toBe(ALL_HANDS_DISCUSSION_POST_ID);
        expect(call?.team?.id).toBe(ALL_HANDS_TEAM_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing to a member outside the circle",
    Effect.fn(
      function* () {
        const callId = yield* seedCall({
          postId: testPostId(0),
          teamId: FRENS_TEAM_ID,
          status: "live",
        });

        const visible = yield* runZQL(
          callQueries.reference.fn({ args: { callId }, ctx: brunoCtx }),
        );
        const hidden = yield* runZQL(callQueries.reference.fn({ args: { callId }, ctx: fabiaCtx }));

        expect(visible?.id).toBe(callId);
        expect(hidden).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing when the session belongs to another workspace",
    Effect.fn(
      function* () {
        const callId = yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "ended",
        });

        const foreign = yield* runZQL(
          callQueries.reference.fn({
            args: { callId },
            ctx: { ...brunoCtx, orgId: "another-workspace" },
          }),
        );

        expect(foreign).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing for a call that does not exist",
    Effect.fn(
      function* () {
        const missing = yield* runZQL(
          callQueries.reference.fn({ args: { callId: createId() }, ctx: brunoCtx }),
        );

        expect(missing).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("calls.forTeam", () => {
  it.effect(
    "returns the circle's calls except cancelled ones to a member and nothing to a non-member",
    Effect.fn(
      function* () {
        const liveId = yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "live",
        });
        const scheduledId = yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "scheduled",
        });
        const endedId = yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "ended",
        });
        yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "cancelled",
        });
        yield* seedCall({ postId: testPostId(0), teamId: FRENS_TEAM_ID, status: "live" });

        const calls = yield* runZQL(
          callQueries.forTeam.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: brunoCtx }),
        );
        const outsider = yield* runZQL(
          callQueries.forTeam.fn({ args: { teamId: FRENS_TEAM_ID }, ctx: fabiaCtx }),
        );

        expect(calls.map(({ id }) => id).sort()).toStrictEqual(
          [liveId, scheduledId, endedId].sort(),
        );
        expect(outsider).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("calls.upcomingForMember", () => {
  const NOW_MS = Date.UTC(2026, 8, 24, 12, 0);
  const DAY_MS = 86_400_000;
  const window = { nowMs: NOW_MS, untilMs: NOW_MS + 7 * DAY_MS };

  it.effect(
    "returns live calls and scheduled calls inside the window across the member's circles",
    Effect.fn(
      function* () {
        const liveId = yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "live",
        });
        const laterId = yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "scheduled",
          scheduledFor: NOW_MS + 2 * DAY_MS,
        });
        const soonId = yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "scheduled",
          scheduledFor: NOW_MS + DAY_MS,
          title: "Pricing review",
        });
        yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "scheduled",
          scheduledFor: NOW_MS + 8 * DAY_MS,
        });
        yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "scheduled",
          scheduledFor: NOW_MS - DAY_MS,
        });
        yield* seedCall({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "cancelled",
          scheduledFor: NOW_MS + DAY_MS,
        });

        const calls = yield* runZQL(
          callQueries.upcomingForMember.fn({ args: window, ctx: fabiaCtx }),
        );
        const soon = calls.find(({ id }) => id === soonId);

        expect(calls.map(({ id }) => id).sort()).toStrictEqual([liveId, laterId, soonId].sort());
        expect(soon?.title).toBe("Pricing review");
        expect(soon?.post?.id).toBe(ALL_HANDS_DISCUSSION_POST_ID);
        expect(soon?.team?.id).toBe(ALL_HANDS_TEAM_ID);
        expect(soon?.participants[0]?.rsvp).toBe("maybe");
        expect(soon?.invites[0]?.rsvp).toBe("going");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "hides calls in circles the member is not in",
    Effect.fn(
      function* () {
        yield* seedCall({ postId: testPostId(0), teamId: FRENS_TEAM_ID, status: "live" });
        yield* seedCall({
          postId: testPostId(0),
          teamId: FRENS_TEAM_ID,
          status: "scheduled",
          scheduledFor: NOW_MS + DAY_MS,
        });

        const calls = yield* runZQL(
          callQueries.upcomingForMember.fn({ args: window, ctx: fabiaCtx }),
        );

        expect(calls).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
