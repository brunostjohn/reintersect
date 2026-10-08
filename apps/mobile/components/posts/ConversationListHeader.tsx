import type { QueryResultDetails } from "@reintersect/database/zero";
import type { Post } from "@/components/posts/postContext";
import { m } from "@reintersect/copy/messages";
import { ListError } from "@/components/ListError";
import { OfflineBanner } from "@/components/OfflineState";
import { PostBlock } from "@/components/posts/PostBlock";
import { PostBlockSkeleton } from "@/components/posts/PostSkeletons";

export interface ConversationListHeaderProps {
  post: Post | undefined;
  postDetails: QueryResultDetails;
  offline: boolean;
  decisionId: string | undefined;
  revealCallId: string | undefined;
  onDecisionOffset: (offsetY: number) => void;
  onCallOffset: (offsetY: number) => void;
  bodyFlash: number;
  onBodyOffset: (offsetY: number) => void;
}

export const ConversationListHeader = ({
  post,
  postDetails,
  offline,
  decisionId,
  revealCallId,
  onDecisionOffset,
  onCallOffset,
  bodyFlash,
  onBodyOffset,
}: ConversationListHeaderProps) => {
  if (post) {
    return (
      <>
        {offline ? <OfflineBanner /> : null}
        <PostBlock
          decisionId={decisionId}
          onDecisionLayout={(event) => onDecisionOffset(event.nativeEvent.layout.y)}
          revealCallId={revealCallId}
          onCallRevealOffset={onCallOffset}
          bodyFlash={bodyFlash}
          onBodyLayout={(event) => onBodyOffset(event.nativeEvent.layout.y)}
        />
      </>
    );
  }

  if (postDetails.type === "error") {
    return (
      <ListError
        message={m.mobile_conversation_load_failed()}
        action={{ label: m.common_actions_retry(), onPress: postDetails.retry }}
      />
    );
  }

  return <PostBlockSkeleton />;
};
