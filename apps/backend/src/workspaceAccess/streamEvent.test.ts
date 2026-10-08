import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { Effect, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { scheduleWaitlistStreamEvent } from "./streamEvent";

const TestLayer = createServerTestLayer({ seed: true });

const ACCEPTED_AT = Date.parse("2026-10-07T09:30:00.000Z");

const NOW = Date.parse("2026-10-07T12:00:00.000Z");

const seedWaitlistRow = (accepted: boolean) =>
  Effect.flatMap(PrismaService, (db) =>
    db.waitlist.create({
      data: {
        email: "ana@acme.com",
        accepted,
        acceptedAt: accepted ? new Date(ACCEPTED_AT) : null,
      },
      select: { id: true },
    }),
  );

const scheduledKeys = Effect.gen(function* () {
  const scheduled = yield* BackgroundJobsTest;

  const jobs = yield* scheduled.getScheduledJobs;

  return jobs.map(({ jobId, idempotencyKey }) => ({ jobId, idempotencyKey }));
});

describe("scheduleWaitlistStreamEvent", () => {
  it.effect("keys each event so retries and repeats collapse to one post", () =>
    Effect.gen(function* () {
      const { id } = yield* seedWaitlistRow(true);

      yield* TestClock.setTime(NOW);
      yield* scheduleWaitlistStreamEvent({ waitlistId: id, event: { _tag: "joined", via: "app" } });
      yield* scheduleWaitlistStreamEvent({ waitlistId: id, event: { _tag: "account_created" } });
      yield* scheduleWaitlistStreamEvent({
        waitlistId: id,
        event: { _tag: "approved", via: "invite_code", code: "K7QF2MXP" },
      });
      yield* scheduleWaitlistStreamEvent({ waitlistId: id, event: { _tag: "youre_in_sent" } });
      yield* scheduleWaitlistStreamEvent({
        waitlistId: id,
        event: { _tag: "workspace_created", organizationId: "org_1" },
      });

      expect(yield* scheduledKeys).toStrictEqual([
        { jobId: "post-waitlist-stream-event", idempotencyKey: `waitlist:${id}:joined:1` },
        { jobId: "post-waitlist-stream-event", idempotencyKey: `waitlist:${id}:account_created:1` },
        {
          jobId: "post-waitlist-stream-event",
          idempotencyKey: `waitlist:${id}:approved:${ACCEPTED_AT}`,
        },
        {
          jobId: "post-waitlist-stream-event",
          idempotencyKey: `waitlist:${id}:youre_in_sent:${NOW}`,
        },
        {
          jobId: "post-waitlist-stream-event",
          idempotencyKey: `waitlist:${id}:workspace_created:org_1`,
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("passes the event through as the job payload", () =>
    Effect.gen(function* () {
      const scheduled = yield* BackgroundJobsTest;

      const { id } = yield* seedWaitlistRow(true);
      const payload = {
        waitlistId: id,
        event: { _tag: "approved", via: "referral", referringWorkspaceName: "Acme" },
      } as const;

      yield* scheduleWaitlistStreamEvent(payload);

      expect(yield* scheduled.getScheduledJobs).toMatchObject([{ payload }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("skips an approval event for a row that is not approved", () =>
    Effect.gen(function* () {
      const { id } = yield* seedWaitlistRow(false);

      yield* scheduleWaitlistStreamEvent({
        waitlistId: id,
        event: { _tag: "approved", via: "connect" },
      });

      expect(yield* scheduledKeys).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
