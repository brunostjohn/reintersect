import { RateLimiter } from "@effect/experimental";
import {
  HttpApi,
  HttpApiBuilder,
  HttpServer,
  HttpServerRequest,
  HttpServerResponse,
} from "@effect/platform";
import { expect, layer } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CallSchedulerLive } from "@reintersect/background-jobs";
import {
  BackgroundJobsTest,
  TestLayer as BackgroundJobsTestLayer,
} from "@reintersect/background-jobs/test";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  evictPublicRsvps,
  hashSecret,
  PublicRsvpQueries,
  publicRsvpInviteKey,
  publicRsvpPathsKey,
} from "@reintersect/effect/calls";
import { AnalyticsTestLayer, RedisTestLayer, runRedisCommand } from "@reintersect/effect/test";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Layer } from "effect";
import { PostgresTestLayer } from "#__test__/postgres";
import { CallRsvpApi } from "#api";
import { seedCall } from "./callTestFixtures";
import { CallRsvpApiLive } from "./rsvp";

const STARTS_AT = new Date("2100-01-01T15:00:00.000Z");
const CLIENT_ADDRESS = "203.0.113.7";

const RsvpApiLayer = HttpApiBuilder.api(HttpApi.make("Api").add(CallRsvpApi)).pipe(
  Layer.provide(CallRsvpApiLive),
  Layer.provideMerge(HttpApiBuilder.Router.Live),
  Layer.provideMerge(HttpApiBuilder.Middleware.layer),
);

const TestLayer = Layer.mergeAll(
  PublicRsvpQueries.Default.pipe(Layer.provideMerge(PostgresTestLayer)),
  RedisTestLayer,
  AnalyticsTestLayer,
  CallSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const sendRaw = (request: Request) =>
  Effect.gen(function* () {
    const app = yield* HttpApiBuilder.httpApp.pipe(Effect.provide(RsvpApiLayer));

    const response = yield* app.pipe(
      Effect.provideService(
        HttpServerRequest.HttpServerRequest,
        HttpServerRequest.fromWeb(request),
      ),
      Effect.provide(HttpServer.layerContext),
    );

    return HttpServerResponse.toWeb(response);
  }).pipe(Effect.scoped);

const send = (request: Request) =>
  Effect.flatMap(sendRaw(request), (web) =>
    Effect.promise(async () => ({ status: web.status, body: await web.json() })),
  );

const getCalendar = (token: string) =>
  Effect.flatMap(
    sendRaw(
      new Request(`http://backend.test/call-rsvp/${encodeURIComponent(token)}/invite.ics`, {
        headers: { "x-forwarded-for": CLIENT_ADDRESS },
      }),
    ),
    (web) =>
      Effect.promise(async () => ({
        status: web.status,
        headers: {
          contentType: web.headers.get("content-type"),
          disposition: web.headers.get("content-disposition"),
          cacheControl: web.headers.get("cache-control"),
        },
        text: (await web.text()).replace(/\r?\n[ \t]/g, ""),
      })),
  );

const getRsvp = (token: string) =>
  send(
    new Request(`http://backend.test/call-rsvp/${encodeURIComponent(token)}`, {
      headers: { "x-forwarded-for": CLIENT_ADDRESS },
    }),
  );

const postRsvp = (inviteToken: string, response: "going" | "maybe" | "declined") =>
  send(
    new Request("http://backend.test/call-rsvp", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": CLIENT_ADDRESS },
      body: JSON.stringify({ inviteToken, response }),
    }),
  );

interface SeedInviteOptions {
  readonly status?: "scheduled" | "live" | "ended" | "cancelled";
  readonly inviteCancelled?: boolean;
}

const seedInvite = Effect.fn("test.seedRsvpInvite")(function* ({
  status = "scheduled",
  inviteCancelled = false,
}: SeedInviteOptions = {}) {
  const db = yield* PrismaService;

  const callId = createId();
  const token = `rsvp-${createId()}-${createId()}`;

  yield* seedCall({ callId, status, scheduledFor: STARTS_AT });
  yield* db.callInvite.create({
    data: {
      callId,
      email: `guest-${callId}@example.com`,
      invitedById: BRUNO_MEMBER_ID,
      tokenHash: hashSecret(token),
      sentAt: new Date(0),
      cancelledAt: inviteCancelled ? new Date(0) : null,
    },
  });

  return { callId, token };
});

