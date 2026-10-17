import type { Href } from "expo-router";
import { chatMessagePath, replyPath } from "@reintersect/effect/schema/permalinkUrls";
import { redirectUrlToRoute } from "@/lib/routes";

interface CitedTeam {
  readonly slug: string;
}

export interface CitedMessageLocation {
  readonly id: string;
  readonly postId: string | null;
  readonly repliesToId: string | null;
  readonly team?: CitedTeam | null;
  readonly post?: { readonly team?: CitedTeam | null } | null;
}

const citedMessagePath = (message: CitedMessageLocation) => {
  const teamSlug = message.team?.slug ?? message.post?.team?.slug;
  if (!teamSlug) return undefined;
  if (!message.postId) return chatMessagePath({ messageId: message.id, teamSlug });
  return replyPath({
    parentReplyId: message.repliesToId,
    postId: message.postId,
    replyId: message.id,
    teamSlug,
  });
};

export const citedMessageRoute = (message: CitedMessageLocation): Href | null => {
  const path = citedMessagePath(message);
  return path === undefined ? null : redirectUrlToRoute(path);
};
