import { createHmac } from "node:crypto";
import { RateLimiter } from "@effect/experimental";
import {
  HttpApi,
  HttpApiBuilder,
  HttpServer,
  HttpServerRequest,
  HttpServerResponse,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { hashSecret, PublicRsvpQueries } from "@reintersect/effect/calls";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { ConfigProvider, Effect, Layer } from "effect";
import { CallRsvpApi } from "#api";
import { CallRoutesTestLayer, seedCall } from "./callTestFixtures";
import { CALL_RSVP_SIGNATURE_HEADER, CallRsvpApiLive } from "./rsvp";

const SECRET = "inbound-test-secret";
const INVITE_TOKEN = "invite-token-for-rsvp";
const GUEST_EMAIL = "guest@example.com";
const STARTS_AT = new Date("2100-01-01T15:00:00.000Z");

const RsvpApiLayer = HttpApiBuilder.api(HttpApi.make("Api").add(CallRsvpApi)).pipe(
  Layer.provide(CallRsvpApiLive),
  Layer.provideMerge(HttpApiBuilder.Router.Live),
  Layer.provideMerge(HttpApiBuilder.Middleware.layer),
);

const TestLayer = Layer.mergeAll(
  CallRoutesTestLayer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  Layer.succeed(PublicRsvpQueries, { inviteByTokenHash: () => Effect.succeed([]) } as never),
);

const revalidations = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (jobs) =>
    jobs.filter(({ jobId }) => jobId === "revalidate-public-recaps"),
  ),
);

const TestConfig = ConfigProvider.fromMap(
  new Map([
    ["CALL_RSVP_INBOUND_SECRET", SECRET],
    ["APP_STAGE", "dev"],
  ]),
);

const provideRsvp = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(Effect.withConfigProvider(TestConfig), Effect.provide(TestLayer));

const send = (request: Request) =>
  Effect.gen(function* () {
    const app = yield* HttpApiBuilder.httpApp.pipe(Effect.provide(RsvpApiLayer));

    const response = yield* app.pipe(
      Effect.provideService(
        HttpServerRequest.HttpServerRequest,
        HttpServerRequest.fromWeb(request),
      ),
      Effect.provide(HttpServer.layerContext),
    );
    const web = HttpServerResponse.toWeb(response);

    return { status: web.status, body: yield* Effect.promise(() => web.json()) };
  }).pipe(Effect.scoped);

