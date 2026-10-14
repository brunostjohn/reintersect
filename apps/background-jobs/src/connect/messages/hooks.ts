import type { TeamConnectionPeer } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { connectedChatEnabled, isChatCapableCircle } from "@reintersect/database/circleChat";
import { CHAT_CAPABLE_PEER_SELECT } from "@reintersect/database/circleChat/prisma";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { Effect, Option } from "effect";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import { ChatMirrorHooks } from "#connect/messages/types";

export const chatMirrorHooks = Effect.gen(function* () {
  const flag = yield* Effect.serviceOption(CircleChatFlag);
  const scheduling = yield* Effect.serviceOption(StructuringScheduling);

  return ChatMirrorHooks.of({ flag, scheduling });
});

export const mirrorsChatMessages = Effect.fn("connect.messages.mirrors")(function* (
  targetPeer: TeamConnectionPeer,
) {
  const db = yield* PrismaService;
  const { flag } = yield* ChatMirrorHooks;

  const teamId = Option.fromNullable(targetPeer.teamId);

  if (Option.isNone(flag) || Option.isNone(teamId)) return false;

  const team = yield* db.team.findUnique({
    where: { id: teamId.value },
    select: { kind: true, orgId: true, connectPeer: { select: CHAT_CAPABLE_PEER_SELECT } },
  });
  const chatCircle = Option.filter(
    Option.fromNullable(team),
    (row) => row.kind === "chat" && isChatCapableCircle(row),
  );

  if (Option.isNone(chatCircle)) return false;
  if (!(yield* flag.value.isEnabled(chatCircle.value.orgId))) return false;

  return yield* connectedChatEnabled({ circle: chatCircle.value, isEnabled: flag.value.isEnabled });
});
