import { parseReplyPermalinkHash } from "@reintersect/effect/schema";

const AGENT_CONVERSATION_LIST_SEGMENT = "all";

export type NotificationPrefetchTarget =
  | { kind: "post"; postId: string; circleSlug: string; replyId?: string }
  | { kind: "dm"; memberId: string }
  | { kind: "circle"; circleSlug: string }
  | { kind: "circleApps"; circleSlug: string; streamId?: string; showAll: boolean }
  | { kind: "agent"; conversationId: string };

export const resolveNotificationPrefetchTarget = (
  redirectUrl: string | null | undefined,
  appUrl: string,
): NotificationPrefetchTarget | undefined => {
  if (!redirectUrl) return;

  try {
    const url = new URL(redirectUrl, appUrl);
    const segments = url.pathname.split("/").filter(Boolean);

    if (segments.length === 2 && segments[0] === "people" && segments[1]) {
      return { kind: "dm", memberId: segments[1] };
    }

    if (
      segments.length === 2 &&
      segments[0] === "agents" &&
      segments[1] &&
      segments[1] !== AGENT_CONVERSATION_LIST_SEGMENT
    ) {
      return { kind: "agent", conversationId: segments[1] };
    }

    const [circlesSegment, circleSlug, conversationSegment, postId] = segments;
    if (segments.length === 2 && circlesSegment === "circles" && circleSlug) {
      return { kind: "circle", circleSlug };
    }

    if (
      segments.length === 3 &&
      circlesSegment === "circles" &&
      circleSlug &&
      conversationSegment === "app-streams"
    ) {
      return {
        kind: "circleApps",
        circleSlug,
        streamId: url.searchParams.get("stream") ?? undefined,
        showAll: url.searchParams.get("scope") === "all",
      };
    }

    if (
      segments.length !== 4 ||
      circlesSegment !== "circles" ||
      !circleSlug ||
      conversationSegment !== "conversation" ||
      !postId
    ) {
      return;
    }

    const permalink = parseReplyPermalinkHash(url.hash);
    const replyId = permalink?.replyId;

    return { kind: "post", postId, circleSlug, replyId };
  } catch {
    return;
  }
};
