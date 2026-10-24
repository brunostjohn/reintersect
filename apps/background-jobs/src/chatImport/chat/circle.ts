import { PrismaService } from "@reintersect/database";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { Effect, Option } from "effect";
import { STRUCTURING_CIRCLE_SELECT, scopeOf } from "#circleChat/place/circle";
import { connectedCircleIds } from "#services/connectedCircles";

export const openImportCircle = Effect.fn("chatImport.chat.openCircle")(function* (teamId: string) {
  const db = yield* PrismaService;

  const team = yield* db.team.findUnique({
    where: { id: teamId },
    select: STRUCTURING_CIRCLE_SELECT,
  });
  const chat = Option.filter(
    Option.fromNullable(team),
    (found) => found.kind === "chat" && isChatCapableCircle(found),
  );
  const connected = yield* connectedCircleIds(Option.toArray(Option.map(chat, ({ id }) => id)));

  return Option.map(chat, (found) => scopeOf(found, connected));
});
