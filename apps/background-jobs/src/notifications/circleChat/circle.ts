import type { ChatNotificationCircle } from "#notifications/circleChat/types";
import { PrismaService } from "@reintersect/database";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { CHAT_CAPABLE_PEER_SELECT } from "@reintersect/database/circleChat/prisma";
import { Effect, Option } from "effect";
import { chatNotificationsEnabled } from "#notifications/circleChat/flag";

export const loadChatNotificationCircle = Effect.fn("circleChat.notifications.loadCircle")(
  function* (teamId: string) {
    const db = yield* PrismaService;

    const team = yield* db.team
      .findUnique({
        where: { id: teamId },
        select: {
          id: true,
          orgId: true,
          kind: true,
          slug: true,
          name: true,
          emoji: true,
          connectPeer: { select: CHAT_CAPABLE_PEER_SELECT },
        },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(team) || team.value.kind !== "chat" || !isChatCapableCircle(team.value)) {
      return Option.none<ChatNotificationCircle>();
    }

    const enabled = yield* chatNotificationsEnabled(team.value.orgId);

    if (!enabled) return Option.none<ChatNotificationCircle>();

    return Option.some<ChatNotificationCircle>({
      teamId: team.value.id,
      organizationId: team.value.orgId,
      slug: team.value.slug,
      label: `${team.value.emoji}${team.value.name}`,
    });
  },
);

export const conversationInChatCircle = Effect.fn("circleChat.notifications.conversationInChat")(
  function* (postId: string) {
    const db = yield* PrismaService;

    const card = yield* db.conversationCard
      .findUnique({ where: { id: postId }, select: { teamId: true } })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(card)) return false;

    return Option.isSome(yield* loadChatNotificationCircle(card.value.teamId));
  },
);
