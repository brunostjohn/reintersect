import type {
  ReintersectFilePartMatch,
  ReintersectFileSearchResult,
  ReintersectSearchCircle,
} from "#services/reintersectSearch/types";
import {
  formatAssetPermalinkHash,
  formatReplyPermalinkHash,
  getChatMessagePermalink,
  getConversationPermalink,
  videoMomentSearch,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Option } from "effect";
import { isChatMessage } from "#ai/tools/conversationReplies";
import { partPage, partStartMs } from "#services/reintersectSearch/fileHits";
import { circleContext } from "#services/reintersectSearch/format";

export interface FilePlacement
  extends Pick<
    ReintersectFileSearchResult,
    "circle" | "conversationId" | "conversationTitle" | "messageId" | "source"
  > {
  readonly baseUrl: string;
  readonly chat: boolean;
  readonly reply?: { readonly parentReplyId: string | null; readonly replyId: string };
}

interface FiledPost {
  readonly id: string;
  readonly conversationTitle: string;
}

export interface ReplyLocation {
  readonly id: string;
  readonly postId: string | null;
  readonly repliesToId: string | null;
  readonly streamEntry: { readonly id: string } | null;
  readonly post: Option.Option<FiledPost>;
}

interface ReplyPlacementOptions {
  readonly circle: ReintersectSearchCircle;
  readonly reply: ReplyLocation;
}

export const replyPlacement = ({ circle, reply }: ReplyPlacementOptions): FilePlacement =>
  Option.match(
    Option.filter(reply.post, () => !isChatMessage(reply)),
    {
      onNone: () => ({
        circle: circleContext(circle),
        ...Option.match(reply.post, {
          onNone: () => ({}),
          onSome: (post) => ({
            conversationId: post.id,
            conversationTitle: post.conversationTitle,
          }),
        }),
        messageId: reply.id,
        baseUrl: getChatMessagePermalink({
          origin: appUrl,
          teamSlug: circle.slug,
          messageId: reply.id,
        }),
        chat: true,
        source: "reply" as const,
      }),
      onSome: (post) => ({
        circle: circleContext(circle),
        conversationId: post.id,
        conversationTitle: post.conversationTitle,
        baseUrl: getConversationPermalink({
          origin: appUrl,
          postId: post.id,
          teamSlug: circle.slug,
        }),
        chat: false,
        reply: { parentReplyId: reply.repliesToId, replyId: reply.id },
        source: "reply" as const,
      }),
    },
  );

interface FileUrlOptions {
  readonly fileUploadId: string;
  readonly part: Option.Option<ReintersectFilePartMatch>;
  readonly placement: FilePlacement;
}

export const fileUrl = ({
  fileUploadId,
  part,
  placement: { baseUrl, chat, reply },
}: FileUrlOptions) => {
  if (chat) return baseUrl;

  return Option.match(partStartMs(part), {
    onNone: () =>
      `${baseUrl}${formatAssetPermalinkHash({ ...reply, fileUploadId, page: partPage(part) })}`,
    onSome: (timeMs) =>
      `${baseUrl}${videoMomentSearch({ fileUploadId, timeMs })}${
        reply ? formatReplyPermalinkHash(reply) : ""
      }`,
  });
};
