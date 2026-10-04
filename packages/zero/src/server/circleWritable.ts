import { PrismaService } from "@reintersect/database";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import { CONNECT_ENDED_PEER_STATUSES } from "@reintersect/effect/schema";
import { Effect } from "effect";

export const assertCircleWritableViaPrisma = Effect.fn("connect.assertCircleWritable.prisma")(
  function* (teamId: string) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan("team.id", teamId);

    const readOnlyPeer = yield* db.teamConnectionPeer.findFirst({
      where: {
        teamId,
        role: "peer",
        OR: [
          { status: { in: [...CONNECT_ENDED_PEER_STATUSES] } },
          {
            connection: {
              peers: { some: { role: "host", status: { in: [...CONNECT_ENDED_PEER_STATUSES] } } },
            },
          },
        ],
      },
      select: { id: true },
    });

    if (readOnlyPeer !== null) return yield* new ConnectCircleReadOnlyError();
  },
);
