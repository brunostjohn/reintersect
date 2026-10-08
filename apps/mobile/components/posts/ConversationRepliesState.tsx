import type { QueryResultDetails } from "@reintersect/database/zero";
import { m } from "@reintersect/copy/messages";
import { ListError } from "@/components/ListError";
import { OfflineState } from "@/components/OfflineState";
import { ReplySkeleton } from "@/components/posts/PostSkeletons";

export interface ConversationRepliesStateProps {
  details: QueryResultDetails | undefined;
  offline: boolean;
  commentCount: number;
}

export const ConversationRepliesState = ({
  details,
  offline,
  commentCount,
}: ConversationRepliesStateProps) => {
  if (details?.type === "error") {
    return (
      <ListError
        message={m.mobile_conversation_id_couldn_t_load_replies()}
        action={{ label: m.common_actions_retry(), onPress: details.retry }}
      />
    );
  }

  const loading = details?.type !== "complete";

  if (loading && offline) return <OfflineState />;

  if (loading && commentCount > 0) {
    return (
      <>
        <ReplySkeleton />
        <ReplySkeleton />
      </>
    );
  }

  return null;
};
