import type { ChatAnchorRow } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { formatLastActivity } from "@/components/chat/model/chatGrouping";

interface AnchorActivityOptions extends Pick<ChatAnchorRow, "replyCount" | "lastReplyAt"> {
  readonly now: number;
}

export const anchorActivity = ({ replyCount, lastReplyAt, now }: AnchorActivityOptions) => {
  if (replyCount === 0) return m.circle_chat_stream_anchor_no_replies();

  const replies = m.common_counts_replies({ count: replyCount });

  return lastReplyAt === null
    ? replies
    : m.circle_chat_stream_anchor_activity({
        replies,
        time: formatLastActivity({ at: lastReplyAt, now }),
      });
};
