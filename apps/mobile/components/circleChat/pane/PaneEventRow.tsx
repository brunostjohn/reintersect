import type { CircleChatPaneEventRow } from "@reintersect/zero";
import type { ChatMessageRow as ChatMessageRowModel } from "@/components/chat/model/types";
import type { ChatRowFlash, ChatRowSlots } from "@/components/chat/rows/types";
import type { PaneRowState, PaneRowStore } from "./paneRowStore";
import type { PaneEventView } from "./paneTimeline";
import { Skeleton } from "@reintersect/ui-react-native";
import { memo, useContext, useSyncExternalStore } from "react";
import { View } from "react-native";
import { ChatMessageInteractive } from "@/components/chat/actions/ChatMessageInteractive";
import { ChatDaySeparator } from "@/components/chat/rows/ChatDaySeparator";
import { ChatMessageRow } from "@/components/chat/rows/ChatMessageRow";
import { RowUpgradeScope } from "@/components/lists/rowUpgrades";
import { ConversationActivityRow } from "@/components/posts/ConversationActivityRow";
import { PaneCallTopicRow } from "./PaneCallTopicRow";
import { PaneDecisionCard } from "./PaneDecisionCard";
import { PaneOpening } from "./PaneOpening";
import { PaneStatusChange } from "./PaneStatusChange";
import { PaneHeaderContext, usePaneActions } from "./paneContext";
import { paneRowLayout } from "./paneRowLayout";
import { paneRowKey } from "./paneTimeline";

type PaneEvent = CircleChatPaneEventRow;

const withoutReply = (event: PaneEvent | undefined) =>
  event === undefined ? undefined : { ...event, reply: undefined };

const PaneHeaderSlot = () => useContext(PaneHeaderContext);

const MissingMessage = () => (
  <View
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    className="flex-row gap-3 px-4 pt-2 pb-0.5"
  >
    <Skeleton className="size-8 shrink-0 rounded-full" />
    <View className="min-w-0 flex-1 gap-2 pt-1">
      <Skeleton className="h-3 w-32 rounded-md" />
      <Skeleton className="h-3 w-3/4 rounded-md" />
    </View>
  </View>
);

interface PaneMessageProps {
  row: ChatMessageRowModel;
  grouped: boolean;
  flash: ChatRowFlash | null;
  replyTarget: boolean;
  slots: ChatRowSlots;
}

const PaneMessage = ({ row, grouped, flash, replyTarget, slots }: PaneMessageProps) => {
  const { surface, callbacks, onReply, onEdit, onShowInChat } = usePaneActions();

  return (
    <ChatMessageInteractive
      row={row}
      surface={surface}
      onReply={onReply}
      onShowInChat={onShowInChat}
      onEdit={onEdit}
    >
      <ChatMessageRow
        row={row}
        grouped={grouped}
        chip={null}
        isReplyTarget={replyTarget}
        flash={flash}
        callbacks={callbacks}
        slots={slots}
      />
    </ChatMessageInteractive>
  );
};

interface PaneEventBodyProps {
  event: PaneEvent;
  previous: PaneEvent | undefined;
  next: PaneEvent | undefined;
  view: PaneEventView;
  time: number;
  message: ChatMessageRowModel | null;
  grouped: boolean;
  flash: ChatRowFlash | null;
  replyTarget: boolean;
  state: PaneRowState;
}

const PaneEventBody = ({
  event,
  previous,
  next,
  view,
  time,
  message,
  grouped,
  flash,
  replyTarget,
  state,
}: PaneEventBodyProps) => {
  const { teamId, postId, decision, slots } = state;

  if (message !== null) {
    return (
      <PaneMessage
        row={message}
        grouped={grouped}
        flash={flash}
        replyTarget={replyTarget}
        slots={slots}
      />
    );
  }
  if (view === "callTopic") return <PaneCallTopicRow call={event.call} at={time} />;
  if (view === "decision" && event.decisionId) {
    return (
      <PaneDecisionCard
        decisionId={event.decisionId}
        postId={event.rootPostId}
        updated={event.kind === "postDecisionUpdated"}
        at={time}
        current={decision}
        flash={flash}
      />
    );
  }
  if (view === "activity") {
    return (
      <ConversationActivityRow
        event={{ ...event, reply: undefined }}
        previousEvent={withoutReply(previous)}
        nextEvent={withoutReply(next)}
        postId={postId}
        teamId={teamId}
      />
    );
  }

  return <MissingMessage />;
};

export interface PaneEventRowProps {
  event: PaneEvent;
  previous: PaneEvent | undefined;
  next: PaneEvent | undefined;
  store: PaneRowStore;
}

const PaneEventRowView = ({ event, previous, next, store }: PaneEventRowProps) => {
  const snapshot = useSyncExternalStore(store.subscribe, () =>
    store.snapshotOf(event, { previous, next }),
  );
  const { state, flash, replyTarget } = snapshot;
  const key = paneRowKey(event);
  const layout = paneRowLayout({
    event,
    previous: snapshot.before,
    next: snapshot.after,
    history: state.history,
    opening: state.opening,
    messageOf: state.messageOf,
  });

  return (
    <RowUpgradeScope>
      <View testID={`paneRow-${key}`}>
        {layout.first ? <PaneHeaderSlot /> : null}
        {layout.head === null ? null : (
          <>
            <ChatDaySeparator at={layout.head.createdAt} />
            <PaneOpening opening={layout.head} />
          </>
        )}
        {layout.startsDay ? <ChatDaySeparator at={layout.shownTime} /> : null}
        {layout.before.map((item) => (
          <PaneStatusChange key={item.id} item={item} agreement={state.agreement} />
        ))}
        <PaneEventBody
          event={event}
          previous={previous}
          next={next}
          view={layout.view}
          time={layout.time}
          message={layout.message}
          grouped={layout.grouped}
          flash={flash}
          replyTarget={replyTarget}
          state={state}
        />
        {layout.after.map((item) => (
          <PaneStatusChange key={item.id} item={item} agreement={state.agreement} />
        ))}
      </View>
    </RowUpgradeScope>
  );
};

export const PaneEventRow = memo(PaneEventRowView);
