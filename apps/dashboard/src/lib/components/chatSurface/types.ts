import type { TimeInputSource, TypingScope } from "@reintersect/effect/schema";
import type { IntegrationInsertTarget } from "@reintersect/tiptap-svelte";
import type { FollowUpKind } from "@reintersect/zero/mutations";
import type { JSONContent } from "@tiptap/core";
import type { Snippet } from "svelte";
import type { StagedTarget } from "$lib/components/chatSurface/staged/types";
import type { ChatMessageRow, InlineReplyTarget } from "$lib/components/circleChat/types";
import type { ChatFollowUp } from "$lib/components/dms/followUps/followUps";
import type { ChatPromise } from "$lib/components/dms/promises/promises";
import type { ReintersectMentionOptions } from "$lib/mentions/reintersectMention.svelte";

export type ChatSurfaceKind = "circle" | "direct";

export type MessageReactionSource = "reaction_chip" | "reaction_picker";

export type ChatReplyTarget = Extract<InlineReplyTarget, { kind: "message" }>;

export interface ChatSendInput {
  readonly id: string;
  readonly content: JSONContent;
  readonly createdAt: number;
  readonly replyTo: ChatReplyTarget | null;
}

export interface ChatSendLifecycle {
  readonly onServerFailure?: (messageId: string) => void;
  readonly onServerSettled: (messageId: string) => void;
  readonly onFailure?: (messageId: string) => void;
  readonly quietFailure?: boolean;
}

export type ChatSend = (input: ChatSendInput) => void;

export interface ChatEditInput {
  readonly messageId: string;
  readonly content: JSONContent;
  readonly confirmedRemovedPollIds?: ReadonlyArray<string>;
}

export interface ChatEditLifecycle {
  readonly onSaved: (messageId: string) => void;
}

export type ChatEdit = (input: ChatEditInput) => void;

export interface ChatDeleteLifecycle {
  readonly onDeleted: (messageId: string) => void;
}

export interface ChatDelete {
  readonly remove: (messageId: string) => void;
  readonly pending: boolean;
  readonly isPendingFor: (messageId: string) => boolean;
}

export interface ChatReactInput {
  readonly message: ChatMessageRow;
  readonly emoji: string;
  readonly source: MessageReactionSource;
}

export interface ChatUnreactInput {
  readonly message: ChatMessageRow;
  readonly emoji: string;
}

export interface ChatReactions {
  readonly react: (input: ChatReactInput) => void;
  readonly unreact: (input: ChatUnreactInput) => void;
  readonly removeAgent?: (input: ChatUnreactInput) => void;
}

export interface ChatWritable {
  readonly current: boolean;
}

export interface ChatSurfacePermissions {
  readonly canWrite: boolean;
  readonly canEdit: (message: ChatMessageRow) => boolean;
  readonly canDelete: (message: ChatMessageRow) => boolean;
}

export interface ChatPromisesOptions {
  readonly now: () => number;
}

export interface ChatPromises {
  readonly forMessage: (messageId: string) => ReadonlyArray<ChatPromise>;
  readonly markDone: (promise: ChatPromise) => void;
  readonly drop: (promise: ChatPromise) => void;
  readonly reopen: (promise: ChatPromise) => void;
}

export interface ChatFollowUpInput {
  readonly message: ChatMessageRow;
  readonly dueAt: number;
  readonly source: TimeInputSource;
}

export interface ChatFollowUps {
  readonly forMessage: (messageId: string) => ChatFollowUp | undefined;
  readonly allows: (message: ChatMessageRow) => boolean;
  readonly kindFor: (message: ChatMessageRow) => FollowUpKind;
  readonly set: (input: ChatFollowUpInput) => void;
  readonly cancel: (followUp: ChatFollowUp) => void;
}

export interface ChatRowSelection {
  readonly active: boolean;
  readonly isSelectable: (message: ChatMessageRow) => boolean;
  readonly isSelected: (messageId: string) => boolean;
}

export interface ChatSurface {
  readonly kind: ChatSurfaceKind;
  readonly typingScope: TypingScope;
  readonly reactionTeamId: string | null;
  readonly integrationTarget: IntegrationInsertTarget | undefined;
  readonly stagedTarget: StagedTarget;
  readonly quotes: boolean;
  readonly editKey: (messageId: string) => string;
  readonly copyLink: (message: ChatMessageRow) => Promise<void> | void;
  readonly deleteDescription: (message: ChatMessageRow) => string;
  readonly useWritable: () => ChatWritable;
  readonly usePermissions: () => ChatSurfacePermissions;
  readonly useSend: (lifecycle: ChatSendLifecycle) => ChatSend;
  readonly useEdit: (lifecycle: ChatEditLifecycle) => ChatEdit;
  readonly useDelete: (lifecycle: ChatDeleteLifecycle) => ChatDelete;
  readonly useReactions: () => ChatReactions;
  readonly provideMentions: () => void;
  readonly useReintersectMention: () => ReintersectMentionOptions;
  readonly usePromises?: (options: ChatPromisesOptions) => ChatPromises;
  readonly useFollowUps?: () => ChatFollowUps;
  readonly selection?: ChatRowSelection;
  readonly extraMenuItems?: Snippet<[ChatMessageRow, ChatSurface]>;
}
