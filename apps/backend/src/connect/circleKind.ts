import type { AnalyticsSession } from "@reintersect/effect/services";
import type { CircleKindChange } from "./types";
import { PrismaService } from "@reintersect/database";
import { connectionKindLock } from "@reintersect/database/circleChat";
import { CHAT_CAPABLE_PEER_SELECT } from "@reintersect/database/circleChat/prisma";
import { Effect, Option } from "effect";
import { DbError } from "#errors/index";

const kindFailure = () => new DbError({ message: "Failed to match the circle to its connection" });

export const alignConnectedCircleKind = Effect.fn("connect.alignConnectedCircleKind")(function* (
  teamId: string,
) {
  const db = yield* PrismaService;

  const circle = yield* db.team
    .findUnique({
      where: { id: teamId },
      select: { kind: true, connectPeer: { select: CHAT_CAPABLE_PEER_SELECT } },
    })
    .pipe(Effect.mapError(kindFailure), Effect.map(Option.fromNullable));
  const change = Option.flatMap(circle, (found) =>
    Option.flatMap(connectionKindLock(found), (to) =>
      Option.liftPredicate({ teamId, from: found.kind, to }, ({ from }) => from !== to),
    ),
  );

  yield* Effect.transposeMapOption(change, ({ to }) =>
    db.team
      .update({ where: { id: teamId }, data: { kind: to } })
      .pipe(Effect.mapError(kindFailure)),
  );

  return change;
});

export interface CaptureCircleKindChangeOptions {
  readonly session: AnalyticsSession;
  readonly change: Option.Option<CircleKindChange>;
}

export const captureCircleKindChange = ({ session, change }: CaptureCircleKindChangeOptions) =>
  Effect.transposeMapOption(change, ({ from, to }) =>
    session.capture("circle_kind_changed", { from_kind: from, to_kind: to, via: "connect" }),
  );
