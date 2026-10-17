import type { ViewToken } from "@legendapp/list/react-native";
import type { Post } from "@/components/posts/postContext";
import type { ConversationEvent } from "@/components/posts/TimelineRow";
import { createId } from "@paralleldrive/cuid2";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { useRef } from "react";
import { useMyMemberId } from "@/lib/member";
import { runMutation } from "@/lib/runMutation";

type Reply = NonNullable<ConversationEvent["reply"]>;

interface UnreadOptions {
  reply: Reply;
  myMemberId: string;
  lastSeenReplyTime: number;
}

const isUnreadReply = ({ reply, myMemberId, lastSeenReplyTime }: UnreadOptions) =>
  reply.authorId !== myMemberId && reply.createdAt > lastSeenReplyTime;

const readTarget = (reply: Reply) =>
  reply.repliesToId
    ? {
        post: undefined,
        threads: [
          { commentId: reply.repliesToId, seenSubreplyId: reply.id, subscriberId: createId() },
        ],
      }
    : { post: { seenReplyId: reply.id, subscriberId: createId() }, threads: [] };

export const useMarkRepliesRead = (post: Post | undefined) => {
  const z = useZero();
  const myMemberId = useMyMemberId();
  const marked = useRef(new Set<string>());

  return ({ viewableItems }: { viewableItems: ViewToken<ConversationEvent>[] }) => {
    if (!post) return;
    const lastSeenReplyTime = post.subscribers?.lastSeenReplyTime ?? 0;
    for (const { item } of viewableItems) {
      const reply = item?.reply;
      if (!(reply && isUnreadReply({ reply, myMemberId, lastSeenReplyTime }))) continue;
      if (marked.current.has(reply.id)) continue;
      marked.current.add(reply.id);
      runMutation(
        z.mutate(mutators.comment.markManyAsRead({ postId: post.id, ...readTarget(reply) })),
        { silent: true },
      );
    }
  };
};
