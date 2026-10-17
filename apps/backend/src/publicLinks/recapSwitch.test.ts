import { expect, layer } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CALL_SUMMARY_SCHEMA_VERSION, type CallSummary } from "@reintersect/calls";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  generateShareToken,
  PublicRecapQueries,
  resolvePublicRecapAccess,
  resolvePublicRecapEventsCall,
  verifyRecapToken,
} from "@reintersect/effect/calls";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Effect, Layer } from "effect";
import { PostgresTestLayer } from "#__test__/postgres";
import { seedCall } from "#routes/calls/callTestFixtures";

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
);

const setPublicLinksEnabled = (enabled: boolean) =>
  Effect.flatMap(PrismaService, (db) =>
    db.organization.update({
      where: { id: REINTERSECT_ORG_ID },
      data: { publicLinksEnabled: enabled },
    }),
  );

layer(TestLayer, { timeout: "180 seconds" })("shared recaps and the public links switch", (it) => {
  it.effect("refuses a share token on every read path while the workspace has them off", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();
      const token = yield* generateShareToken;
      const nowMs = Date.now();

      yield* seedCall({ callId, status: "ended", startedAt: new Date(nowMs) });
      yield* db.call.update({
        where: { id: callId },
        data: {
          processingStatus: "ready",
          summary: SUMMARY,
          recapShareToken: token,
          recapSharedAt: new Date(nowMs),
          recapSharedById: BRUNO_MEMBER_ID,
        },
      });
      yield* setPublicLinksEnabled(false);

      const refused = yield* Effect.all([
        Effect.flip(verifyRecapToken({ token, nowMs })),
        Effect.flip(resolvePublicRecapAccess({ token, nowMs })),
        Effect.flip(resolvePublicRecapEventsCall({ token, nowMs })),
      ]);

      yield* setPublicLinksEnabled(true);

      const served = yield* Effect.all([
        verifyRecapToken({ token, nowMs }),
        resolvePublicRecapAccess({ token, nowMs }),
        resolvePublicRecapEventsCall({ token, nowMs }),
      ]);

      expect(refused).toMatchObject([
        { _tag: "CallRecapUnavailableError", reason: "unknown" },
        { _tag: "CallRecapUnavailableError", reason: "unknown" },
        { _tag: "CallRecapUnavailableError", reason: "unknown" },
      ]);
      expect(served).toMatchObject([
        { source: "share", callId },
        { _tag: "share", callId },
        callId,
      ]);
    }),
  );
});
