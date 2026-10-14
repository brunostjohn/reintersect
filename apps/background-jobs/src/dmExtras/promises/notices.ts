import type { StoredPromise } from "./open.ts";
import { PrismaService } from "@reintersect/database";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { Array, Effect, Record } from "effect";
import { activityInstalled } from "#lib/notifications/activityGate";
import {
  clearActivityForActs,
  removeActivityBySourceKeys,
} from "#lib/notifications/activityWriter";
import { queuePushNotificationDismissals } from "#lib/notifications/pushDismissals";
import { PROMISE_DUE_NOTIFICATION } from "#notifications/promiseDue";

export const clearPromiseNotices = Effect.fn("dmExtras.promises.clearNotices")(function* (
  promises: ReadonlyArray<StoredPromise>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(promises)) return;

  const notices = yield* db.notification.findMany({
    where: {
      notificationType: PROMISE_DUE_NOTIFICATION,
      OR: Array.map(promises, ({ id, ownerMemberId }) => ({
        memberId: ownerMemberId,
        data: { path: ["promiseId"], equals: id },
      })),
    },
    select: { id: true, memberId: true, member: { select: { userId: true } } },
  });
  const noticeIds = Array.map(notices, ({ id }) => id);

  yield* db.notification.deleteMany({ where: { id: { in: noticeIds } } });
  yield* Effect.gen(function* () {
    yield* removeActivityBySourceKeys({
      memberIds: Array.dedupe(Array.map(notices, ({ memberId }) => memberId)),
      sourceKeys: noticeIds,
    }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(noticeIds)));
    yield* clearActivityForActs({
      refs: Array.map(promises, ({ id, ownerMemberId }) => ({
        memberId: ownerMemberId,
        subjectKey: activitySubjectKey("promise", id),
      })),
      acts: ["markDone"],
    });
  }).pipe(Effect.whenEffect(activityInstalled));
  yield* Effect.forEach(
    Record.toEntries(Array.groupBy(notices, ({ member }) => member.userId)),
    ([userId, userNotices]) =>
      queuePushNotificationDismissals(
        userId,
        Array.map(userNotices, ({ id }) => id),
      ).pipe(
        Effect.catchAll(() =>
          Effect.logError("Failed to queue push dismissals for a changed promise", {
            noticeCount: userNotices.length,
            userId,
          }),
        ),
      ),
    { discard: true },
  );
});
