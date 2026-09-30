import { expect, layer } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CALL_SUMMARY_SCHEMA_VERSION, type CallSummary } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  BRUNO_RE_USER_ID,
  BRUNO_USER_ID,
  FABIA_USER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { hashSecret, PublicRecapQueries } from "@reintersect/effect/calls";
import { AnalyticsTestLayer, PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Layer, Option } from "effect";
import { PostgresTestLayer } from "#__test__/postgres";
import { seedCall } from "./callTestFixtures";
import { readRecapViewer, readRsvpViewer } from "./viewerCall";

const NOW_MS = Date.now();
const DAY_MS = 24 * 60 * 60_000;
const RECAP_TOKEN_LENGTH = 43;

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Launch moves to Thursday",
  overview: { text: "The team agreed to launch on Thursday.", cites: [] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [],
  topics: [],
};

const TestLayer = Layer.mergeAll(
  PublicRecapQueries.Default.pipe(Layer.provideMerge(PostgresTestLayer)),
  RedisTestLayer,
  AnalyticsTestLayer,
);

const tokenFor = (id: string) => id.padEnd(RECAP_TOKEN_LENGTH, "x");

const LAUNCH_CREW = { name: "Launch crew", emoji: "🚀" };

const seedLaunchCall = Effect.gen(function* () {
  const db = yield* PrismaService;

  const callId = createId();
  const slug = `launch-${callId}`;
  const team = yield* db.team.create({
    data: {
      ...LAUNCH_CREW,
      slug,
      orgId: REINTERSECT_ORG_ID,
      teamMembers: {
        create: [
          { memberId: BRUNO_MEMBER_ID, role: "owner" },
          { memberId: BRUNO_RE_MEMBER_ID, role: "member" },
          { memberId: AUSTIN_MEMBER_ID, role: "member", disabled: true },
        ],
      },
    },
  });
  const call = yield* seedCall({
    callId,
    status: "ended",
    teamId: team.id,
    startedAt: new Date(NOW_MS - DAY_MS),
  });

  return { callId, postId: call.postId, slug };
});

const seedSharedRecap = Effect.gen(function* () {
  const db = yield* PrismaService;

  const seeded = yield* seedLaunchCall;
  const token = tokenFor(seeded.callId);

  yield* db.call.update({
    where: { id: seeded.callId },
    data: {
      processingStatus: "ready",
      summary: SUMMARY,
      endedAt: new Date(NOW_MS - DAY_MS + 60_000),
      recapShareToken: token,
    },
  });

  return { ...seeded, token };
});

const seedInvite = Effect.gen(function* () {
  const db = yield* PrismaService;

  const seeded = yield* seedLaunchCall;
  const token = tokenFor(`invite${seeded.callId}`);

  yield* db.callInvite.create({
    data: {
      callId: seeded.callId,
      email: `greta-${seeded.callId}@example.com`,
      invitedById: BRUNO_MEMBER_ID,
      tokenHash: hashSecret(token),
    },
  });

  return { ...seeded, token };
});

interface SeededCall {
  readonly slug: string;
  readonly postId: string;
  readonly callId: string;
}

const recapPath = ({ slug, postId, callId }: SeededCall) =>
  `/circles/${slug}/conversation/${postId}/call/${callId}/summary?source=share`;

const bannerEventsFor = (callId: string) =>
  Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
    Effect.map(
      Array.filter(
        ({ event, properties }) =>
          event === "call_share_banner_shown" && properties?.call_id === callId,
      ),
    ),
  );

const inReintersect = Option.some(REINTERSECT_ORG_ID);

