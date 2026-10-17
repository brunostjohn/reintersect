import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { AttioService } from "#services/attio";
import { Loops } from "#services/loops";
import { captureEvent } from "#services/marketing/captureEvent";
import { onboardUserLoops } from "#services/marketing/onboardLoops";
import { MarketingService } from "#services/marketing/service";
import { syncPaidStatus } from "#services/marketing/syncPaidStatus";
import { updateLoopsUser } from "#services/marketing/updateLoopsName";
import { updateUserPropertiesLoops } from "#services/marketing/updateUserPropertiesLoops";
import { updateUserPropertiesOnceLoops } from "#services/marketing/updateUserPropertiesOnceLoops";
import { addToWaitlist } from "#services/marketing/waitlist";
import { S3Service } from "#services/s3/index";
import { AttioTest, AttioTestLayer } from "#testFixtures/attio";
import { LoopsTest, LoopsTestLayer } from "#testFixtures/loops";

const user = { id: "user_1", email: "user@example.com" };
const NOW = "2026-06-01T00:00:00.000Z";
let userFindArgs: unknown[] = [];
let memberFindArgs: unknown[] = [];

// The database is not dereferenced when a user object is passed inline.
const dummyDb = null as unknown as PrismaService;
const dummyS3 = { getFileIfKey: () => Effect.succeed(undefined) } as unknown as S3Service;
const conversionDb = {
  user: {
    findUniqueOrThrow: (args: unknown) => {
      userFindArgs.push(args);
      return Effect.succeed(user);
    },
  },
  member: {
    findFirstOrThrow: (args: unknown) => {
      memberFindArgs.push(args);
      return Effect.succeed({ user });
    },
  },
} as unknown as PrismaService;
const MarketingTestLayer = Layer.mergeAll(
  MarketingService.DefaultWithoutDependencies.pipe(
    Layer.provide(
      Layer.mergeAll(
        AttioTestLayer,
        LoopsTestLayer,
        Layer.succeed(PrismaService, conversionDb),
        Layer.succeed(S3Service, dummyS3),
      ),
    ),
  ),
  LoopsTestLayer,
  Layer.succeed(PrismaService, conversionDb),
);

describe("updateUserPropertiesOnceLoops", () => {
  it.effect(
    "writes a set-once property and reports it when empty",
    Effect.fn(function* () {
      const loops = yield* Loops;
      const test = yield* LoopsTest;
      yield* test.setContacts([{ userId: "user_1", email: user.email }]);

      const written = yield* updateUserPropertiesOnceLoops(
        { user, firstPostAt: NOW },
        loops,
        dummyDb,
      );

      expect(written).toEqual(["firstPostAt"]);
      const updates = yield* test.getUpdatedContacts;
      expect(updates).toHaveLength(1);
      expect(updates[0]?.properties).toMatchObject({ firstPostAt: NOW });
    }, Effect.provide(LoopsTestLayer)),
  );

  it.effect(
    "does not overwrite an already-set property",
    Effect.fn(function* () {
      const loops = yield* Loops;
      const test = yield* LoopsTest;
      yield* test.setContacts([
        {
          userId: "user_1",
          email: user.email,
          firstPostAt: "2020-01-01T00:00:00.000Z",
        },
      ]);

      const written = yield* updateUserPropertiesOnceLoops(
        { user, firstPostAt: NOW },
        loops,
        dummyDb,
      );

      expect(written).toEqual([]);
      expect(yield* test.getUpdatedContacts).toHaveLength(0);
    }, Effect.provide(LoopsTestLayer)),
  );
});

describe("recordMilestoneOnce", () => {
  it.effect(
    "resolves the user id and emits the paired event when the milestone property is newly written",
    Effect.fn(function* () {
      userFindArgs = [];
      const test = yield* LoopsTest;
      const marketing = yield* MarketingService;
      yield* test.setContacts([{ userId: "user_1", email: user.email }]);

      const recorded = yield* marketing.recordMilestoneOnce({
        userId: "user_1",
        milestone: "posted",
      });

      expect(recorded).toBe(true);
      expect(userFindArgs).toEqual([{ where: { id: "user_1" } }]);
      const updates = yield* test.getUpdatedContacts;
      expect(updates[0]?.properties?.firstPostAt).toBeTypeOf("string");

      const events = yield* test.getSentEvents;
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ eventName: "userMadeFirstPost", userId: "user_1" });
    }, Effect.provide(MarketingTestLayer)),
  );

  it.effect(
    "does not emit the paired event when the milestone property already exists",
    Effect.fn(function* () {
      const test = yield* LoopsTest;
      const marketing = yield* MarketingService;
      yield* test.setContacts([
        { userId: "user_1", email: user.email, firstPostAt: "2020-01-01T00:00:00.000Z" },
      ]);

      const recorded = yield* marketing.recordMilestoneOnce({ user, milestone: "posted" });

      expect(recorded).toBe(false);
      expect(yield* test.getUpdatedContacts).toHaveLength(0);
      expect(yield* test.getSentEvents).toHaveLength(0);
    }, Effect.provide(MarketingTestLayer)),
  );
});

