import type { VideoMomentAttrs } from "@reintersect/tiptap/isomorphic";
import type { VideoReactionPickerArgs } from "@reintersect/ui/video-player";
import type { JSONContent } from "@tiptap/core";
import type { Snippet } from "svelte";
import type { FrontendAnalyticsEventProperties } from "$lib/analytics/types";
import type { ReplyWithContent } from "$lib/components/circleChat/quotes/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { makeVideoMomentNode, makeVideoQuoteNode } from "@reintersect/tiptap/isomorphic";
import { setVideoMomentActions } from "@reintersect/tiptap-svelte";
import { mutators } from "@reintersect/zero";
import { analytics } from "$lib/analytics";
import { useZeroMutation } from "$lib/components/zero";

interface ChatVideoMomentsOptions {
  readonly reply: () => ReplyWithContent | undefined;
  readonly reactionPicker: Snippet<[VideoReactionPickerArgs]>;
}

const TRAILING_SPACE: JSONContent = { type: "text", text: " " };

const EMPTY_PARAGRAPH: JSONContent = { type: "paragraph" };

type ReplySource = FrontendAnalyticsEventProperties["video_moment_reply_started"]["source"];

interface ReplyStartedOptions {
  readonly reply: ReplyWithContent | undefined;
  readonly content: ReadonlyArray<JSONContent>;
  readonly moment: Pick<VideoMomentAttrs, "assetId" | "timeMs">;
  readonly source: ReplySource;
}

const startReply = ({ reply, content, moment, source }: ReplyStartedOptions) => {
  if (!reply) return;

  reply(content);
  analytics.capture("video_moment_reply_started", {
    file_upload_id: moment.assetId,
    target: "chat_composer",
    time_ms: moment.timeMs,
    source,
  });
};

export const provideChatVideoMoments = ({ reply, reactionPicker }: ChatVideoMomentsOptions) => {
  const create = useZeroMutation(() => ({
    mutator: mutators.videoMomentReaction.create,
    errorMessage: m.video_reaction_add_failed(),
  }));
  const remove = useZeroMutation(() => ({
    mutator: mutators.videoMomentReaction.delete,
    errorMessage: m.video_reaction_remove_failed(),
  }));

  setVideoMomentActions({
    surface: "reply",
    reactionPicker,
    replyAt: (moment, source = "overlay") =>
      startReply({
        reply: reply(),
        content: [makeVideoMomentNode(moment), TRAILING_SPACE],
        moment,
        source,
      }),
    quoteAt: (quote) =>
      startReply({
        reply: reply(),
        content: [makeVideoQuoteNode(quote), EMPTY_PARAGRAPH],
        moment: quote,
        source: "transcript_quote",
      }),
    react: ({ fileUploadId, emoji, timeMs, source }) => {
      void create.mutate({ id: createId(), fileUploadId, emoji, timeMs, createdAt: Date.now() });
      analytics.capture("video_moment_reaction_selected", {
        file_upload_id: fileUploadId,
        emoji,
        action: "add",
        source,
      });
    },
    unreact: ({ id, fileUploadId, emoji, source }) => {
      void remove.mutate({ id });
      analytics.capture("video_moment_reaction_selected", {
        file_upload_id: fileUploadId,
        emoji,
        action: "remove",
        source,
      });
    },
  });
};
