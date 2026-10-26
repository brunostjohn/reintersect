import type { ActivityReasonEntry } from "./activity";
import type { ActivityPlacement } from "./activityItem";
import type { ActivityRow } from "./activityRow";
import { Array, Option } from "effect";
import { placementOf } from "./activityItem";
import { legacyActivityState, legacyActivityTier } from "./activityRow";

export interface LegacyActivityColumnsOptions {
  readonly row: ActivityRow;
  readonly placement: ActivityPlacement;
  readonly now: number;
}

const requestEntries = ({ openRequests }: ActivityRow) =>
  Array.map(
    openRequests,
    (request): ActivityReasonEntry => ({
      reason: request.reason,
      tier: request.tier,
      actorId: request.actorId,
      at: request.occurredAt,
      sourceKey: request.occurrenceKey,
      target: request.target,
      verb: request.verb,
    }),
  );

export const legacyActivityColumns = ({ row, placement, now }: LegacyActivityColumnsOptions) => {
  const entries = Array.appendAll(requestEntries(row), row.reasons);

  return {
    ...Option.getOrElse(placementOf(entries), () => placement),
    tier: legacyActivityTier(row),
    state: legacyActivityState(row, now),
    snoozeUntilReply: row.snoozeUntilReply && row.deletedAt === null,
    sourceKeys: Array.map(entries, ({ sourceKey }) => sourceKey),
    seenAt: row.readAt,
    doneAt: row.deletedAt,
    newCount: row.unread ? Math.max(1, row.reasons.length) : 0,
  };
};

export const placementOfEntry = (entry: ActivityReasonEntry) =>
  Option.getOrElse(
    placementOf([entry]),
    (): ActivityPlacement => ({
      tier: entry.tier,
      reason: entry.reason,
      reasonActorId: entry.actorId,
      reasonAt: entry.at,
      primaryVerb: entry.verb,
      target: entry.target,
      urgency: 0,
    }),
  );
