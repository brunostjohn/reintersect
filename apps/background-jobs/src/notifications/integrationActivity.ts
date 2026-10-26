import { PrismaService } from "@reintersect/database";
import { activitySubjectKey, settlesLegacyRequest } from "@reintersect/effect/schema";
import { Array, Effect, HashSet } from "effect";
import { settleActivityRequests } from "#activity/settleRows";

export const RECONNECT_SWEEP_LIMIT = 500;

export const clearReconnectedIntegrations = Effect.gen(function* () {
  const db = yield* PrismaService;

  const items = yield* db.activityItem.findMany({
    where: { subjectKind: "integration", hasOpenRequest: true, deletedAt: null },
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
      settleActivityRequests({
        subjectKeys: [activitySubjectKey("integration", integrationId)],
        settles: (request) =>
          request.identity.startsWith(`integration:${integrationId}:`) ||
          settlesLegacyRequest(`integration:${integrationId}`, request),
      }),
    { discard: true },
  );

  return reconnected.length;
}).pipe(Effect.withSpan("activity.integrations.clearReconnected"));
