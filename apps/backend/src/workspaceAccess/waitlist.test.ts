import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { seedUser } from "./testFixtures";
import { joinWaitlist, markApproved } from "./waitlist";

const TestLayer = createServerTestLayer({ seed: true });

const NOW = Date.parse("2026-10-07T12:00:00.000Z");

const LANDING_SIGNUP_AT = new Date("2026-01-01T00:00:00.000Z");

const waitlistRows = Effect.flatMap(PrismaService, (db) =>
  db.waitlist.findMany({
    select: {
      id: true,
      email: true,
      userId: true,
      name: true,
      source: true,
      createdAt: true,
      accepted: true,
      acceptedAt: true,
      approvedVia: true,
    },
  }),
);

const scheduledStreamEvents = Effect.gen(function* () {
  const scheduled = yield* BackgroundJobsTest;

  const jobs = yield* scheduled.getScheduledJobs;

  return jobs.map(({ idempotencyKey, payload }) => ({ idempotencyKey, payload }));
});

const seedLandingRow = (email: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.waitlist.create({ data: { email, createdAt: LANDING_SIGNUP_AT }, select: { id: true } }),
  );

describe("joinWaitlist", () => {
  it.effect("adds a new person from the app and announces them once", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const userId = yield* seedUser("ana@acme.com");
      const user = { id: userId, email: "Ana@Acme.com", name: "Ana Ruiz" };

      const row = yield* joinWaitlist({ user });

      yield* joinWaitlist({ user });

      expect(yield* waitlistRows).toMatchObject([
        {
          id: row.id,
          email: "ana@acme.com",
          userId,
          name: "Ana Ruiz",
          source: "app",
          accepted: false,
        },
      ]);
      expect(yield* scheduledStreamEvents).toStrictEqual([
        {
          idempotencyKey: `waitlist:${row.id}:joined:1`,
          payload: { waitlistId: row.id, event: { _tag: "joined", via: "app" } },
        },
      ]);
      expect(yield* posthog.getCapturedEvents).toMatchObject([
        {
          event: "waitlist_joined",
          distinctId: userId,
          properties: { email_domain: "acme.com", has_landing_signup: false },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves a public email domain out of the analytics", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const userId = yield* seedUser("ana@gmail.com");

      yield* joinWaitlist({ user: { id: userId, email: "ana@gmail.com", name: "Ana Ruiz" } });

      const [captured] = yield* posthog.getCapturedEvents;

      expect(captured?.properties).not.toHaveProperty("email_domain");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("links a landing sign-up without losing its place in line", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { id } = yield* seedLandingRow("ana@acme.com");
      const userId = yield* seedUser("ana@acme.com");
      const user = { id: userId, email: "ana@acme.com", name: "Ana Ruiz" };

      yield* joinWaitlist({ user });
      yield* joinWaitlist({ user });

      expect(yield* waitlistRows).toMatchObject([
        { id, userId, name: "Ana Ruiz", source: "landing", createdAt: LANDING_SIGNUP_AT },
      ]);
      expect(yield* scheduledStreamEvents).toStrictEqual([
        {
          idempotencyKey: `waitlist:${id}:account_created:1`,
          payload: { waitlistId: id, event: { _tag: "account_created" } },
        },
      ]);
      expect(yield* posthog.getCapturedEvents).toMatchObject([
        { event: "waitlist_joined", properties: { has_landing_signup: true } },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("does not count someone Retool let in as joining the waitlist", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { id } = yield* db.waitlist.create({
        data: { email: "ana@acme.com", source: "retool", accepted: true },
        select: { id: true },
      });
      const userId = yield* seedUser("ana@acme.com");

      yield* joinWaitlist({ user: { id: userId, email: "ana@acme.com", name: "Ana Ruiz" } });

      expect(yield* waitlistRows).toMatchObject([{ id, userId, source: "retool", accepted: true }]);
      expect(yield* scheduledStreamEvents).toMatchObject([
        { payload: { event: { _tag: "account_created" } } },
      ]);
      expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("markApproved", () => {
  it.effect("approves a Connect arrival who was never on the waitlist", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const userId = yield* seedUser("bo@gmail.com");

      yield* markApproved({ userId, email: "Bo@Gmail.com", via: "connect" });

      const [row] = yield* waitlistRows;

      expect(row).toMatchObject({
        email: "bo@gmail.com",
        userId,
        source: "app",
        accepted: true,
        acceptedAt: new Date(NOW),
        approvedVia: "connect",
      });
      expect(yield* scheduledStreamEvents).toStrictEqual([
        {
          idempotencyKey: `waitlist:${row?.id}:approved:${NOW}`,
          payload: { waitlistId: row?.id, event: { _tag: "approved", via: "connect" } },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("approves a waiting landing sign-up for the reason it got in", () =>
    Effect.gen(function* () {
      const { id } = yield* seedLandingRow("bo@acme.com");
      const userId = yield* seedUser("bo@acme.com");

      yield* markApproved({ userId, email: "bo@acme.com", via: "email_domain" });

      expect(yield* waitlistRows).toMatchObject([
        { id, userId, source: "landing", accepted: true, approvedVia: "email_domain" },
      ]);
      expect(yield* scheduledStreamEvents).toMatchObject([
        { payload: { event: { _tag: "approved", via: "email_domain" } } },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves an earlier approval alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const userId = yield* seedUser("bo@gmail.com");
      const acceptedAt = new Date("2026-09-01T00:00:00.000Z");

      yield* db.waitlist.create({
        data: {
          email: "bo@gmail.com",
          userId,
          accepted: true,
          acceptedAt,
          approvedVia: "invite_code",
        },
      });
      yield* markApproved({ userId, email: "bo@gmail.com", via: "open_signup" });

      expect(yield* waitlistRows).toMatchObject([{ acceptedAt, approvedVia: "invite_code" }]);
      expect(yield* scheduledStreamEvents).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
