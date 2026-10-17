import type { SharedValue } from "react-native-reanimated";
import type { StatusChip } from "@/components/chat/model/types";
import type { FocusCells } from "./focusDepth";

export type ChatFocusSource = "label" | "tag" | "loop_strip";

export type MachineOpenSource = "agreed_nudge" | "proactive";

export interface ChatFocus {
  readonly focusedConversationIds: ReadonlyArray<string>;
  readonly cells: SharedValue<FocusCells>;
  readonly subscribe: (listener: () => void) => () => void;
  readonly snapshot: () => ReadonlyArray<string>;
  readonly focus: (conversationIds: ReadonlyArray<string>, via: ChatFocusSource) => void;
  readonly toggle: (conversationId: string, via: ChatFocusSource) => void;
  readonly clear: () => void;
  readonly isDimmed: (conversationId: string | null) => boolean;
}

export interface MachineActions {
  readonly teamId: string;
  readonly teamSlug: string;
  readonly jumpToMessage: (messageId: string) => void;
  readonly openConversation: (postId: string, from: MachineOpenSource) => void;
  readonly onPressStatus?: (status: StatusChip, conversationId: string) => void;
}
