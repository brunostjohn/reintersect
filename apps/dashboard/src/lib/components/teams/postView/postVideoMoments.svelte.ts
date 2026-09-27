import type { VideoMomentAttrs } from "@reintersect/tiptap/isomorphic";
import type {
  VideoMomentActions,
  VideoMomentQuote,
  VideoMomentReactOptions,
  VideoMomentUnreactOptions,
} from "@reintersect/tiptap-svelte";
import type { VideoReactionPickerArgs } from "@reintersect/ui/video-player";
import type { JSONContent } from "@tiptap/core";
import type { FrontendAnalyticsEventProperties } from "$lib/analytics/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { makeVideoMomentNode, makeVideoQuoteNode } from "@reintersect/tiptap/isomorphic";
import { mutators } from "@reintersect/zero";
import { getContext, type Snippet, setContext } from "svelte";
import { analytics } from "$lib/analytics";
import { useThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
import { useZeroMutation } from "$lib/components/zero";

const POST_VIDEO_MOMENTS_CTX_KEY = Symbol("postVideoMoments");

const TRAILING_SPACE: JSONContent = { type: "text", text: " " };

const EMPTY_PARAGRAPH: JSONContent = { type: "paragraph" };

export type VideoMomentTarget = { kind: "post" } | { kind: "thread"; rootReplyId: string };

export type VideoMomentReplySource =
  FrontendAnalyticsEventProperties["video_moment_reply_started"]["source"];

export type ComposerInsert = (nodes: JSONContent[]) => void;

export interface VideoMomentPost {
  readonly id: string;
}

export type VideoMomentReactionPicker = Snippet<[VideoReactionPickerArgs]>;

interface ReplyStartedOptions {
  target: VideoMomentTarget;
  moment: Pick<VideoMomentAttrs, "assetId" | "timeMs">;
  source: VideoMomentReplySource;
}

const COMPOSER_OF_TARGET = {
  post: "post_composer",
  thread: "thread_composer",
} as const;

const SURFACE_OF_TARGET = {
  post: "post",
  thread: "reply",
} as const;

export class PostVideoMoments {
  readonly #getPost: () => VideoMomentPost;
  readonly #reactionPicker: VideoMomentReactionPicker | undefined;
  readonly #threadComposer = useThreadComposerState();
  readonly #createReaction = useZeroMutation(() => ({
    mutator: mutators.videoMomentReaction.create,
    errorMessage: m.video_reaction_add_failed(),
  }));
  readonly #deleteReaction = useZeroMutation(() => ({
    mutator: mutators.videoMomentReaction.delete,
    errorMessage: m.video_reaction_remove_failed(),
  }));
  #insertIntoComposer: ComposerInsert | undefined;

  constructor(getPost: () => VideoMomentPost, reactionPicker?: VideoMomentReactionPicker) {
    this.#getPost = getPost;
    this.#reactionPicker = reactionPicker;
  }

  registerComposer = (insert: ComposerInsert) => {
    this.#insertIntoComposer = insert;

    return () => {
      if (this.#insertIntoComposer === insert) this.#insertIntoComposer = undefined;
    };
  };

  actionsFor = (target: VideoMomentTarget) =>
    ({
      surface: SURFACE_OF_TARGET[target.kind],
      reactionPicker: this.#reactionPicker,
      replyAt: (moment: VideoMomentAttrs, source: VideoMomentReplySource = "overlay") => {
        if (!this.#insert(target, [makeVideoMomentNode(moment), TRAILING_SPACE])) return;

        this.#captureReplyStarted({ target, moment, source });
      },
      quoteAt: (quote: VideoMomentQuote) => {
        if (!this.#insert(target, [makeVideoQuoteNode(quote), EMPTY_PARAGRAPH])) return;

        this.#captureReplyStarted({ target, moment: quote, source: "transcript_quote" });
      },
      react: this.react,
      unreact: this.unreact,
    }) satisfies VideoMomentActions;

  react = ({ fileUploadId, emoji, timeMs, source }: VideoMomentReactOptions) => {
    void this.#createReaction.mutate({
      id: createId(),
      fileUploadId,
      emoji,
      timeMs,
      createdAt: Date.now(),
    });
    analytics.capture("video_moment_reaction_selected", {
      file_upload_id: fileUploadId,
      emoji,
      action: "add",
      source,
    });
  };

  unreact = ({ id, fileUploadId, emoji, source }: VideoMomentUnreactOptions) => {
    void this.#deleteReaction.mutate({ id });
    analytics.capture("video_moment_reaction_selected", {
      file_upload_id: fileUploadId,
      emoji,
      action: "remove",
      source,
    });
  };

  #insert(target: VideoMomentTarget, nodes: JSONContent[]) {
    if (target.kind === "thread") this.#threadComposer.open(target.rootReplyId);
    else this.#threadComposer.replyToPost({ focus: false });

    const insert = this.#insertIntoComposer;
    if (!insert) return false;

    insert(nodes);
    return true;
  }

  #captureReplyStarted({ target, moment, source }: ReplyStartedOptions) {
    analytics.capture("video_moment_reply_started", {
      file_upload_id: moment.assetId,
      post_id: this.#getPost().id,
      target: COMPOSER_OF_TARGET[target.kind],
      time_ms: moment.timeMs,
      source,
    });
  }
}

export const providePostVideoMoments = (
  getPost: () => VideoMomentPost,
  reactionPicker?: VideoMomentReactionPicker,
) => setContext(POST_VIDEO_MOMENTS_CTX_KEY, new PostVideoMoments(getPost, reactionPicker));

export const usePostVideoMoments = () =>
  getContext<PostVideoMoments | undefined>(POST_VIDEO_MOMENTS_CTX_KEY);
