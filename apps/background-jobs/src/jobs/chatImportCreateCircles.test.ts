import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  MeilisearchTestLayer,
  PosthogTest,
  RedisTestLayer,
  S3TestLayer,
} from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Cause, Effect, Layer, Option } from "effect";
import { SlackCircleOwnerMissingError } from "#chatImport/createCirclesOwner";
import { ChatImportSchedulingTest } from "#chatImport/scheduling";
import { ChatImportCreateCircles } from "#jobs/chatImportCreateCircles";
import { MarketingScheduling } from "#services/marketingScheduling";

const IMPORT_ID = "slack-import-create-circles-job";

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  ChatImportSchedulingTest,
  MeilisearchTestLayer,
  RedisTestLayer,
  S3TestLayer,
  Layer.succeed(MarketingScheduling, { scheduleActivation: () => Effect.void }),
);

const seedImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      circlesConfirmedByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "oauth",
      circlesConfirmedAt: new Date("2026-09-20T00:00:00.000Z"),
      circlesStatus: "queued",
      groups: {
        create: {
          id: "group-job",
          name: "Launch",
          emoji: "🚀",
          position: 0,
          confirmed: true,
          createSlug: "launch-job",
          createVisibility: "private",
        },
      },
    },
  });
});

describe("ChatImportCreateCircles", () => {
  it.effect("creates the confirmed circles and completes the circles track", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport;
      yield* ChatImportCreateCircles.run({ importId: IMPORT_ID }, Option.none());

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const group = yield* db.chatImportGroup.findUniqueOrThrow({
        where: { id: "group-job" },
        include: { team: true },
      });

      expect(imported.circlesStatus).toBe("completed");
      expect(group.team).toMatchObject({ slug: "launch-job", visibility: "private" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails the import at the circles stage when the job runs out of attempts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      yield* seedImport;
      yield* ChatImportCreateCircles.onFinalFailure?.(
        { importId: IMPORT_ID },
        Cause.fail(new SlackCircleOwnerMissingError({ importId: IMPORT_ID })),
      ) ?? Effect.void;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const failures = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_failed",
      );

      expect(imported).toMatchObject({
        status: "failed",
        failedStage: "circles",
        failureCode: "internal",
        circlesStatus: "failed",
      });
      expect(failures.map(({ properties }) => properties)).toMatchObject([
        { import_id: IMPORT_ID, stage: "circles", reason: "internal" },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