const postJson = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  send(
    new Request(`http://backend.test${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );

const sign = (body: string) => createHmac("sha256", SECRET).update(body).digest("hex");

const postCalendarReply = (reply: Record<string, unknown>) => {
  const body = JSON.stringify(reply);

  return send(
    new Request("http://backend.test/call-rsvp/calendar", {
      method: "POST",
      headers: { "content-type": "application/json", [CALL_RSVP_SIGNATURE_HEADER]: sign(body) },
      body,
    }),
  );
};

interface SeedRsvpCallOptions {
  readonly status?: "scheduled" | "live" | "ended" | "cancelled";
  readonly inviteCancelled?: boolean;
}

const seedRsvpCall = Effect.fn("test.seedRsvpCall")(function* ({
  status = "scheduled",
  inviteCancelled = false,
}: SeedRsvpCallOptions = {}) {
  const db = yield* PrismaService;

  const callId = createId();
  const inviteId = createId();
  const token = `${INVITE_TOKEN}-${callId}`;

  yield* seedCall({ callId, status, scheduledFor: STARTS_AT });
  yield* db.callInvite.create({
    data: {
      id: inviteId,
      callId,
      email: GUEST_EMAIL,
      invitedById: BRUNO_MEMBER_ID,
      tokenHash: hashSecret(token),
      sentAt: new Date(0),
      cancelledAt: inviteCancelled ? new Date(0) : null,
    },
  });
  yield* db.callParticipant.createMany({
    data: [
      {
        id: `${callId}-guest`,
        callId,
        kind: "guest",
        identity: `guest:${callId}-guest`,
        guestName: "Greta Guest",
        inviteId,
      },
      {
        id: `${callId}-fabia`,
        callId,
        kind: "member",
        identity: `member:${FABIA_MEMBER_ID}`,
        memberId: FABIA_MEMBER_ID,
        invitedAt: new Date(0),
      },
    ],
  });

  return { callId, inviteId, token };
});

const loadRsvps = Effect.fn("test.loadRsvps")(function* (callId: string) {
  const db = yield* PrismaService;

  const invite = yield* db.callInvite.findFirstOrThrow({ where: { callId } });
  const participants = yield* db.callParticipant.findMany({ where: { callId } });

  return {
    invite: { rsvp: invite.rsvp, rsvpSource: invite.rsvpSource },
    guest: participants.find(({ kind }) => kind === "guest")?.rsvp ?? null,
    member: participants.find(({ kind }) => kind === "member")?.rsvp ?? null,
  };
});

describe("POST /call-rsvp", () => {
  it.effect("records the answer on the invite and its guest, then reports the call", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { callId, token } = yield* seedRsvpCall();
      const response = yield* postJson("/call-rsvp", { inviteToken: token, response: "maybe" });

      expect(response).toStrictEqual({
        status: 200,
        body: {
          title: null,
          scheduledFor: STARTS_AT.getTime(),
          response: "maybe",
          shareToken: `${callId}-share`,
        },
      });
      expect(yield* loadRsvps(callId)).toStrictEqual({
        invite: { rsvp: "maybe", rsvpSource: "email" },
        guest: "maybe",
        member: null,
      });
      expect(yield* revalidations).toEqual([
        expect.objectContaining({ payload: { callIds: [callId] } }),
      ]);
      expect(yield* posthog.getCapturedEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            event: "call_rsvp_recorded",
            properties: expect.objectContaining({
              call_id: callId,
              participant_kind: "guest",
              response: "maybe",
              source: "email",
            }),
          }),
        ]),
      );
    }).pipe(provideRsvp),
  );

  it.effect("refuses an unknown token and a revoked invite", () =>
    Effect.gen(function* () {
      const { callId } = yield* seedRsvpCall();
      const revoked = yield* seedRsvpCall({ inviteCancelled: true });

      const unknown = yield* postJson("/call-rsvp", { inviteToken: "nope", response: "going" });
      const cancelled = yield* postJson("/call-rsvp", {
        inviteToken: revoked.token,
        response: "going",
      });

      expect(unknown).toMatchObject({
        status: 404,
        body: { _tag: "CallLinkInvalidError", reason: "unknown" },
      });
      expect(cancelled).toMatchObject({ status: 404, body: { reason: "inviteRevoked" } });
      expect((yield* loadRsvps(callId)).invite.rsvp).toBeNull();
      expect((yield* loadRsvps(revoked.callId)).invite.rsvp).toBeNull();
    }).pipe(provideRsvp),
  );

  it.effect("refuses answers once the call is no longer scheduled", () =>
    Effect.gen(function* () {
      const cancelled = yield* seedRsvpCall({ status: "cancelled" });
      const ended = yield* seedRsvpCall({ status: "ended" });

      const onCancelled = yield* postJson("/call-rsvp", {
        inviteToken: cancelled.token,
        response: "going",
      });
      const onEnded = yield* postJson("/call-rsvp", {
        inviteToken: ended.token,
        response: "declined",
      });

      expect(onCancelled).toMatchObject({
        status: 409,
        body: { _tag: "CallRsvpClosedError", reason: "cancelled" },
      });
      expect(onEnded).toMatchObject({ status: 409, body: { reason: "ended" } });
      expect((yield* loadRsvps(ended.callId)).guest).toBeNull();
    }).pipe(provideRsvp),
  );
});

describe("POST /call-rsvp/calendar", () => {
  it.effect("matches a guest invite by email regardless of case", () =>
    Effect.gen(function* () {
      const { callId } = yield* seedRsvpCall();

      const response = yield* postCalendarReply({
        uid: `${callId}@reintersect.com`,
        email: "Guest@Example.com",
        partstat: "ACCEPTED",
        receivedAt: 1000,
      });

      expect(response).toStrictEqual({ status: 200, body: { status: "ok" } });
      expect(yield* loadRsvps(callId)).toStrictEqual({
        invite: { rsvp: "going", rsvpSource: "calendar" },
        guest: "going",
        member: null,
      });
      expect(yield* revalidations).toEqual([
        expect.objectContaining({ payload: { callIds: [callId] } }),
      ]);
    }).pipe(provideRsvp),
  );

  it.effect("matches an invited member by their account email", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { callId } = yield* seedRsvpCall();
      const fabia = yield* db.member.findUniqueOrThrow({
        where: { id: FABIA_MEMBER_ID },
        include: { user: true },
      });
      const response = yield* postCalendarReply({
        uid: `${callId}@reintersect.com`,
        email: fabia.user.email,
        partstat: "DECLINED",
        receivedAt: 1000,
      });

      expect(response.status).toBe(200);
      expect(yield* loadRsvps(callId)).toMatchObject({ member: "declined", guest: null });
      expect(yield* revalidations).toEqual([]);
      expect(yield* posthog.getCapturedEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            event: "call_rsvp_recorded",
            properties: expect.objectContaining({
              call_id: callId,
              participant_kind: "member",
              response: "declined",
              source: "calendar",
            }),
          }),
        ]),
      );
    }).pipe(provideRsvp),
  );

  it.effect("answers 404 for an unknown attendee or call without writing anything", () =>
    Effect.gen(function* () {
      const { callId } = yield* seedRsvpCall();

      const stranger = yield* postCalendarReply({
        uid: `${callId}@reintersect.com`,
        email: "stranger@example.com",
        partstat: "ACCEPTED",
        receivedAt: 1000,
      });
      const foreign = yield* postCalendarReply({
        uid: "someone-else@google.com",
        email: GUEST_EMAIL,
        partstat: "ACCEPTED",
        receivedAt: 1000,
      });

      expect(stranger).toMatchObject({
        status: 404,
        body: { _tag: "CallRsvpAttendeeNotFoundError" },
      });
      expect(foreign.status).toBe(404);
      expect(yield* loadRsvps(callId)).toStrictEqual({
        invite: { rsvp: null, rsvpSource: null },
        guest: null,
        member: null,
      });
    }).pipe(provideRsvp),
  );

  it.effect("refuses a missing, wrong or stale signature", () =>
    Effect.gen(function* () {
      const { callId } = yield* seedRsvpCall();
      const reply = {
        uid: `${callId}@reintersect.com`,
        email: GUEST_EMAIL,
        partstat: "ACCEPTED",
        receivedAt: 1000,
      };

      const missing = yield* postJson("/call-rsvp/calendar", reply);
      const wrong = yield* postJson("/call-rsvp/calendar", reply, {
        [CALL_RSVP_SIGNATURE_HEADER]: sign("something else"),
      });
      const stale = yield* postCalendarReply({ ...reply, receivedAt: 1000 + 86_400_000 });

      expect(missing).toMatchObject({ status: 401, body: { reason: "missing" } });
      expect(wrong).toMatchObject({ status: 401, body: { reason: "mismatch" } });
      expect(stale).toMatchObject({ status: 401, body: { reason: "stale" } });
      expect((yield* loadRsvps(callId)).invite.rsvp).toBeNull();
    }).pipe(provideRsvp),
  );
});
