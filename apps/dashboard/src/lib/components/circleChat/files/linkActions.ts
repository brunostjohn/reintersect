import type { LinkShare } from "./linksModel";
import { chatMessagePath } from "@reintersect/effect/schema";
import { analytics } from "$lib/analytics";

type JumpShare = Pick<LinkShare, "messageId" | "place">;

interface JumpHrefOptions {
  readonly share: JumpShare;
  readonly teamSlug: string;
  readonly hrefFor: (postId: string) => string;
}

export const linkJumpPanePostId = ({ messageId, place }: JumpShare) =>
  messageId === null && place?.kind === "conversation" ? place.postId : null;

export const linkJumpHref = ({ share, teamSlug, hrefFor }: JumpHrefOptions) => {
  if (share.messageId !== null) return chatMessagePath({ teamSlug, messageId: share.messageId });

  const postId = linkJumpPanePostId(share);

  return postId === null ? null : hrefFor(postId);
};

export const captureLinkOpened = (teamId: string) =>
  analytics.capture("circle_chat_link_opened", { target_circle_id: teamId, from: "files" });
