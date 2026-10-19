import type { TeamKind } from "@reintersect/effect/schema";
import type {
  CircleChatSurfaceCircle,
  CircleChatView,
} from "$lib/components/circleChat/shell/types";
import { circlePath } from "@reintersect/effect/schema";
import { Array, Option } from "effect";

export const CIRCLE_CHAT_VIEWS = [
  "chat",
  "conversations",
  "board",
  "table",
  "apps",
] as const satisfies ReadonlyArray<CircleChatView>;

export const CIRCLE_CHAT_NAV_VIEWS = [
  "chat",
  "conversations",
  "apps",
] as const satisfies ReadonlyArray<CircleChatView>;

export const CIRCLE_PANE_PARAM = "c";

const CIRCLE_ROUTE_ID = "/(app)/circles/[slug]";

const VIEW_SEGMENTS: Record<CircleChatView, string> = {
  chat: "",
  conversations: "/conversations",
  board: "/board",
  table: "/table",
  apps: "/app-streams",
};

interface CircleChatViewPathOptions {
  readonly teamSlug: string;
  readonly view: CircleChatView;
}

export const circleChatViewPath = ({ teamSlug, view }: CircleChatViewPathOptions) =>
  `${circlePath({ teamSlug })}${VIEW_SEGMENTS[view]}`;

interface CircleChatConversationsUrlFromLegacyViewOptions {
  readonly url: URL;
  readonly teamSlug: string;
  readonly view: "board" | "table";
}

export const circleChatConversationsUrlFromLegacyView = ({
  url,
  teamSlug,
  view,
}: CircleChatConversationsUrlFromLegacyViewOptions) => {
  const next = new URL(url);
  next.pathname = circleChatViewPath({ teamSlug, view: "conversations" });

  next.searchParams.set("display", view);

  return `${next.pathname}${next.search}${next.hash}`;
};

export const circleChatViewRouteId = (view: CircleChatView) =>
  `${CIRCLE_ROUTE_ID}${VIEW_SEGMENTS[view]}`;

export const circleChatViewForRoute = (routeId: string | null) =>
  Option.getOrUndefined(
    Array.findFirst(CIRCLE_CHAT_VIEWS, (view) => routeId === circleChatViewRouteId(view)),
  );

const CIRCLE_CONVERSATION_ROUTE_ID = `${CIRCLE_ROUTE_ID}/conversation/[id]`;

export const isCircleConversationRoute = (routeId: string | null) =>
  routeId === CIRCLE_CONVERSATION_ROUTE_ID;

interface ActiveCircleChatViewOptions {
  readonly pathname: string;
  readonly teamSlug: string;
}

const isAtOrUnder = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`);

export const activeCircleChatView = ({ pathname, teamSlug }: ActiveCircleChatViewOptions) => {
  const root = circlePath({ teamSlug });
  const onChat =
    pathname === root || pathname === `${root}/` || pathname.startsWith(`${root}/conversation/`);

  const activeView = Option.getOrUndefined(
    Array.findFirst(CIRCLE_CHAT_VIEWS, (view) =>
      view === "chat" ? onChat : isAtOrUnder(pathname, circleChatViewPath({ teamSlug, view })),
    ),
  );

  if (activeView === "board" || activeView === "table") return "conversations";

  return activeView;
};

interface CircleChatSurfaceOptions {
  readonly flag: boolean | undefined;
  readonly kind: TeamKind | undefined;
  readonly chatCapable: boolean;
}

export const isCircleChatSurface = ({ flag, kind, chatCapable }: CircleChatSurfaceOptions) =>
  flag === true && kind === "chat" && chatCapable;

interface CircleChatSurfaceStateOptions {
  readonly flag: boolean | undefined;
  readonly circle: CircleChatSurfaceCircle | undefined;
  readonly settled: boolean;
}

export const circleChatSurfaceState = ({
  flag,
  circle,
  settled,
}: CircleChatSurfaceStateOptions) => {
  if (flag === false) return "legacy";
  if (circle === undefined) return settled ? "legacy" : "pending";
  if (circle.kind !== "chat") return "legacy";
  if (flag === undefined) return "pending";
  if (circle.external && !settled) return "pending";

  return isCircleChatSurface({ flag, kind: circle.kind, chatCapable: circle.chatCapable })
    ? "chat"
    : "legacy";
};

export const paneConversationIdFrom = (url: URL) =>
  url.searchParams.get(CIRCLE_PANE_PARAM) || undefined;
