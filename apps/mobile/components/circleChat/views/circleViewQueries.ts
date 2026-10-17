import type { TTL } from "@reintersect/database/zero";
import type { useZero } from "@reintersect/database/zero/react";
import type { AppLogQueryArgs } from "@/components/circleChat/apps/appLogFilters";
import type { PreloadHandle } from "@/components/circleChat/circleChatPreload";
import {
  APP_STREAM_LOG_PAGE_SIZE,
  CONVERSATIONS_PAGE_SIZE,
  getAppStreamLogPageQuery,
  getCircleChatConversationsPageQuery,
  queries,
} from "@reintersect/zero";
import { appLogQueryArgs } from "@/components/circleChat/apps/appLogFilters";
import {
  conversationsListArgs,
  NO_CONVERSATIONS_FILTERS,
} from "@/components/circleChat/views/conversations/conversationsFilters";

type Zero = ReturnType<typeof useZero>;

export type ConversationsPageArgs = Omit<
  Parameters<typeof getCircleChatConversationsPageQuery>[0],
  "limit" | "start" | "inclusive"
>;

export type CircleViewPreload = (zero: Zero) => PreloadHandle;

export const CIRCLE_VIEW_PRELOAD_TTL: TTL = "2m";

interface ConversationsPageOptions {
  readonly args: ConversationsPageArgs;
  readonly limit: number;
}

export interface AppLogPageOptions {
  readonly teamId: string;
  readonly args: AppLogQueryArgs;
  readonly limit: number;
}

export const conversationsPageQuery = ({ args, limit }: ConversationsPageOptions) =>
  getCircleChatConversationsPageQuery({ ...args, limit, start: null });

export const appLogPageQuery = ({ teamId, args, limit }: AppLogPageOptions) =>
  getAppStreamLogPageQuery({ teamId, ...args, dir: "backward", limit, start: null });

const OPTIONS = { ttl: CIRCLE_VIEW_PRELOAD_TTL };

export const circleViewPreloadWaves = (
  teamId: string,
): ReadonlyArray<ReadonlyArray<CircleViewPreload>> => [
  [
    (zero) => zero.preload(queries.circleChat.statuses({ teamId }), OPTIONS),
    (zero) => zero.preload(queries.publicLinks.circleLinks({ teamId }), OPTIONS),
    (zero) =>
      zero.preload(
        conversationsPageQuery({
          args: conversationsListArgs({ teamId, filters: NO_CONVERSATIONS_FILTERS, since: 0 }),
          limit: CONVERSATIONS_PAGE_SIZE,
        }),
        OPTIONS,
      ),
  ],
  [
    (zero) => zero.preload(queries.appStreams.forCircle({ teamId }), OPTIONS),
    (zero) => zero.preload(queries.circleChat.recentCards({ teamId }), OPTIONS),
    (zero) =>
      zero.preload(
        appLogPageQuery({
          teamId,
          args: appLogQueryArgs({ filters: { streams: [], query: "" }, streamIds: [] }),
          limit: APP_STREAM_LOG_PAGE_SIZE,
        }),
        OPTIONS,
      ),
  ],
  [(zero) => zero.preload(queries.circleChat.board({ teamId }), OPTIONS)],
];
