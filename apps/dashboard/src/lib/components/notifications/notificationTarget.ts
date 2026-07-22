import { parseReplyPermalinkHash } from "@reintersect/effect/schema";

export interface NotificationPrefetchTarget {
  postId: string;
  replyId?: string;
}

export const resolveNotificationPrefetchTarget = (
  redirectUrl: string | null | undefined,
  appUrl: string,
): NotificationPrefetchTarget | undefined => {
  if (!redirectUrl) return;

  try {
    const url = new URL(redirectUrl, appUrl);
    const segments = url.pathname.split("/").filter(Boolean);
    const [circlesSegment, circleSlug, conversationSegment, postId] = segments;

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
    const replyId = permalink?.kind === "subreply" ? permalink.parentReplyId : permalink?.replyId;

    return { postId, replyId };
  } catch {
    return;
  }
};
