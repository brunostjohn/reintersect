import type { CircleScope } from "#circleChat/types";
import { PrismaService } from "@reintersect/database";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { CHAT_CAPABLE_PEER_SELECT } from "@reintersect/database/circleChat/prisma";
import { Effect, Option } from "effect";

export const openImportCircle = Effect.fn("chatImport.chat.openCircle")(function* (teamId: string) {
  const db = yield* PrismaService;

  const team = yield* db.team.findUnique({
    where: { id: teamId },
    select: {
      id: true,
      orgId: true,
      kind: true,
      connectPeer: { select: CHAT_CAPABLE_PEER_SELECT },
    },
  });

  return Option.map(
    Option.filter(
      Option.fromNullable(team),
      (found) => found.kind === "chat" && isChatCapableCircle(found),
    ),
    ({ id, orgId, kind }): CircleScope => ({ teamId: id, organizationId: orgId, kind }),
  );
});
