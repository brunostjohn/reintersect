import { activitySubjectKey } from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { resolveActivityRequest, resolveMemberActivityRequest } from "./resolveRequest";
import { selectActivityRowsWhere } from "./rows";

const nudgeIdentityPrefix = (memoryId: string) => `memory:${memoryId}:nudge:`;

interface CounterpartNudgeIdentityOptions {
  readonly memoryId: string;
  readonly overdueAt: number;
}

export const counterpartNudgeIdentity = ({
  memoryId,
  overdueAt,
}: CounterpartNudgeIdentityOptions) => `${nudgeIdentityPrefix(memoryId)}${overdueAt}`;

interface OpenNudgeIdentitiesOptions {
  readonly memoryId: string;
  readonly memberIds?: ReadonlyArray<string>;
}

const openNudgeIdentities = Effect.fn("activity.counterpartNudges.open")(function* ({
  memoryId,
  memberIds,
}: OpenNudgeIdentitiesOptions) {
  const rows = yield* selectActivityRowsWhere({
    ...(memberIds === undefined ? {} : { memberIds }),
    subjectKeys: [activitySubjectKey("promise", memoryId)],
  });

  return Array.dedupe(
    Array.flatMap(rows, ({ row }) =>
      Array.filterMap(row.openRequests, ({ identity }) =>
        Option.liftPredicate(identity, (open) => open.startsWith(nudgeIdentityPrefix(memoryId))),
      ),
    ),
  );
});

interface SettleCounterpartNudgesOptions {
  readonly memoryId: string;
  readonly actorId?: string;
}

export const settleCounterpartNudges = Effect.fn("activity.counterpartNudges.settle")(function* ({
  memoryId,
  actorId,
}: SettleCounterpartNudgesOptions) {
  const identities = yield* openNudgeIdentities({ memoryId });

  yield* Effect.forEach(
    identities,
    (requestIdentity) =>
      resolveActivityRequest({
        subject: { kind: "promise", id: memoryId },
        requestIdentity,
        actorId,
      }),
    { discard: true },
  );
});

interface NudgeCounterpartOptions {
  readonly memoryId: string;
  readonly memberId: string;
}

export const resolveMemberCounterpartNudges = Effect.fn("activity.counterpartNudges.resolveMember")(
  function* ({ memoryId, memberId }: NudgeCounterpartOptions) {
    const identities = yield* openNudgeIdentities({ memoryId, memberIds: [memberId] });

    yield* Effect.forEach(
      identities,
      (requestIdentity) =>
        resolveMemberActivityRequest({
          memberId,
          subjects: [{ kind: "promise", id: memoryId }],
          requestIdentity,
        }),
      { discard: true },
    );

    return identities.length;
  },
);
