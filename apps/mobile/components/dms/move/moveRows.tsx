import type { ReactNode } from "react";
import type { ChatMessageRow, ChatRow } from "@/components/chat/model/types";
import type { DmMessage } from "@/components/dms/types";
import type { DmMoveFlow } from "./useDmMoveFlow";
import { Array } from "effect";
import { MoveSelectableRow } from "./MoveSelectableRow";
import { isMovableDmMessage } from "./moveSelection";

export interface MoveRowWrappersOptions {
  readonly move: DmMoveFlow;
  readonly messages: ReadonlyArray<DmMessage>;
  readonly rowOf: (message: DmMessage) => ChatRow;
}

export const moveRowWrappers = ({ move, messages, rowOf }: MoveRowWrappersOptions) => {
  const pick = (messageId: string) =>
    move.pick(
      messageId,
      Array.map(messages, (message) => ({
        id: message.id,
        movable: isMovableDmMessage(message),
        view: rowOf(message),
      })),
    );

  return {
    message: (row: ChatMessageRow, node: ReactNode) => (
      <MoveSelectableRow
        active={move.active}
        selectable={move.selection.isSelectable(row)}
        selected={move.selection.isSelected(row.messageId)}
        label={`${row.author.name}: ${row.plainText}`}
        onPick={() => pick(row.messageId)}
      >
        {node}
      </MoveSelectableRow>
    ),
    skipped: (rowId: string, node: ReactNode) => (
      <MoveSelectableRow
        active={move.active}
        selectable={false}
        selected={false}
        onPick={() => pick(rowId)}
      >
        {node}
      </MoveSelectableRow>
    ),
  };
};
