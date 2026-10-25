import type {
  BoardCardDisplay,
  ChatViewProps,
  ConversationsDisplay,
  DisplayMenuDisplay,
  ReplicaLens,
  ShellDisplay,
} from "$lib/components/replica/types";

export type HeroChat = Omit<ChatViewProps, "compact" | "elapsedMs">;

export interface HeroConversations {
  display: ConversationsDisplay;
  menu: DisplayMenuDisplay | null;
}

export interface HeroState {
  shell: ShellDisplay;
  chat: HeroChat;
  board: readonly BoardCardDisplay[];
  boardScroll: number;
  conversations: HeroConversations;
}

export interface HeroLens {
  lens: ReplicaLens;
  progress: number;
}

export interface TranscriptRow {
  arrival: number;
  tag: number;
  hover?: number;
}

export interface TranscriptOptions {
  rows: readonly TranscriptRow[];
  reaction: number;
}
