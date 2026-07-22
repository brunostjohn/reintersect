export interface FormatReplyPermalinkHashOptions {
  replyId: string;
  parentReplyId?: string | null;
}

export interface ParentReplyPermalinkTarget {
  kind: "reply";
  replyId: string;
}

export interface SubreplyPermalinkTarget {
  kind: "subreply";
  parentReplyId: string;
  replyId: string;
}

export type ReplyPermalinkTarget = ParentReplyPermalinkTarget | SubreplyPermalinkTarget;

const REPLY_PREFIX = "#reply-";
const SUBREPLY_SEPARATOR = "-subreply-";

export const formatReplyPermalinkHash = ({
  replyId,
  parentReplyId,
}: FormatReplyPermalinkHashOptions) =>
  parentReplyId
    ? `${REPLY_PREFIX}${parentReplyId}${SUBREPLY_SEPARATOR}${replyId}`
    : `${REPLY_PREFIX}${replyId}`;

export const parseReplyPermalinkHash = (hash: string): ReplyPermalinkTarget | undefined => {
  if (!hash.startsWith(REPLY_PREFIX)) return;

  const value = hash.slice(REPLY_PREFIX.length);
  const separatorIndex = value.indexOf(SUBREPLY_SEPARATOR);

  if (separatorIndex === -1) {
    return value ? { kind: "reply", replyId: value } : undefined;
  }

  const parentReplyId = value.slice(0, separatorIndex);
  const replyId = value.slice(separatorIndex + SUBREPLY_SEPARATOR.length);

  if (!(parentReplyId && replyId)) return;

  return { kind: "subreply", parentReplyId, replyId };
};
