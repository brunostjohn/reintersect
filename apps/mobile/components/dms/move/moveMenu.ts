import type { ChatMessageRow } from "@/components/chat/model/types";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { createContext } from "react";
import { isMemberMessage } from "@/components/chat/model/dmRows";

export interface DmMoveMenu {
  readonly itemsFor: (row: ChatMessageRow) => ReadonlyArray<NativeMenuItem>;
}

export const DmMoveMenuContext = createContext<DmMoveMenu | null>(null);

export interface MoveMenuItemsInput {
  readonly row: ChatMessageRow;
  readonly enabled: boolean;
  readonly onStart: (row: ChatMessageRow) => void;
}

export const moveMenuItems = ({
  row,
  enabled,
  onStart,
}: MoveMenuItemsInput): ReadonlyArray<NativeMenuItem> =>
  enabled && isMemberMessage(row)
    ? [{ label: m.dm_extras_move_menu(), icon: "folder-input", onPress: () => onStart(row) }]
    : [];