describe("recordConversionOnce", () => {
  it.effect(
    "emits userConverted when convertedAt is newly written",
    Effect.fn(function* () {
      const test = yield* LoopsTest;
      const marketing = yield* MarketingService;
      yield* test.setContacts([{ userId: "user_1", email: user.email }]);

      const recorded = yield* marketing.recordConversionOnce({
        organizationId: "org_1",
        plan: "cartographer",
      });

      expect(recorded).toBe(true);
      const updates = yield* test.getUpdatedContacts;
      expect(updates[0]?.properties?.convertedAt).toBeTypeOf("string");

      const events = yield* test.getSentEvents;
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        eventName: "userConverted",
        eventProperties: { plan: "cartographer" },
      });
    }, Effect.provide(MarketingTestLayer)),
  );

  it.effect(
    "does not emit userConverted when convertedAt already exists",
    Effect.fn(function* () {
      memberFindArgs = [];
      const test = yield* LoopsTest;
      const marketing = yield* MarketingService;
      yield* test.setContacts([
        { userId: "user_1", email: user.email, convertedAt: "2020-01-01T00:00:00.000Z" },
      ]);

      const recorded = yield* marketing.recordConversionOnce({
        organizationId: "org_1",
        plan: "cartographer",
      });

      expect(recorded).toBe(false);
      expect(memberFindArgs).toEqual([
        {
          where: { organizationId: "org_1", role: "owner", deactivated: false },
          select: { user: true },
        },
      ]);
      expect(yield* test.getUpdatedContacts).toHaveLength(0);
      expect(yield* test.getSentEvents).toHaveLength(0);
    }, Effect.provide(MarketingTestLayer)),
  );
});

describe("syncPaidStatus", () => {
  it.effect(
    "writes isPaying/plan for an active subscription without an event",
    Effect.fn(function* () {
      const loops = yield* Loops;
      const test = yield* LoopsTest;
      yield* test.setContacts([{ userId: "user_1", email: user.email, isPaying: true }]);

      yield* syncPaidStatus(
        {
          user,
          subscriptions: [
            { status: "active", stripeSubscriptionId: "sub_1", plan: "cartographer" },
          ],
        },
        loops,
      );

      const updates = yield* test.getUpdatedContacts;
      expect(updates[0]?.properties).toMatchObject({ isPaying: true, plan: "cartographer" });
      expect(yield* test.getSentEvents).toHaveLength(0);
    }, Effect.provide(LoopsTestLayer)),
  );

  it.effect(
    "clears churn and emits userResubscribed when a churned org pays again",
    Effect.fn(function* () {
      const loops = yield* Loops;
      const test = yield* LoopsTest;
      yield* test.setContacts([
        {
          userId: "user_1",
          email: user.email,
          isPaying: false,
          churnedAt: "2026-02-01T00:00:00.000Z",
        },
      ]);

      yield* syncPaidStatus(
        {
          user,
          subscriptions: [
            { status: "active", stripeSubscriptionId: "sub_1", plan: "cartographer" },
          ],
        },
        loops,
      );

      const updates = yield* test.getUpdatedContacts;
      expect(updates[0]?.properties).toMatchObject({
        isPaying: true,
        plan: "cartographer",
        churnedAt: null,
      });
      expect(updates[0]?.properties?.resubscribedAt).toBeTypeOf("string");

      const events = yield* test.getSentEvents;
      expect(events[0]).toMatchObject({
        eventName: "userResubscribed",
        eventProperties: { plan: "cartographer" },
      });
    }, Effect.provide(LoopsTestLayer)),
  );

  it.effect(
    "sets churnedAt and emits userChurned on a new churn",
    Effect.fn(function* () {
      const loops = yield* Loops;
      const test = yield* LoopsTest;
      yield* test.setContacts([{ userId: "user_1", email: user.email, isPaying: true }]);

      yield* syncPaidStatus(
        {
          user,
          subscriptions: [
            { status: "canceled", stripeSubscriptionId: "sub_1", plan: "cartographer" },
          ],
        },
        loops,
      );

      const updates = yield* test.getUpdatedContacts;
      expect(updates[0]?.properties).toMatchObject({ isPaying: false });
      expect(updates[0]?.properties?.churnedAt).toBeTypeOf("string");

      const events = yield* test.getSentEvents;
      expect(events[0]).toMatchObject({ eventName: "userChurned" });
    }, Effect.provide(LoopsTestLayer)),
  );
});

describe("onboardUserLoops", () => {
  it.effect(
    "does not overwrite an existing source",
    Effect.fn(function* () {
      const loops = yield* Loops;
      const test = yield* LoopsTest;
      yield* test.setContacts([{ userId: "user_1", email: user.email, source: "waitlist" }]);

      yield* onboardUserLoops({ user, source: "invited" }, loops, dummyDb, dummyS3);

      const updates = yield* test.getUpdatedContacts;
      expect(updates[0]?.properties).not.toHaveProperty("source");
    }, Effect.provide(LoopsTestLayer)),
  );

  it.effect(
    "sets source for a brand-new contact",
    Effect.fn(function* () {
      const loops = yield* Loops;
      const test = yield* LoopsTest;

      yield* onboardUserLoops({ user, source: "selfOnboarded" }, loops, dummyDb, dummyS3);

      const updates = yield* test.getUpdatedContacts;
      expect(updates[0]?.properties).toMatchObject({ source: "selfOnboarded" });
    }, Effect.provide(LoopsTestLayer)),
  );
});

