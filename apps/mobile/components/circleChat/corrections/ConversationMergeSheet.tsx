import type { ConversationPickerRequest } from "./ConversationPickerSheet";
import type { ConversationTarget } from "./correctionOptions";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { CIRCLE_CHAT_PANE_PAGE_SIZE, getCircleChatPaneEventsPageQuery } from "@reintersect/zero";
import { ConversationPickerSheet } from "./ConversationPickerSheet";
import { mergedRootMessageIds } from "./correctionOptions";

export interface MergeChoice {
  readonly target: ConversationTarget;
  readonly messageIds: ReadonlyArray<string>;
}

export interface ConversationMergeRequest {
  readonly key: number;
  readonly sourcePostId: string;
  readonly onMerge: (choice: MergeChoice) => void;
}

export interface ConversationMergeSheetProps {
  readonly teamId: string;
  readonly request: ConversationMergeRequest | null;
  readonly onDismiss: () => void;
}

export const ConversationMergeSheet = ({
  teamId,
  request,
  onDismiss,
}: ConversationMergeSheetProps) => {
  const [latestEvents] = useQuery(
    request !== null &&
      getCircleChatPaneEventsPageQuery({
        teamId,
        postId: request.sourcePostId,
        dir: "backward",
        limit: CIRCLE_CHAT_PANE_PAGE_SIZE,
        start: null,
      }),
    { ttl: "1m" },
  );
  const picker: ConversationPickerRequest | null =
    request === null
      ? null
      : {
          key: request.key,
          title: m.circle_chat_machine_merge_into(),
          exclude: [request.sourcePostId],
          onPick: (target) =>
            request.onMerge({ target, messageIds: mergedRootMessageIds(latestEvents ?? []) }),
        };

  return <ConversationPickerSheet teamId={teamId} request={picker} onDismiss={onDismiss} />;
};
