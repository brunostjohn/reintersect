import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet } from "effect";
import { resolveActivityRequest } from "#activity/resolveRequest";
import { activityInstalled } from "#lib/notifications/activityGate";

export const RECONNECT_SWEEP_LIMIT = 500;

const clearHealthyIntegrations = Effect.gen(function* () {
  const db = yield* PrismaService;

  const items = yield* db.activityItem.findMany({
    where: {
      subjectKind: "integration",
      reason: "integrationLost",
      state: { in: ["new", "seen", "snoozed"] },
    },
    select: { memberId: true, subjectKey: true, subjectId: true },
    take: RECONNECT_SWEEP_LIMIT,
  });
  if (Array.isEmptyReadonlyArray(items)) return 0;

  const stillLost = yield* db.workspaceIntegration.findMany({
    where: {
      id: { in: Array.dedupe(Array.map(items, ({ subjectId }) => subjectId)) },
      status: "Active",
      refreshFailedAt: { not: null },
    },
    select: { id: true },
  });
  const lost = HashSet.fromIterable(Array.map(stillLost, ({ id }) => id));
  const reconnected = Array.filter(items, ({ subjectId }) => !HashSet.has(lost, subjectId));

  yield* Effect.forEach(
    Array.dedupe(Array.map(reconnected, ({ subjectId }) => subjectId)),
    (integrationId) =>
      resolveActivityRequest({
        subject: { kind: "integration", id: integrationId },
        requestIdentity: `integration:${integrationId}`,
      }),
    { discard: true },
  );

  return reconnected.length;
}).pipe(Effect.withSpan("activity.integrations.clearReconnected"));

export const clearReconnectedIntegrations = clearHealthyIntegrations.pipe(
  Effect.whenEffect(activityInstalled),
);