layer(TestLayer, { timeout: "180 seconds" })("a signed-in viewer on a share page", (it) => {
  it.effect("offers an active circle member the in-app recap and counts the banner once", () =>
    Effect.gen(function* () {
      const recap = yield* seedSharedRecap;

      const answer = yield* readRecapViewer({
        token: recap.token,
        userId: BRUNO_USER_ID,
        workspaceId: inReintersect,
        nowMs: NOW_MS,
      });
      const events = yield* bannerEventsFor(recap.callId);

      expect(answer).toEqual({
        member: true,
        url: new URL(recapPath(recap), appUrl).toString(),
        circle: LAUNCH_CREW,
        workspace: null,
      });
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        distinctId: BRUNO_USER_ID,
        properties: expect.objectContaining({
          call_id: recap.callId,
          banner_surface: "recap",
          other_workspace: false,
        }),
      });
    }),
  );

  it.effect("switches workspace first when the call is in another of the viewer's workspaces", () =>
    Effect.gen(function* () {
      const recap = yield* seedSharedRecap;

      const elsewhere = yield* readRecapViewer({
        token: recap.token,
        userId: BRUNO_USER_ID,
        workspaceId: Option.some(SANDBOX_ORG_ID),
        nowMs: NOW_MS,
      });
      const none = yield* readRecapViewer({
        token: recap.token,
        userId: BRUNO_USER_ID,
        workspaceId: Option.none(),
        nowMs: NOW_MS,
      });
      const switchUrl = new URL(
        `/open/${REINTERSECT_ORG_ID}${recapPath(recap)}`,
        appUrl,
      ).toString();

      expect(elsewhere).toEqual({
        member: true,
        url: switchUrl,
        circle: LAUNCH_CREW,
        workspace: { name: "Reintersect" },
      });
      expect(none).toEqual(elsewhere);
      expect(yield* bannerEventsFor(recap.callId)).toEqual([
        expect.objectContaining({
          properties: expect.objectContaining({ banner_surface: "recap", other_workspace: true }),
        }),
        expect.objectContaining({
          properties: expect.objectContaining({ banner_surface: "recap", other_workspace: true }),
        }),
      ]);
    }),
  );

  it.effect("offers a member the call while its recap is still being written", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedLaunchCall;
      const token = tokenFor(seeded.callId);

      yield* db.call.update({
        where: { id: seeded.callId },
        data: { processingStatus: "summarizing", recapShareToken: token },
      });

      const member = yield* readRecapViewer({
        token,
        userId: BRUNO_USER_ID,
        workspaceId: inReintersect,
        nowMs: NOW_MS,
      });
      const outsider = yield* readRecapViewer({
        token,
        userId: FABIA_USER_ID,
        workspaceId: inReintersect,
        nowMs: NOW_MS,
      });

      expect(member).toMatchObject({ member: true, url: new URL(recapPath(seeded), appUrl).href });
      expect(outsider).toEqual({ member: false });
    }),
  );

  it.effect("answers not a member for anyone outside the circle, and counts nothing", () =>
    Effect.gen(function* () {
      const recap = yield* seedSharedRecap;

      const outsider = yield* readRecapViewer({
        token: recap.token,
        userId: FABIA_USER_ID,
        workspaceId: inReintersect,
        nowMs: NOW_MS,
      });
      const disabled = yield* readRecapViewer({
        token: recap.token,
        userId: AUSTIN_USER_ID,
        workspaceId: inReintersect,
        nowMs: NOW_MS,
      });

      expect(outsider).toEqual({ member: false });
      expect(disabled).toEqual({ member: false });
      expect(yield* bannerEventsFor(recap.callId)).toEqual([]);
    }),
  );

  it.effect("answers not a member for a deactivated workspace member", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const recap = yield* seedSharedRecap;

      const answer = yield* db.member
        .update({ where: { id: BRUNO_RE_MEMBER_ID }, data: { deactivated: true } })
        .pipe(
          Effect.zipRight(
            readRecapViewer({
              token: recap.token,
              userId: BRUNO_RE_USER_ID,
              workspaceId: inReintersect,
              nowMs: NOW_MS,
            }),
          ),
          Effect.ensuring(
            db.member
              .update({ where: { id: BRUNO_RE_MEMBER_ID }, data: { deactivated: false } })
              .pipe(Effect.orDie),
          ),
        );

      expect(answer).toEqual({ member: false });
    }),
  );

  it.effect("answers not a member for an unknown, malformed or unshared token", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const recap = yield* seedSharedRecap;

      const unknown = yield* readRecapViewer({
        token: tokenFor(createId()),
        userId: BRUNO_USER_ID,
        workspaceId: inReintersect,
        nowMs: NOW_MS,
      });
      const malformed = yield* readRecapViewer({
        token: "not-a-token",
        userId: BRUNO_USER_ID,
        workspaceId: inReintersect,
        nowMs: NOW_MS,
      });

      yield* db.call.update({ where: { id: recap.callId }, data: { recapShareToken: null } });

      const unshared = yield* readRecapViewer({
        token: recap.token,
        userId: BRUNO_USER_ID,
        workspaceId: inReintersect,
        nowMs: NOW_MS,
      });

      expect(unknown).toEqual({ member: false });
      expect(malformed).toEqual({ member: false });
      expect(unshared).toEqual({ member: false });
    }),
  );

  it.effect("points a member on an invite at the call's card in the conversation", () =>
    Effect.gen(function* () {
      const invite = yield* seedInvite;

      const member = yield* readRsvpViewer({
        token: invite.token,
        userId: BRUNO_USER_ID,
        workspaceId: inReintersect,
      });
      const outsider = yield* readRsvpViewer({
        token: invite.token,
        userId: FABIA_USER_ID,
        workspaceId: inReintersect,
      });
      const unknown = yield* readRsvpViewer({
        token: tokenFor(createId()),
        userId: BRUNO_USER_ID,
        workspaceId: inReintersect,
      });

      expect(member).toEqual({
        member: true,
        url: new URL(
          `/circles/${invite.slug}/conversation/${invite.postId}?call=${invite.callId}`,
          appUrl,
        ).toString(),
        circle: LAUNCH_CREW,
        workspace: null,
      });
      expect(outsider).toEqual({ member: false });
      expect(unknown).toEqual({ member: false });
      expect(yield* bannerEventsFor(invite.callId)).toEqual([
        expect.objectContaining({
          properties: expect.objectContaining({ banner_surface: "rsvp", other_workspace: false }),
        }),
      ]);
    }),
  );

  it.effect("still offers the call when the analytics capture fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const recap = yield* seedSharedRecap;

      yield* posthog.failCaptures;

      const answer = yield* readRecapViewer({
        token: recap.token,
        userId: BRUNO_USER_ID,
        workspaceId: inReintersect,
        nowMs: NOW_MS,
      }).pipe(Effect.ensuring(posthog.resetFailures));

      expect(answer).toMatchObject({ member: true, circle: LAUNCH_CREW });
    }),
  );
});
