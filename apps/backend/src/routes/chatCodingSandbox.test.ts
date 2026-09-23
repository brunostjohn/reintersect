import { describe, expect, it } from "@effect/vitest";
import { AddJobError, BackgroundJobs } from "@reintersect/background-jobs";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { wakeCodingSandbox } from "#routes/chatCodingSandbox";

const paid = new Paid({
  paid: true,
  org: { id: "org-1", name: "Reintersect" },
  member: {
    id: "member-1",
    role: "owner",
    userId: "user-1",
    organizationId: "org-1",
    createdAt: new Date(0),
  },
  session: { userId: "user-1", activeOrganizationId: "org-1" },
  user: { id: "user-1", email: "owner@example.com" },
});

interface DatabaseOptions {
  readonly state?: string;
  readonly conversation?: boolean;
  readonly claimed?: boolean;
  readonly currentState?: string;
}

const database = (options: DatabaseOptions) => {
  const updates: unknown[] = [];
  const layer = Layer.succeed(PrismaService, {
    memberAgentConversation: {
      findFirst: () =>
        Effect.succeed(
          options.conversation === false
            ? null
            : {
                codingSandbox:
                  options.state === undefined ? null : { id: "sandbox-1", state: options.state },
              },
        ),
    },
    memberAgentConversationCodingSandbox: {
      updateMany: (request: unknown) =>
        Effect.sync(() => {
          updates.push(request);

          return { count: updates.length === 1 && options.claimed === false ? 0 : 1 };
        }),
      findUnique: () => Effect.succeed({ state: options.currentState ?? "Stopped" }),
    },
  } as unknown as PrismaService);

  return { updates, layer };
};

const failingJobs = Layer.succeed(BackgroundJobs, {
  scheduleJob: () =>
    Effect.fail(new AddJobError({ jobId: "wake-coding-sandbox", originalError: Option.none() })),
} as unknown as BackgroundJobs);

describe("wake coding sandbox", () => {
  it.effect("reports running and provisioning sandboxes without scheduling a wake", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      const running = yield* wakeCodingSandbox("conversation-1").pipe(
        Effect.provide(database({ state: "Running" }).layer),
      );
      const provisioning = yield* wakeCodingSandbox("conversation-1").pipe(
        Effect.provide(database({ state: "Provisioning" }).layer),
      );

      expect(running).toStrictEqual({ state: "Running" });
      expect(provisioning).toStrictEqual({ state: "Provisioning" });
      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
    }).pipe(Effect.provide(BackgroundJobsTestLayer), Effect.provideService(CurrentPaid, paid)),
  );

  it.effect("claims a stopped sandbox and schedules a wake with bounded retries", () => {
    const db = database({ state: "Stopped" });

    return Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      const result = yield* wakeCodingSandbox("conversation-1");
      const scheduled = yield* jobs.getScheduledJobs;

      expect(result).toStrictEqual({ state: "Provisioning" });
      expect(db.updates).toStrictEqual([
        {
          where: { id: "sandbox-1", state: "Stopped" },
          data: { state: "Provisioning", wakeFailedAt: null },
        },
      ]);
      expect(scheduled).toMatchObject([
        {
          jobId: "wake-coding-sandbox",
          payload: {
            conversationId: "conversation-1",
            memberId: "member-1",
            orgId: "org-1",
            userId: "user-1",
          },
          options: {
            attempts: 5,
            backoff: { type: "exponential", delay: 2000, jitter: 0.2 },
          },
        },
      ]);
      expect(scheduled[0]?.idempotencyKey).toMatch(/^wake-conversation-1-\d+$/u);
    }).pipe(
      Effect.provide(Layer.merge(db.layer, BackgroundJobsTestLayer)),
      Effect.provideService(CurrentPaid, paid),
    );
  });

  it.effect("returns the winner's state when another request already claimed the wake", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      const result = yield* wakeCodingSandbox("conversation-1").pipe(
        Effect.provide(
          database({ state: "Stopped", claimed: false, currentState: "Provisioning" }).layer,
        ),
      );
      const lost = yield* wakeCodingSandbox("conversation-1").pipe(
        Effect.provide(
          database({ state: "Stopped", claimed: false, currentState: "Stopping" }).layer,
        ),
        Effect.flip,
      );

      expect(result).toStrictEqual({ state: "Provisioning" });
      expect(lost._tag).toBe("GenericError");
      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
    }).pipe(Effect.provide(BackgroundJobsTestLayer), Effect.provideService(CurrentPaid, paid)),
  );

  it.effect("reverts the claim and records the failure when the wake cannot be queued", () => {
    const db = database({ state: "Stopped" });

    return wakeCodingSandbox("conversation-1").pipe(
      Effect.flip,
      Effect.tap((error) =>
        Effect.sync(() => {
          expect(error._tag).toBe("GenericError");
          expect(db.updates).toHaveLength(2);
          expect(db.updates[1]).toStrictEqual({
            where: { id: "sandbox-1", state: "Provisioning" },
            data: { state: "Stopped", wakeFailedAt: new Date(0) },
          });
        }),
      ),
      Effect.provide(Layer.merge(db.layer, failingJobs)),
      Effect.provideService(CurrentPaid, paid),
    );
  });

  it.effect("refuses sandboxes that are stopping, expired, or missing", () =>
    Effect.gen(function* () {
      const outcomes = yield* Effect.forEach(
        [
          database({ state: "Stopping" }),
          database({ state: "Expired" }),
          database({}),
          database({ conversation: false }),
        ],
        (db) => wakeCodingSandbox("conversation-1").pipe(Effect.provide(db.layer), Effect.flip),
      );

      expect(outcomes.map((error) => error._tag)).toStrictEqual([
        "GenericError",
        "GenericError",
        "GenericError",
        "NotFoundError",
      ]);
    }).pipe(Effect.provide(BackgroundJobsTestLayer), Effect.provideService(CurrentPaid, paid)),
  );
});
