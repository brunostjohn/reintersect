import type { CircleEventType } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Either, Option } from "effect";
import { openCircle } from "#circleChat/place/circle";
import { EVENT_CIRCLE_SELECT } from "./conversationSource";
import { circleEventRecipients } from "./subscriptions";

export const chatEventAudience = Effect.fn("appEvents.chatAudience")(function* (
  teamId: string,
  type: CircleEventType,
) {
  const db = yield* PrismaService;

  const circle = yield* db.team.findUnique({ where: { id: teamId }, select: EVENT_CIRCLE_SELECT });

  if (circle === null) return Option.none();

  const installs = yield* circleEventRecipients(circle, type);

  if (!Array.isNonEmptyReadonlyArray(installs)) return Option.none();

  const opened = yield* openCircle(teamId, { work: "local" });

  return Option.liftPredicate({ circle, installs }, () => Either.isRight(opened));
});
