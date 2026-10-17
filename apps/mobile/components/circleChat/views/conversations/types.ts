import type { ConversationCard } from "@/components/chat/model/cardTypes";
import type { StatusChip } from "@/components/chat/model/types";
import type { NativeMenuItem } from "@/components/native/types";
import type { ArmedRowMenu, ConversationMenuRow } from "./useConversationRowMenu";

export interface ConversationListItem {
  readonly card: ConversationCard;
  readonly row: ConversationMenuRow;
  readonly hasDecision: boolean;
}

export interface ConversationRowActions {
  readonly menuItems: (
    item: ConversationListItem,
    armed: ArmedRowMenu | null,
  ) => ReadonlyArray<NativeMenuItem>;
  readonly open: (postId: string) => void;
  readonly status: (status: StatusChip) => void;
  readonly arm: (postId: string) => void;
}
