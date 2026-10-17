import type { ChatRowSelection } from "@/components/chat/model/surface";
import type { ChatMessageRow, ChatRow } from "@/components/chat/model/types";
import type { MovePreviewLine } from "@/components/chat/rows/moveRequests";
import { Array, Option } from "effect";
import { useMemo, useState } from "react";
import { Keyboard } from "react-native";
import { isMemberMessage } from "@/components/chat/model/dmRows";
import { moveRange } from "./moveSelection";

export interface MoveSourceRow {
  readonly id: string;
  readonly movable: boolean;
  readonly view: ChatRow;
}

interface MoveState {
  readonly anchorId: string | null;
  readonly lines: ReadonlyArray<MovePreviewLine>;
  readonly capped: boolean;
  readonly reviewing: boolean;
}

const IDLE: MoveState = { anchorId: null, lines: [], capped: false, reviewing: false };

const previewLine = ({
  messageId,
  author,
  createdAt,
  plainText,
}: ChatMessageRow): MovePreviewLine => ({ messageId, author, at: createdAt, text: plainText });

export const useDmMoveFlow = (enabled: boolean) => {
  const [state, setState] = useState(IDLE);
  const active = enabled && state.anchorId !== null;
  const selectedIds = useMemo(
    () => new Set(Array.map(state.lines, ({ messageId }) => messageId)),
    [state.lines],
  );
  const selection = useMemo<ChatRowSelection>(
    () => ({
      active,
      isSelectable: isMemberMessage,
      isSelected: (messageId) => selectedIds.has(messageId),
    }),
    [active, selectedIds],
  );

  const start = (row: ChatMessageRow) => {
    Keyboard.dismiss();
    setState({
      anchorId: row.messageId,
      lines: [previewLine(row)],
      capped: false,
      reviewing: false,
    });
  };

  const pick = (messageId: string, rows: ReadonlyArray<MoveSourceRow>) => {
    const { anchorId } = state;
    if (anchorId === null) return;

    const range = moveRange({ order: rows, anchorId, focusId: messageId });
    if (Option.isNone(range)) return;

    const picked = new Set(range.value.ids);
    const lines = Array.filterMap(rows, ({ id, view }) =>
      picked.has(id) && view.kind === "message" ? Option.some(previewLine(view)) : Option.none(),
    );

    setState((current) => ({ ...current, lines, capped: range.value.capped }));
  };

  return {
    enabled,
    active,
    reviewing: active && state.reviewing,
    lines: state.lines,
    capped: state.capped,
    selection,
    start,
    pick,
    review: () => setState((current) => ({ ...current, reviewing: current.lines.length > 0 })),
    closeReview: () => setState((current) => ({ ...current, reviewing: false })),
    cancel: () => setState(IDLE),
  };
};

export type DmMoveFlow = ReturnType<typeof useDmMoveFlow>;
