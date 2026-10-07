import { PrismaService } from "@reintersect/database";
import {
  CONNECT_CHAT_PEER_KINDS,
  CONNECT_CONVERSION_TRANSITION,
  CONNECT_LIVE_PEER_STATUSES,
} from "@reintersect/effect/schema";
import { Duration, Effect, Option } from "effect";
import { DbError } from "#errors/index";

export interface ConversionTransitionOptions {
  readonly connectionId: string;
  readonly conversionSourcePeerId: string | null;
  readonly now: number;
}

export const conversionTransitionFor = Effect.fn("connect.conversionSource.transition")(function* ({
  connectionId,
  conversionSourcePeerId,
  now,
}: ConversionTransitionOptions) {
  const db = yield* PrismaService;

  if (conversionSourcePeerId === null) return Option.none();

  const chatPeer = yield* db.teamConnectionPeer
    .findFirst({
      where: {
        id: conversionSourcePeerId,
        connectionId,
        kind: { in: [...CONNECT_CHAT_PEER_KINDS] },
        status: { in: [...CONNECT_LIVE_PEER_STATUSES] },
      },
      select: { id: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the chat peer" })));

  return Option.map(Option.fromNullable(chatPeer), ({ id }) => ({
    convertedFromPeerId: id,
    transitionEndsAt: new Date(now + Duration.toMillis(CONNECT_CONVERSION_TRANSITION)),
  }));
});
