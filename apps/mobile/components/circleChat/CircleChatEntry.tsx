import type { CircleChatStreamRow } from "@reintersect/zero";
import type { ChatRowInfo } from "@/components/chat/ChatList";
import type { ChatExtrasRowData } from "@/components/chat/extras/useChatExtrasState";
import type { ConversationMark } from "@/components/chat/model/chatGrouping";
import type { ChatSurface } from "@/components/chat/model/surface";
import type { ChatRow } from "@/components/chat/model/types";
import type { ChatRowState, ChatRowStore } from "@/components/chat/rows/chatRowStore";
import type {
  ChatRowCallbacks,
  ChatRowFlash,
  ChatRowLookups,
  ChatRowSlots,
} from "@/components/chat/rows/types";
import type { streamRowCache } from "./circleStreamRows";
import { chatExtrasRowInputs } from "@/components/chat/extras/chatExtrasRowInputs";
import { ChatRowCell } from "@/components/chat/rows/ChatRowCell";
import { chatRowLookupInputs } from "@/components/chat/rows/rowInputs";
import { streamRowKey } from "./circleStreamRows";

export interface CircleChatRowSources {
  readonly callbacks: ChatRowCallbacks;
  readonly replyTargetId: string | null;
  readonly flash: ChatRowFlash | null;
  readonly marks: ReadonlyMap<string, ConversationMark>;
  readonly lookups: ChatRowLookups;
  readonly slots: ChatRowSlots;
  readonly extras: ChatExtrasRowData;
  readonly dismissedHints: ReadonlyArray<string>;
  readonly surface: ChatSurface;
}

const hintDismissed = (row: ChatRow, dismissedHints: ReadonlyArray<string>) =>
  row.kind === "message" && row.hint !== null && dismissedHints.includes(row.messageId);

export const circleChatRowState = ({
  extras,
  dismissedHints,
  surface,
  ...state
}: CircleChatRowSources): ChatRowState => ({
  ...state,
  inputsOf: (row) => [
    surface,
    hintDismissed(row, dismissedHints),
    ...chatRowLookupInputs(row, state.lookups),
    ...chatExtrasRowInputs(extras, row),
  ],
});

export interface CircleChatEntryOptions {
  readonly entry: CircleChatStreamRow;
  readonly info: ChatRowInfo<CircleChatStreamRow>;
  readonly rows: ReturnType<typeof streamRowCache>;
  readonly store: ChatRowStore;
}

export const renderCircleChatEntry = ({ entry, info, rows, store }: CircleChatEntryOptions) => {
  const row = rows.rowOf(entry);
  if (row === null) return null;

  return (
    <ChatRowCell
      row={row}
      previous={rows.neighbourOf(info.previous)}
      listKey={streamRowKey(entry)}
      isFirstUnread={info.isFirstUnread}
      store={store}
    />
  );
};
