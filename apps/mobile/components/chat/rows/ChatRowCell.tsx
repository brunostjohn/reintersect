import type { ChatNeighbour } from "@/components/chat/model/chatGrouping";
import type { ChatRow } from "@/components/chat/model/types";
import type { ChatRowStore } from "./chatRowStore";
import { memo, useSyncExternalStore } from "react";
import { RowUpgradeScope } from "@/components/lists/rowUpgrades";
import { ChatRowView } from "./ChatRowView";

export interface ChatRowCellProps {
  readonly row: ChatRow;
  readonly previous: ChatNeighbour;
  readonly listKey: string;
  readonly isFirstUnread: boolean;
  readonly store: ChatRowStore;
}

const ChatRowCellView = ({ row, previous, listKey, isFirstUnread, store }: ChatRowCellProps) => {
  const snapshot = useSyncExternalStore(store.subscribe, () =>
    store.snapshotOf(row, { listKey, isFirstUnread }),
  );
  const { state } = snapshot;

  return (
    <RowUpgradeScope>
      <ChatRowView
        row={row}
        previous={previous}
        mark={snapshot.mark}
        isFirstUnread={snapshot.isFirstUnread}
        callbacks={state.callbacks}
        replyTargetId={snapshot.replyTargetId}
        flash={snapshot.flash}
        lookups={state.lookups}
        slots={state.slots}
      />
    </RowUpgradeScope>
  );
};

export const ChatRowCell = memo(ChatRowCellView);
