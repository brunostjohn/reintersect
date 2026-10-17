import type { useZero } from "@reintersect/database/zero/react";
import type { ChatPageArgs } from "@/hooks/chat/types";
import type { DmCursor, DmMessage } from "./types";
import { DM_MESSAGES_PAGE_SIZE, getDmMessagesPageQuery, queries } from "@reintersect/zero";
import { reintersectClosedSince } from "@/components/chat/extras/relativeDays";
import { CIRCLE_CHAT_PRELOAD_TTL } from "@/components/circleChat/circleChatPreload";
import { seedArgs } from "@/hooks/chat/chatPages";

type Zero = ReturnType<typeof useZero>;

const OPTIONS = { ttl: CIRCLE_CHAT_PRELOAD_TTL };

interface DmMessagesPageOptions {
  readonly partnerId: string;
  readonly args: ChatPageArgs<DmCursor>;
}

export const dmMessagesPage = ({ partnerId, args: { dir, limit, start } }: DmMessagesPageOptions) =>
  getDmMessagesPageQuery({ personId: partnerId, dir, limit, start });

export const dmSeedPage = (partnerId: string) =>
  dmMessagesPage({ partnerId, args: seedArgs<DmCursor>(DM_MESSAGES_PAGE_SIZE) });

export const dmCursorOf = ({ id, createdAt }: Pick<DmMessage, "id" | "createdAt">) => ({
  id,
  createdAt,
});

interface DmSingleMessageOptions {
  readonly partnerId: string;
  readonly id: string;
}

export const dmSingleMessage = ({ partnerId, id }: DmSingleMessageOptions) =>
  queries.people.oneSingularMessage({ id, personId: partnerId });

interface DmPreloadOptions {
  readonly zero: Zero;
  readonly target: string;
}

export const preloadDmChatOpen = ({ zero, target: partnerId }: DmPreloadOptions) => [
  zero.preload(queries.people.person({ memberId: partnerId }), OPTIONS),
  zero.preload(queries.people.conversation({ fromMemberId: partnerId }), OPTIONS),
  zero.preload(queries.dmExtras.pairState({ personId: partnerId }), OPTIONS),
  zero.preload(queries.dmExtras.pairPromises({ personId: partnerId }), OPTIONS),
  zero.preload(
    queries.dmExtras.pairPromisesClosedByReintersect({
      personId: partnerId,
      sinceMs: reintersectClosedSince(Date.now()),
    }),
    OPTIONS,
  ),
  zero.preload(queries.dmExtras.myFollowUps({}), OPTIONS),
  zero.preload(queries.dmExtras.moveRequests({ personId: partnerId }), OPTIONS),
  zero.preload(dmSeedPage(partnerId), OPTIONS),
];