describe("captureEvent", () => {
  it.effect(
    "serializes dates to ISO and carries user identity",
    Effect.fn(function* () {
      const loops = yield* Loops;
      const test = yield* LoopsTest;
      const trialEnd = new Date("2026-06-08T00:00:00.000Z");

      yield* captureEvent("trialEndingSoon", { user, trialEnd }, loops);

      const events = yield* test.getSentEvents;
      expect(events[0]).toMatchObject({
        eventName: "trialEndingSoon",
        userId: "user_1",
        email: "user@example.com",
        eventProperties: { trialEnd: "2026-06-08T00:00:00.000Z" },
      });
    }, Effect.provide(LoopsTestLayer)),
  );
});

describe("updateUserPropertiesLoops", () => {
  it.effect(
    "writes the provided user properties, omitting undefined",
    Effect.fn(function* () {
      const loops = yield* Loops;
      const test = yield* LoopsTest;

      yield* updateUserPropertiesLoops({ user, firstPostAt: NOW, isPaying: true }, loops, dummyDb);

      const updates = yield* test.getUpdatedContacts;
      expect(updates).toHaveLength(1);
      expect(updates[0]?.properties).toEqual({ firstPostAt: NOW, isPaying: true });
    }, Effect.provide(LoopsTestLayer)),
  );
});

describe("updateLoopsUser", () => {
  it.effect(
    "writes names, clearing a missing name with an empty string",
    Effect.fn(function* () {
      const loops = yield* Loops;
      const test = yield* LoopsTest;

      yield* updateLoopsUser(
        { user: { id: "user_1", email: user.email, firstName: "Ada", lastName: null } },
        dummyDb,
        dummyS3,
        loops,
      );

      const updates = yield* test.getUpdatedContacts;
      expect(updates[0]?.properties).toEqual({ firstName: "Ada", lastName: "" });
    }, Effect.provide(LoopsTestLayer)),
  );
});

describe("addToWaitlist", () => {
  it.effect(
    "sets waitlist properties and source for a brand-new contact",
    Effect.fn(
      function* () {
        const loops = yield* Loops;
        const attio = yield* AttioService;
        const attioTest = yield* AttioTest;
        const test = yield* LoopsTest;

        yield* addToWaitlist("new@example.com", loops, attio);

        expect(yield* attioTest.getCreatedRecords).toEqual([
          { object: "people", values: { email_addresses: ["new@example.com"] } },
        ]);
        expect(yield* attioTest.getCreatedEntries).toEqual([
          { list: "884e9163-db5c-40ec-a2aa-13115e2236e2", parentRecordId: "test-record" },
        ]);

        const updates = yield* test.getUpdatedContacts;
        expect(updates).toHaveLength(1);
        expect(updates[0]?.properties).toMatchObject({ onWaitlist: true, source: "waitlist" });
        expect(updates[0]?.properties?.onWaitlistAt).toBeTypeOf("string");
        expect(yield* test.getSentEvents).toEqual([
          { email: "new@example.com", eventName: "userAddedToWaitlist" },
        ]);
      },
      Effect.provide(Layer.mergeAll(LoopsTestLayer, AttioTestLayer)),
    ),
  );

  it.effect(
    "does not overwrite an existing source",
    Effect.fn(
      function* () {
        const loops = yield* Loops;
        const attio = yield* AttioService;
        const test = yield* LoopsTest;
        yield* test.setContacts([{ email: "exists@example.com", source: "selfOnboarded" }]);

        yield* addToWaitlist("exists@example.com", loops, attio);

        const updates = yield* test.getUpdatedContacts;
        expect(updates).toHaveLength(1);
        expect(updates[0]?.properties).not.toHaveProperty("source");
        expect(updates[0]?.properties).toMatchObject({ onWaitlist: true });
        expect(yield* test.getSentEvents).toHaveLength(1);
      },
      Effect.provide(Layer.mergeAll(LoopsTestLayer, AttioTestLayer)),
    ),
  );

  it.effect(
    "does not resend the waitlist event for a contact already marked on the waitlist",
    Effect.fn(
      function* () {
        const loops = yield* Loops;
        const attio = yield* AttioService;
        const test = yield* LoopsTest;
        yield* test.setContacts([
          { email: "exists@example.com", onWaitlist: true, source: "selfOnboarded" },
        ]);

        yield* addToWaitlist("exists@example.com", loops, attio);

        const updates = yield* test.getUpdatedContacts;
        expect(updates).toHaveLength(1);
        expect(updates[0]?.properties).toMatchObject({ onWaitlist: true });
        expect(yield* test.getSentEvents).toHaveLength(0);
      },
      Effect.provide(Layer.mergeAll(LoopsTestLayer, AttioTestLayer)),
    ),
  );
});
