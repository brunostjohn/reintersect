import type { ApplyOutcome, LaneRow } from "#connect/types";
import { snowflakeToMs } from "@reintersect/discord-export";
import { Match, Option } from "effect";
import { slackTsDate } from "#connect/slack/event";

const SNOWFLAKE = /^\d+$/;

const platformSentMs = ({ delivery, sourceKind }: LaneRow) =>
  sourceKind.pipe(
    Option.filter(() => delivery.op === "insert" && delivery.externalEventId !== null),
    Option.flatMap((kind) =>
      Match.value(kind).pipe(
        Match.when("slack", () => Option.some(slackTsDate(delivery.sourceRowId).getTime())),
        Match.when("discord", () =>
          Option.map(
            Option.liftPredicate(delivery.sourceRowId, (id) => SNOWFLAKE.test(id)),
            snowflakeToMs,
          ),
        ),
        Match.orElse(() => Option.none<number>()),
      ),
    ),
    Option.filter(Number.isFinite),
  );

export const deliveryTiming = (row: LaneRow, finishedAt: Date) => {
  const capturedMs = row.delivery.createdAt.getTime();
  const claimedMs = row.now.getTime();

  return {
    queueMs: claimedMs - capturedMs,
    applyMs: finishedAt.getTime() - claimedMs,
    lagMs: finishedAt.getTime() - capturedMs,
    platformMs: Option.map(platformSentMs(row), (sentMs) => capturedMs - sentMs),
  };
};

export interface DeliveryMeasurementOptions {
  readonly row: LaneRow;
  readonly outcome: ApplyOutcome;
  readonly finishedAt: Date;
}

export const deliveryMeasurement = ({ row, outcome, finishedAt }: DeliveryMeasurementOptions) => {
  const { delivery, targetPeer, sourceKind } = row;
  const { platformMs, ...durations } = deliveryTiming(row, finishedAt);

  return {
    deliveryId: delivery.id.toString(),
    connectionId: delivery.connectionId,
    targetPeerId: targetPeer.id,
    sourceKind: Option.getOrElse(sourceKind, () => "unknown"),
    targetKind: targetPeer.kind,
    objectKind: delivery.objectKind,
    op: delivery.op,
    outcome: outcome._tag,
    attempts: delivery.attempts + 1,
    ...durations,
    ...Option.match(platformMs, {
      onNone: () => ({}),
      onSome: (ms) => ({ platformMs: ms }),
    }),
  };
};
