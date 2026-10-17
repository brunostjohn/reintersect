import type { DmMoveRequestsResult } from "@reintersect/zero";
import type { ReactNode } from "react";
import type { CallDetail, CallRsvpResponse } from "@/components/calls/types";
import type { ChatCallEvent } from "@/components/chat/model/chatCallEvent";
import type { ChatNeighbour } from "@/components/chat/model/chatGrouping";
import type { ChatReplyTarget } from "@/components/chat/model/surface";
import type {
  CallCard,
  ChatAnchorRow,
  ChatAuthor,
  ChatMenuRow,
  ChatMessageRow,
  ChatRow,
  ChatSystemEvent,
  ConversationLabel,
  StatusChip,
} from "@/components/chat/model/types";

export type MoveRequestEvent = Extract<ChatSystemEvent, { kind: "moveRequest" }>;

export type MoveLinkEvent = Extract<ChatSystemEvent, { kind: "moveLink" }>;

export type DmMoveRequestRow = DmMoveRequestsResult[number];

export type ChatRowFlashKind = "permalink" | "navigation";

export interface ChatRowFlash {
  readonly key: string;
  readonly id: number;
  readonly kind: ChatRowFlashKind;
}

export type ChatChipPlacement = "header" | "line";

export interface ChatRowChip {
  readonly label: ConversationLabel;
  readonly placement: ChatChipPlacement;
}

export interface ChatRowCallbacks {
  readonly onPressAuthor: (author: ChatAuthor) => void;
  readonly onPressReplyTarget: (target: ChatReplyTarget) => void;
  readonly onToggleReaction: (row: ChatMenuRow, emoji: string, reacted: boolean) => void;
  readonly onAddReaction: (row: ChatMenuRow) => void;
  readonly onOpenConversation: (row: ChatAnchorRow) => void;
  readonly onPressStatus: (status: StatusChip, conversationId: string) => void;
  readonly onJoinCall: (call: CallCard) => void;
  readonly onOpenSummary: (call: CallCard) => void;
  readonly onOpenPublicLink?: (row: ChatMessageRow) => void;
  readonly onJoinDmCall?: (event: ChatCallEvent) => void;
  readonly onOpenDmRecap?: (event: ChatCallEvent) => void;
  readonly onCallBack?: (event: ChatCallEvent) => void;
  readonly onAnswerRsvp?: (event: ChatCallEvent, response: CallRsvpResponse) => void;
  readonly onRenameCall?: (event: ChatCallEvent) => void;
  readonly onMoveCall?: (event: ChatCallEvent) => void;
  readonly onCancelCall?: (event: ChatCallEvent) => void;
  readonly onAnswerMove?: (event: MoveRequestEvent, approve: boolean) => void;
  readonly onOpenMovedConversation?: (event: MoveLinkEvent, teamSlug: string) => void;
}

export interface ChatMoveCircle {
  readonly name: string;
  readonly emoji?: string | null | undefined;
  readonly slug: string;
}

export interface ChatMoveRequest
  extends Pick<DmMoveRequestRow, "status" | "partnerMemberId" | "title" | "preview"> {
  readonly team?: ChatMoveCircle | null | undefined;
}

export interface ChatMoveRequestLookup {
  readonly request: ChatMoveRequest | undefined;
  readonly missing: boolean;
}

export interface ChatRowLookups {
  readonly hasPublicLink?: (messageId: string) => boolean;
  readonly moveRequest?: (moveRequestId: string) => ChatMoveRequestLookup;
  readonly canAnswerMove?: boolean;
  readonly resolvingMove?: (moveRequestId: string) => boolean;
  readonly plannedCall?: (callId: string) => CallDetail | undefined;
  readonly startingCall?: boolean;
}

export interface ChatRowSlots {
  readonly renderChip?: (row: ChatMessageRow, chip: ChatRowChip) => ReactNode;
  readonly renderProactive?: (
    row: ChatMessageRow,
    previous: ChatNeighbour,
    flash: ChatRowFlash | null,
  ) => ReactNode;
  readonly renderHint?: (row: ChatMessageRow) => ReactNode;
  readonly renderExtras?: (row: ChatMessageRow) => ReactNode;
  readonly wrapMessage?: (row: ChatMessageRow, node: ReactNode) => ReactNode;
  readonly wrapAnchor?: (row: ChatAnchorRow, node: ReactNode) => ReactNode;
  readonly wrapBody?: (row: ChatRow, node: ReactNode) => ReactNode;
}
