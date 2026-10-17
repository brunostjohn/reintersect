import type { ChatMessageRow } from "@/components/chat/model/types";
import type { NativeMenuItem } from "@/components/native/types";
import type {
  ConversationPickerRequest,
  ConversationPickerSheetProps,
} from "./ConversationPickerSheet";
import type { ConversationTarget } from "./correctionOptions";
import { m } from "@reintersect/copy/messages";
import { useMemo, useState } from "react";
import { messageCorrectionItems } from "./correctionMenuItems";
import { messageCorrectionTarget } from "./correctionOptions";
import { useCorrectionRunner } from "./useCorrectionRunner";

export interface MessageCorrectionsOptions {
  readonly teamId: string;
  readonly enabled: boolean;
}

export interface MessageCorrections {
  readonly itemsFor: (row: ChatMessageRow) => ReadonlyArray<NativeMenuItem>;
  readonly picker: ConversationPickerSheetProps;
}

const NO_ITEMS: ReadonlyArray<NativeMenuItem> = [];

const noItems = () => NO_ITEMS;

export const useMessageCorrections = ({
  teamId,
  enabled,
}: MessageCorrectionsOptions): MessageCorrections => {
  const corrections = useCorrectionRunner(teamId);
  const [picker, setPicker] = useState<ConversationPickerRequest | null>(null);
  const shownKey = picker?.key;

  const itemsFor = useMemo(() => {
    if (!enabled) return noItems;

    const openPicker = (row: ChatMessageRow, from: ConversationTarget | null) =>
      setPicker((current) => ({
        key: (current?.key ?? 0) + 1,
        title: m.circle_chat_machine_move_to(),
        exclude: from === null ? [] : [from.postId],
        onPick: (to) => corrections.moveTo({ messageIds: [row.messageId], from, to }),
        onNew:
          from === null
            ? undefined
            : () => corrections.moveToNew({ messageId: row.messageId, from }),
      }));

    return (row: ChatMessageRow) =>
      messageCorrectionItems({
        target: messageCorrectionTarget(row),
        onStart: () => corrections.startConversation(row.messageId),
        onMoveTo: (from) => openPicker(row, from),
        onUnfile: (from) => corrections.unfile({ messageIds: [row.messageId], from }),
        onSplit: (from) => corrections.split({ postId: from.postId, fromMessageId: row.messageId }),
      });
  }, [corrections, enabled]);

  return {
    itemsFor,
    picker: {
      teamId,
      request: picker,
      onDismiss: () => setPicker((current) => (current?.key === shownKey ? null : current)),
    },
  };
};
