import type { ActivityReasonEntry } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer, migratedActivityFields } from "@reintersect/zero/test";
import { Effect } from "effect";
import { recordNotificationSignals } from "#activity/notificationSignals";
import { integrationReconnectSignals } from "#activity/signals/integrations";
import { clearReconnectedIntegrations } from "#notifications/integrationActivity";

const LOST: ActivityReasonEntry = {
  reason: "integrationLost",
  tier: "needsYou",
  actorId: null,
  at: Date.UTC(2026, 9, 11, 9),
  sourceKey: "n-lost",
  target: null,
  verb: "reconnect",
};

describe("integration activity", () => {
  it.effect(
    "settles a lost-access request once the integration is no longer failing",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.activityItem.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            subjectKey: "integration:integration-gone",
            subjectKind: "integration",
            subjectId: "integration-gone",
            tier: "needsYou",
            reason: "integrationLost",
            reasonAt: new Date(LOST.at),
            reasons: [LOST],
            sourceKeys: [LOST.sourceKey],
            lastEventAt: new Date(LOST.at),
            ...migratedActivityFields({
              subject: { kind: "integration", id: "integration-gone" },
              reasons: [LOST],
            }),
          },
        });

        yield* clearReconnectedIntegrations;

        expect(
          yield* db.activityItem.findFirstOrThrow({
            where: { memberId: BRUNO_MEMBER_ID, subjectKind: "integration" },
            select: { tier: true, hasOpenRequest: true },
          }),
        ).toMatchObject({ tier: "worthKnowing", hasOpenRequest: false });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "asks again when the integration fails after it was reconnected",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const integration = yield* db.workspaceIntegration.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Granola",
            refreshFailedAt: new Date(1000),
          },
          select: { id: true },
        });
        const fail = (failedAt: number) =>
          Effect.flatMap(
            integrationReconnectSignals({
              payload: { integrationId: integration.id, failedAt },
              context: {},
              memberIds: [BRUNO_MEMBER_ID],
            }),
            (signals) => recordNotificationSignals(signals),
          );
        const row = db.activityItem.findFirstOrThrow({
          where: { memberId: BRUNO_MEMBER_ID, subjectId: integration.id },
          select: { hasOpenRequest: true },
        });

        yield* fail(1000);
        yield* db.workspaceIntegration.update({
          where: { id: integration.id },
          data: { refreshFailedAt: null },
        });
        yield* clearReconnectedIntegrations;

        const reconnected = yield* row;

        yield* db.workspaceIntegration.update({
          where: { id: integration.id },
          data: { refreshFailedAt: new Date(5000) },
        });
        yield* fail(5000);

        expect(reconnected.hasOpenRequest).toBe(false);
        expect(yield* row).toMatchObject({ hasOpenRequest: true });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