const revalidationsFor = Effect.fn("test.revalidationsFor")(function* (callId: string) {
  const { getScheduledJobs } = yield* BackgroundJobsTest;

  return Array.filter(
    yield* getScheduledJobs,
    ({ jobId, payload }) =>
      jobId === "revalidate-public-recaps" &&
      JSON.stringify(payload) === JSON.stringify({ callIds: [callId] }),
  );
});

layer(TestLayer, { timeout: "180 seconds" })("GET /call-rsvp/:token", (it) => {
  it.effect("serves the invite page data and caches it per token", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { callId, token } = yield* seedInvite();
      const { status, body } = yield* getRsvp(token);
      const inviter = yield* db.member.findUniqueOrThrow({
        where: { id: BRUNO_MEMBER_ID },
        include: { user: true },
      });
      const organization = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
      });
      const [cached, paths] = yield* runRedisCommand((redis) =>
        Promise.all([
          redis.exists(publicRsvpInviteKey(hashSecret(token))),
          redis.smembers(publicRsvpPathsKey(callId)),
        ]),
      );

      expect(status).toBe(200);
      expect(body).toStrictEqual({
        call: {
          title: null,
          workspaceName: organization.name,
          workspaceLogo: organization.logo,
          workspaceLogoTransformedAt: organization.imageTransformedAt?.getTime() ?? null,
          scheduledFor: STARTS_AT.getTime(),
          endsAt: STARTS_AT.getTime() + 30 * 60_000,
          status: "scheduled",
          shareToken: `${callId}-share`,
        },
        inviter: {
          id: BRUNO_MEMBER_ID,
          name: userDisplayName(inviter.user),
          image: inviter.user.image,
          imageTransformedAt: inviter.user.imageTransformedAt?.getTime() ?? null,
        },
        invite: { email: `guest-${callId}@example.com`, rsvp: null, closed: false },
      });
      expect(cached).toBe(1);
      expect(paths).toStrictEqual([token]);
    }),
  );

  it.effect("answers 404 CallLinkInvalidError for an unknown token", () =>
    Effect.gen(function* () {
      const unknown = yield* getRsvp(`unknown-${createId()}`);

      expect(unknown).toStrictEqual({
        status: 404,
        body: { _tag: "CallLinkInvalidError", reason: "unknown" },
      });
    }),
  );

  it.effect("closes the answer for a live, ended or cancelled call and a cancelled invite", () =>
    Effect.gen(function* () {
      const cases = yield* Effect.forEach(
        [
          { status: "live" as const },
          { status: "ended" as const },
          { status: "cancelled" as const },
          { inviteCancelled: true },
        ],
        (options) =>
          Effect.flatMap(seedInvite(options), ({ token }) =>
            Effect.map(getRsvp(token), ({ status, body }) => ({
              status,
              callStatus: body.call.status,
              closed: body.invite.closed,
            })),
          ),
      );

      expect(cases).toStrictEqual([
        { status: 200, callStatus: "live", closed: true },
        { status: 200, callStatus: "ended", closed: true },
        { status: 200, callStatus: "cancelled", closed: true },
        { status: 200, callStatus: "scheduled", closed: true },
      ]);
    }),
  );

  it.effect("serves the cached page until an answer or an eviction refreshes it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { callId, token } = yield* seedInvite();

      yield* getRsvp(token);
      yield* db.callInvite.updateMany({ where: { callId }, data: { rsvp: "maybe" } });

      const cached = yield* getRsvp(token);

      yield* evictPublicRsvps(callId);

      const evicted = yield* getRsvp(token);
      const recorded = yield* postRsvp(token, "declined");
      const answered = yield* getRsvp(token);

      expect(cached.body.invite.rsvp).toBeNull();
      expect(evicted.body.invite.rsvp).toBe("maybe");
      expect(recorded.status).toBe(200);
      expect(answered.body.invite.rsvp).toBe("declined");
      expect(yield* revalidationsFor(callId)).toHaveLength(1);
    }),
  );

  it.effect("limits reads per token, not per client address", () =>
    Effect.gen(function* () {
      const busy = `busy-${createId()}`;

      const reads = yield* Effect.forEach(Array.range(1, 121), () =>
        Effect.map(getRsvp(busy), ({ status }) => status),
      );
      const other = yield* getRsvp(`other-${createId()}`);

      expect(Array.dedupe(reads.slice(0, 120))).toStrictEqual([404]);
      expect(reads[120]).toBe(429);
      expect(other.status).toBe(404);
    }),
  );
});

