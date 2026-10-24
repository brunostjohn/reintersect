import type { PoolLapseNotice, SweepPoolOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { Notifications } from "#exports/services/notifications";
import { poolLapseDay, poolLapseNoticeKey } from "./config.ts";

export const noticePoolLapses = Effect.fn("modelPool.noticeLapses")(function* ({
  organizationId,
  since,
}: SweepPoolOptions) {
  const db = yield* PrismaService;
  const notify = yield* Notifications;

  const lapsed = { refreshFailedAt: { gte: since } };
  const owned = yield* db.thirdPartyModelAuth.findMany({
    where: { organizationId, ...lapsed },
    orderBy: { id: "asc" },
    select: { id: true, refreshFailedAt: true },
  });
  const shared = yield* db.workspaceModelShare.findMany({
    where: { organizationId, sharedByMember: { deactivated: false }, auth: lapsed },
    orderBy: { authId: "asc" },
    select: { auth: { select: { id: true, refreshFailedAt: true } } },
  });

  const notices = Array.filterMap(
    Array.appendAll(
      owned,
      Array.map(shared, ({ auth }) => auth),
    ),
    ({ id, refreshFailedAt }) =>
      Option.map(
        Option.fromNullable(refreshFailedAt),
        (failedAt): PoolLapseNotice => ({
          organizationId,
          authId: id,
          lapsedOn: poolLapseDay(failedAt),
        }),
      ),
  );

  yield* Effect.forEach(
    notices,
    (payload) =>
      notify("workspace-model-account-lapsed", {
        payload,
        idempotencyKey: poolLapseNoticeKey(payload),
      }).pipe(
        logAndIgnoreFailure({
          label: "modelPool.noticeLapses",
          context: { organizationId, authId: payload.authId },
        }),
      ),
    { discard: true },
  );

  return notices.length;
});
