import type { FileSearchResult } from "./types";
import {
  chatMessagePath,
  formatAssetPermalinkHash,
  formatReplyPermalinkHash,
  videoMomentSearch,
} from "@reintersect/effect/schema";
import { resolve } from "$app/paths";

export interface AssetDestinationOptions
  extends Pick<
    FileSearchResult,
    "id" | "postId" | "circleSlug" | "commentId" | "commentParentId" | "conversationId"
  > {
  page?: number;
  timeMs?: number;
}

export const conversationPath = (circleSlug: string, postId: string) =>
  resolve(`/circles/${circleSlug}/conversation/${postId}`);

const locationSuffix = ({
  id,
  page,
  timeMs,
  commentId,
  commentParentId,
}: AssetDestinationOptions) => {
  if (timeMs === undefined) {
    return formatAssetPermalinkHash({
      fileUploadId: id,
      page,
      parentReplyId: commentParentId,
      replyId: commentId,
    });
  }

  const search = videoMomentSearch({ fileUploadId: id, timeMs });

  return commentId
    ? `${search}${formatReplyPermalinkHash({ parentReplyId: commentParentId, replyId: commentId })}`
    : search;
};

export const assetDestination = (options: AssetDestinationOptions) => {
  const { postId, circleSlug, commentId, conversationId } = options;
  const suffix = locationSuffix(options);

  if (postId && circleSlug) return `${conversationPath(circleSlug, postId)}${suffix}`;
  if (commentId && circleSlug)
    return chatMessagePath({ messageId: commentId, teamSlug: circleSlug });
  if (conversationId) return `${resolve(`/agents/${conversationId}`)}${suffix}`;

  return undefined;
};
