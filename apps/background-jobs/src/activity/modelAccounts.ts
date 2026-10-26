import { PrismaService } from "@reintersect/database";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { Array, Effect, HashSet } from "effect";
import { settleActivityRequests } from "#activity/settleRows";

export const MODEL_ACCOUNT_SWEEP_LIMIT = 500;

interface ModelAccountLapse {
  readonly authId: string;
  readonly lapsedOn: string;
}

const modelAccountRequestPrefix = (authId: string) => `modelAccount:${authId}:`;

export const modelAccountRequestIdentity = ({ authId, lapsedOn }: ModelAccountLapse) =>
  `${modelAccountRequestPrefix(authId)}${lapsedOn}`;

export const clearReconnectedModelAccounts = Effect.gen(function* () {
  const db = yield* PrismaService;

  const items = yield* db.activityItem.findMany({
    where: { subjectKind: "modelAccount", hasOpenRequest: true, deletedAt: null },
    select: { subjectId: true },
    take: MODEL_ACCOUNT_SWEEP_LIMIT,
  });
  const authIds = Array.dedupe(Array.map(items, ({ subjectId }) => subjectId));

  if (Array.isEmptyReadonlyArray(authIds)) return 0;

  const stillLapsed = yield* db.thirdPartyModelAuth.findMany({
    where: { id: { in: authIds }, refreshFailedAt: { not: null } },
    select: { id: true },
  });
  const lapsed = HashSet.fromIterable(Array.map(stillLapsed, ({ id }) => id));
  const reconnected = Array.filter(authIds, (authId) => !HashSet.has(lapsed, authId));

  yield* Effect.forEach(
    reconnected,
    (authId) =>
      settleActivityRequests({
        subjectKeys: [activitySubjectKey("modelAccount", authId)],
        settles: (request) => request.identity.startsWith(modelAccountRequestPrefix(authId)),
      }),
    { discard: true },
  );

  return reconnected.length;
}).pipe(Effect.withSpan("activity.modelAccounts.clearReconnected"));
