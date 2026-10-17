import type { TeamMemberReadStateSource } from "@reintersect/zero/helpers";
import type { ChatRow } from "@/components/chat/model/types";
import type { ChatRowSlots } from "@/components/chat/rows/types";
import type { AgreedNudgeCardProps } from "./AgreedNudgeCard";
import type { LoopStripProps } from "./LoopStrip";
import type { MachineActions } from "./types";
import { teamMemberReadState } from "@reintersect/zero/helpers";
import { Option } from "effect";
import { useCallback, useMemo, useState } from "react";
import { chatRowConversationId, chatRowKey } from "@/components/chat/model/chatGrouping";
import { useConversationPaneIntent } from "@/components/circleChat/useCircleChatIntent";
import { useDismissedReplyHints } from "@/components/posts/dismissedReplyHints";
import { useActiveMemberIds } from "@/lib/member";
import { ChatReplyHint } from "./ChatReplyHint";
import { ChatTopicChip } from "./ChatTopicChip";
import { FocusDepthRow } from "./FocusDepthRow";
import { loopStripSince } from "./loopStripState";
import { ProactiveAnnotation } from "./ProactiveAnnotation";
import { useChatFocus } from "./useChatFocus";
import { useMachineArrivals } from "./useMachineArrivals";

export interface CircleChatMachineOptions extends MachineActions {
  readonly membership: TeamMemberReadStateSource | undefined;
  readonly rows: ReadonlyArray<ChatRow>;
}

interface SinceLatch {
  readonly teamId: string;
  readonly since: number | null;
}

export const useCircleChatMachine = ({
  membership,
  rows,
  ...actions
}: CircleChatMachineOptions) => {
  const { teamId, teamSlug, jumpToMessage, openConversation, onPressStatus } = actions;
  const { userId } = useActiveMemberIds();
  const focus = useChatFocus({ teamId, rows });
  const arrivals = useMachineArrivals(rows);
  const dismissedHints = useDismissedReplyHints(userId);
  const preloadPane = useConversationPaneIntent();
  const [latch, setLatch] = useState<SinceLatch | null>(null);
  const preloadConversation = useCallback(
    (postId: string) => preloadPane({ teamId, postId }),
    [preloadPane, teamId],
  );

  if (membership !== undefined && latch?.teamId !== teamId) {
    setLatch({
      teamId,
      since: Option.getOrNull(loopStripSince(teamMemberReadState(membership).chatReadEntryId)),
    });
  }

  const machineActions = useMemo(
    (): MachineActions => ({ teamId, teamSlug, jumpToMessage, openConversation, onPressStatus }),
    [teamId, teamSlug, jumpToMessage, openConversation, onPressStatus],
  );

  const slots = useMemo(
    (): ChatRowSlots => ({
      wrapBody: (row, node) => (
        <FocusDepthRow
          focus={focus}
          rowKey={chatRowKey(row)}
          conversationId={chatRowConversationId(row)}
        >
          {node}
        </FocusDepthRow>
      ),
      renderChip: (row, chip) => (
        <ChatTopicChip
          row={row}
          chip={chip}
          focus={focus}
          arrivals={arrivals.chips}
          onPressStatus={onPressStatus}
          onPreloadConversation={preloadConversation}
        />
      ),
      renderProactive: (row, previous, flash) =>
        row.proactive === null ? null : (
          <ProactiveAnnotation
            key={row.messageId}
            row={row}
            proactive={row.proactive}
            previous={previous}
            flash={flash}
            actions={machineActions}
          />
        ),
      renderHint: (row) =>
        row.hint === null || dismissedHints.includes(row.messageId) ? null : (
          <ChatReplyHint
            key={row.messageId}
            hint={row.hint}
            messageId={row.messageId}
            filing={row.filing}
            surface="chat"
            arrivals={arrivals.hints}
          />
        ),
    }),
    [arrivals, dismissedHints, focus, machineActions, onPressStatus, preloadConversation],
  );

  const loopStrip = useMemo(
    (): LoopStripProps => ({
      teamId,
      since: latch?.teamId === teamId ? latch.since : null,
      focus,
    }),
    [focus, latch, teamId],
  );
  const nudge = useMemo(
    (): AgreedNudgeCardProps => ({ actions: machineActions }),
    [machineActions],
  );
  const extraData = useMemo(() => ({ dismissedHints }), [dismissedHints]);

  return { slots, focus, loopStrip, nudge, extraData };
};
