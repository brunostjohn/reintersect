import { formatMessagePermalinkHash, formatReplyPermalinkHash } from "@reintersect/effect/schema";
import { captureException } from "@sentry/sveltekit";
import { toast } from "svelte-sonner";

export const REPLY_SHARE_TITLE = "Reply on Reintersect";

interface ConversationPermalinkOptions {
  origin: string;
  postId: string;
  teamSlug: string;
}

export const getConversationPermalink = ({
  origin,
  postId,
  teamSlug,
}: ConversationPermalinkOptions) =>
  new URL(`/circles/${teamSlug}/conversation/${postId}`, origin).toString();

interface ReplyPermalinkOptions extends ConversationPermalinkOptions {
  parentReplyId?: string | null;
  replyId: string;
}

export const getReplyPermalink = ({
  origin,
  parentReplyId,
  postId,
  replyId,
  teamSlug,
}: ReplyPermalinkOptions) => {
  const permalink = new URL(getConversationPermalink({ origin, postId, teamSlug }));
  permalink.hash = formatReplyPermalinkHash({ parentReplyId, replyId });
  return permalink.toString();
};

interface MessagePermalinkOptions {
  origin: string;
  personId: string;
  messageId: string;
}

export const getMessagePermalink = ({ origin, personId, messageId }: MessagePermalinkOptions) => {
  const permalink = new URL(`/people/${personId}`, origin);
  permalink.hash = formatMessagePermalinkHash(messageId);
  return permalink.toString();
};

interface ConversationShareDataOptions extends ConversationPermalinkOptions {
  title: string;
}

export const getConversationShareData = ({
  origin,
  postId,
  teamSlug,
  title,
}: ConversationShareDataOptions): ShareData => ({
  title,
  url: getConversationPermalink({ origin, postId, teamSlug }),
});

export const getReplyShareData = (options: ReplyPermalinkOptions): ShareData => ({
  title: REPLY_SHARE_TITLE,
  url: getReplyPermalink(options),
});

interface NativeShareTarget {
  share?: (data?: ShareData) => Promise<void>;
}

const getNativeShareTarget = (): NativeShareTarget | undefined =>
  typeof navigator === "undefined" ? undefined : navigator;

export const supportsNativeShare = (
  target: NativeShareTarget | undefined = getNativeShareTarget(),
) => typeof target?.share === "function";

const isShareCancellation = (error: unknown) =>
  typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";

export const sharePermalink = (
  data: ShareData,
  target: NativeShareTarget | undefined = getNativeShareTarget(),
) => {
  if (!target?.share) return false;

  void target.share(data).catch((error: unknown) => {
    if (isShareCancellation(error)) return;

    captureException(error);
    toast.error("Couldn't share this link", {
      description: "Use Copy link instead.",
    });
  });

  return true;
};
