import type { NativeMenuItem } from "@/components/native/types";
import type { ConversationCorrectionSheetsProps } from "./ConversationCorrectionSheets";
import type { ConversationMergeRequest } from "./ConversationMergeSheet";
import type { ConversationRenameRequest } from "./ConversationRenameSheet";
import type { ConversationStatusRequest } from "./ConversationStatusSheet";
import type { ConversationMenuCard } from "./correctionMenuItems";
import { useCallback, useState } from "react";
import { conversationCorrectionItems } from "./correctionMenuItems";
import { useCorrectionRunner } from "./useCorrectionRunner";

export interface ConversationCorrectionsOptions {
  readonly teamId: string;
  readonly writable: boolean;
}

export interface ConversationMenuInput {
  readonly card: ConversationMenuCard;
  readonly hasDecision: boolean;
}

export interface ConversationCorrections {
  readonly itemsFor: (input: ConversationMenuInput) => ReadonlyArray<NativeMenuItem>;
  readonly openRename: (card: ConversationMenuCard) => void;
  readonly sheets: ConversationCorrectionSheetsProps;
}

interface Keyed {
  readonly key: number;
}

const NO_ITEMS: ReadonlyArray<NativeMenuItem> = [];

const nextKey = (current: Keyed | null) => (current?.key ?? 0) + 1;

const releaseIfShown =
  <Request extends Keyed>(shownKey: number | undefined) =>
  (current: Request | null) =>
    current?.key === shownKey ? null : current;

export const useConversationCorrections = ({
  teamId,
  writable,
}: ConversationCorrectionsOptions): ConversationCorrections => {
  const corrections = useCorrectionRunner(teamId);
  const [rename, setRename] = useState<ConversationRenameRequest | null>(null);
  const [merge, setMerge] = useState<ConversationMergeRequest | null>(null);
  const [status, setStatus] = useState<ConversationStatusRequest | null>(null);
  const renameKey = rename?.key;
  const mergeKey = merge?.key;
  const statusKey = status?.key;

  const openRename = useCallback(
    (card: ConversationMenuCard) =>
      setRename((current) => ({
        key: nextKey(current),
        title: card.title,
        onRename: (title) => corrections.rename({ postId: card.postId, title }),
      })),
    [corrections],
  );

  const itemsFor = useCallback(
    ({ card, hasDecision }: ConversationMenuInput) => {
      const items = conversationCorrectionItems({
        card,
        writable,
        onRename: () => openRename(card),
        onMerge: () =>
          setMerge((current) => ({
            key: nextKey(current),
            sourcePostId: card.postId,
            onMerge: ({ target, messageIds }) =>
              corrections.merge({ sourcePostId: card.postId, target, messageIds }),
          })),
        onSetStatus: () =>
          setStatus((current) => ({
            key: nextKey(current),
            status: card.status,
            hasDecision,
            onSelect: (option) => corrections.setStatus({ postId: card.postId, option }),
          })),
      });

      return items.length === 0 ? NO_ITEMS : [{ inline: true, label: "", submenu: items }];
    },
    [corrections, openRename, writable],
  );

  return {
    itemsFor,
    openRename,
    sheets: {
      teamId,
      rename,
      merge,
      status,
      onRenameDismiss: () => setRename(releaseIfShown<ConversationRenameRequest>(renameKey)),
      onMergeDismiss: () => setMerge(releaseIfShown<ConversationMergeRequest>(mergeKey)),
      onStatusDismiss: () => setStatus(releaseIfShown<ConversationStatusRequest>(statusKey)),
    },
  };
};
