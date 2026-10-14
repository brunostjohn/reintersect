import type { ConnectViewSurface } from "@reintersect/effect/schema";
import type { ViewContext } from "./viewContext";
import { PrismaService } from "@reintersect/database";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { CHAT_CAPABLE_PEER_SELECT } from "@reintersect/database/circleChat/prisma";
import { Effect, Option } from "effect";
import { circleChatEnabled } from "#circleChat/flag";
import { DbError } from "#errors/index";

const surfaceFailure = () => new DbError({ message: "Failed to load the shared circle" });

const CONVERSATIONS: ConnectViewSurface = "conversations";

const CHAT: ConnectViewSurface = "chat";

export const loadViewSurface = Effect.fn("connect.view.surface")(function* ({
  circle,
}: ViewContext) {
  const db = yield* PrismaService;

  const team = yield* db.team
    .findUnique({
      where: { id: circle.id },
      select: { kind: true, connectPeer: { select: CHAT_CAPABLE_PEER_SELECT } },
    })
    .pipe(Effect.mapError(surfaceFailure));
  const chatCircle = Option.filter(
    Option.fromNullable(team),
    (row) => row.kind === "chat" && isChatCapableCircle(row),
  );

  if (Option.isNone(chatCircle)) return CONVERSATIONS;

  const owner = yield* db.member
    .findFirst({
      where: { organizationId: circle.orgId, role: "owner", deactivated: false },
      orderBy: { createdAt: "asc" },
      select: { userId: true },
    })
    .pipe(Effect.mapError(surfaceFailure), Effect.map(Option.fromNullable));

  return yield* Option.match(owner, {
    onNone: () => Effect.succeed(CONVERSATIONS),
    onSome: ({ userId }) =>
      Effect.map(circleChatEnabled({ orgId: circle.orgId, userId }), (enabled) =>
        enabled ? CHAT : CONVERSATIONS,
      ),
  });
});
