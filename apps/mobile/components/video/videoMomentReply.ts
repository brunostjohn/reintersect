import type { VideoMomentAttrs } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { VideoMomentReplySearchParams, VideoMomentReplyTarget } from "./types";
import { makeVideoMomentNode, VideoMomentAttrsSchema } from "@reintersect/tiptap/isomorphic";
import { Schema } from "effect";

const TRAILING_SPACE: JSONContent = { type: "text", text: " " };

const VideoMomentReplyParamsSchema = Schema.Struct({
  ...VideoMomentAttrsSchema.fields,
  timeMs: Schema.compose(Schema.NumberFromString, VideoMomentAttrsSchema.fields.timeMs),
});

const decodeVideoMomentReplyParams = Schema.decodeUnknownOption(VideoMomentReplyParamsSchema);

export const isVideoMomentLabel = Schema.is(VideoMomentAttrsSchema.fields.label);

interface VideoMomentReplyHrefOptions {
  target: VideoMomentReplyTarget;
  moment: VideoMomentAttrs;
}

export const videoMomentReplyHref = ({ target, moment }: VideoMomentReplyHrefOptions) => ({
  pathname: "/conversation/[id]" as const,
  params: {
    id: target.postId,
    momentAssetId: moment.assetId,
    momentTimeMs: String(moment.timeMs),
    momentLabel: moment.label,
    ...(target.threadRootId !== null && { momentThreadId: target.threadRootId }),
    ...(target.replyId !== null && { replyId: target.replyId }),
    ...(target.parentReplyId !== null && { parentReplyId: target.parentReplyId }),
  },
});

export const parseVideoMomentReply = ({
  momentAssetId,
  momentTimeMs,
  momentLabel,
}: VideoMomentReplySearchParams) =>
  decodeVideoMomentReplyParams({
    assetId: momentAssetId,
    timeMs: momentTimeMs,
    label: momentLabel,
  });

export const withVideoMoment = (content: JSONContent, moment: VideoMomentAttrs) => {
  const momentInline = [makeVideoMomentNode(moment), TRAILING_SPACE];
  const [first, ...rest] = content.content ?? [];

  if (first?.type === "paragraph") {
    return {
      ...content,
      content: [{ ...first, content: [...momentInline, ...(first.content ?? [])] }, ...rest],
    };
  }

  return {
    ...content,
    content: [{ type: "paragraph", content: momentInline }, ...(content.content ?? [])],
  };
};
