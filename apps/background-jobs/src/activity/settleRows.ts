import type { ActivityOpenRequest, ActivityRow } from "@reintersect/effect/schema";
import { applyActivityDomainAct, withOpenRequests } from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { activityInstalled } from "#lib/notifications/activityGate";
import { selectActivityRowsWhere } from "./rows";
import { updateActivityRowsWhere } from "./updateRows";

interface SettleActivityRequestsOptions {
  readonly memberIds?: ReadonlyArray<string>;
  readonly subjectKeys?: ReadonlyArray<string>;
  readonly deleteKeys?: ReadonlyArray<string>;
  readonly settles: (request: ActivityOpenRequest, row: ActivityRow) => boolean;
}

export const settleActivityRequests = Effect.fn("activity.settleRequests")(function* ({
  settles,
  ...where
}: SettleActivityRequestsOptions) {
  if (!(yield* activityInstalled)) return;

  yield* updateActivityRowsWhere({
    select: selectActivityRowsWhere(where),
    update: (row) =>
      withOpenRequests(
        row,
        Array.filter(row.openRequests, (request) => !settles(request, row)),
      ),
    recordsOf: ({ before, after, now }) =>
      Array.filterMap(before.openRequests, ({ identity }) =>
        Array.some(after.openRequests, (open) => open.identity === identity)
          ? Option.none()
          : Option.some({
              memberId: before.memberId,
              requestIdentity: identity,
              kind: "settled" as const,
              at: now,
            }),
      ),
  });
});

interface MarkActivityUnavailableOptions {
  readonly memberId: string;
  readonly circleId?: string;
  readonly subjectKeys?: ReadonlyArray<string>;
  readonly at: number;
}

export const markActivityUnavailable = Effect.fn("activity.markUnavailable")(function* ({
  memberId,
  at,
  ...where
}: MarkActivityUnavailableOptions) {
  if (!(yield* activityInstalled)) return;

  yield* updateActivityRowsWhere({
    select: selectActivityRowsWhere({ memberIds: [memberId], ...where }),
    update: (row) =>
      Option.getOrElse(
        applyActivityDomainAct({
          act: { _tag: "accessLost", memberId, subject: row.subject, at },
          row: Option.some(row),
        }).row,
        () => row,
      ),
  });
});
