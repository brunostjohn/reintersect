import type { ViewCircle, ViewerChatTabs } from "@reintersect/connect-svelte/types";
import type { ConnectViewPathOptions } from "@reintersect/effect/schema/permalinkUrls";
import {
  connectConversationsPath,
  connectViewPath,
} from "@reintersect/effect/schema/permalinkUrls";
import { connectMessagePagePath } from "./links";

export const viewerSurface = (circle: ViewCircle | undefined) =>
  circle?.surface === "chat" ? "chat" : "conversations";

export interface ViewerPageSurfaceOptions {
  readonly circle: ViewCircle | undefined;
  readonly messageId: string | null;
}

export const viewerPageSurface = ({ circle, messageId }: ViewerPageSurfaceOptions) =>
  circle !== undefined && (messageId !== null || viewerSurface(circle) === "chat")
    ? "chat"
    : "conversations";

export interface ViewerTabsOptions {
  readonly view: ConnectViewPathOptions;
  readonly current: ViewerChatTabs["current"];
}

export const viewerTabs = ({ view, current }: ViewerTabsOptions) => ({
  current,
  chatHref: connectViewPath(view),
  conversationsHref: connectConversationsPath(view),
});

export interface ViewerLinkedChatTabsOptions {
  readonly view: ConnectViewPathOptions;
  readonly messageId: string | null;
}

export const viewerLinkedChatTabs = ({ view, messageId }: ViewerLinkedChatTabsOptions) => ({
  current: "chat" as const,
  chatHref: connectMessagePagePath({ ...view, messageId }),
  conversationsHref: connectViewPath(view),
});