layer(TestLayer, { timeout: "180 seconds" })("POST /call-rsvp rate limit", (it) => {
  it.effect("gives each invite token its own bucket behind one address", () =>
    Effect.gen(function* () {
      const first = yield* seedInvite();
      const second = yield* seedInvite();

      const answers = yield* Effect.forEach(Array.range(1, 31), (index) =>
        Effect.map(
          postRsvp(first.token, index % 2 === 0 ? "going" : "maybe"),
          ({ status }) => status,
        ),
      );
      const neighbour = yield* postRsvp(second.token, "going");

      expect(Array.dedupe(answers.slice(0, 30))).toStrictEqual([200]);
      expect(answers[30]).toBe(429);
      expect(neighbour.status).toBe(200);
    }),
  );
});

layer(TestLayer, { timeout: "180 seconds" })("GET /call-rsvp/:token/invite.ics", (it) => {
  it.effect("serves the emailed calendar request for a scheduled invite", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const { callId, token } = yield* seedInvite();

      const calendar = yield* getCalendar(token);
      const { organization } = yield* db.call.findUniqueOrThrow({
        where: { id: callId },
        select: { organization: { select: { name: true } } },
      });

      expect(calendar.status).toBe(200);
      expect(calendar.headers).toStrictEqual({
        contentType: "text/calendar; charset=utf-8",
        disposition: 'attachment; filename="invite.ics"',
        cacheControl: "private, no-store",
      });
      expect(calendar.text).toContain("METHOD:REQUEST");
      expect(calendar.text).toContain(`UID:${callId}@reintersect.com`);
      expect(calendar.text).toContain("SEQUENCE:0");
      expect(calendar.text).toContain("STATUS:CONFIRMED");
      expect(calendar.text).toContain(`SUMMARY:Meeting with ${organization.name}`);
      expect(calendar.text).not.toContain("Launch plan");
      expect(calendar.text).toContain(
        'ORGANIZER;CN="Reintersect":MAILTO:calls@rsvp.reintersect.com',
      );
      expect(calendar.text).toContain(`mailto:guest-${callId}@example.com`);
      expect(calendar.text).toContain(`/call/${callId}-share?invite=${encodeURIComponent(token)}`);
    }),
  );

  it.effect("serves the cancellation once the call or the invite is cancelled", () =>
    Effect.gen(function* () {
      const cancelledCall = yield* seedInvite({ status: "cancelled" });
      const cancelledInvite = yield* seedInvite({ inviteCancelled: true });

      const calendars = yield* Effect.forEach([cancelledCall, cancelledInvite], ({ token }) =>
        getCalendar(token),
      );

      expect(Array.map(calendars, ({ status }) => status)).toStrictEqual([200, 200]);
      Array.forEach(calendars, ({ text }) => {
        expect(text).toContain("METHOD:CANCEL");
        expect(text).toContain("STATUS:CANCELLED");
        expect(text).toContain("SEQUENCE:1");
      });
      expect(calendars[0]?.text).toContain(`UID:${cancelledCall.callId}@reintersect.com`);
    }),
  );

  it.effect("answers 404 for a live or ended call and CallLinkInvalidError for a stranger", () =>
    Effect.gen(function* () {
      const live = yield* seedInvite({ status: "live" });
      const ended = yield* seedInvite({ status: "ended" });

      const closed = yield* Effect.forEach([live, ended], ({ token }) =>
        Effect.flatMap(
          sendRaw(new Request(`http://backend.test/call-rsvp/${token}/invite.ics`)),
          (web) => Effect.promise(async () => ({ status: web.status, body: await web.json() })),
        ),
      );
      const unknown = yield* sendRaw(
        new Request(`http://backend.test/call-rsvp/unknown-${createId()}/invite.ics`),
      ).pipe(Effect.flatMap((web) => Effect.promise(() => web.json())));

      expect(closed).toStrictEqual([
        { status: 404, body: { _tag: "CallRsvpCalendarUnavailableError" } },
        { status: 404, body: { _tag: "CallRsvpCalendarUnavailableError" } },
      ]);
      expect(unknown).toStrictEqual({ _tag: "CallLinkInvalidError", reason: "unknown" });
    }),
  );

  it.effect("shares the per-token read limit with the page", () =>
    Effect.gen(function* () {
      const { token } = yield* seedInvite();

      yield* Effect.forEach(Array.range(1, 119), () => getRsvp(token), { discard: true });

      const last = yield* getCalendar(token);
      const limited = yield* getCalendar(token);

      expect(last.status).toBe(200);
      expect(limited.status).toBe(429);
    }),
  );
});
