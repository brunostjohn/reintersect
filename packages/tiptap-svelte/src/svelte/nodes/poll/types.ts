import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
import type { FromAdapter } from "#svelte/adapters/reactiveQuery.ts";

export interface PollResponse {
  memberId: string;
  optionId: string;
  name: string;
  imageUrl?: string;
}

export interface PollSnapshot {
  attrs: PollAttrs;
  votes: readonly PollResponse[];
  closed: boolean;
  memberId?: string;
  isAuthor?: boolean;
  pending?: boolean;
}

export interface PollEditorProps {
  attrs: PollAttrs;
  onChange: (attrs: Partial<PollAttrs>) => void;
  onExit?: () => void;
  onUndo?: (redo: boolean) => void;
  autoFocus?: boolean;
  published?: boolean;
}

export interface PollOptionData {
  readonly id: string;
  readonly label: string;
}

export interface PollVoteData {
  readonly memberId: string;
  readonly optionId: string;
  readonly name: string | undefined;
  readonly imageUrl: string | undefined;
}

export interface PollData {
  readonly question: string;
  readonly options: readonly PollOptionData[];
  readonly allowMultiple: boolean;
  readonly closesAt: number | null;
  readonly closedAt: number | null;
  readonly firstVotedAt: number | null;
  readonly createdByMemberId: string;
  readonly votes: readonly PollVoteData[];
}

export interface PollArgs {
  readonly pollId: string;
}

export interface PollDataAdapter {
  readonly selfMemberId: string | undefined;
  readonly usePoll: FromAdapter<PollData, PollArgs>;
}

export interface PollActionsOptions {
  readonly onResponseStart: () => void;
  readonly onResponseFailure: () => void;
  readonly onDeadlineSaved: () => void;
}

export interface PollActions {
  readonly pending: boolean;
  readonly respond: (optionIds: string[]) => void;
  readonly setDeadline: (closesAt: number | null) => void;
  readonly close: () => void;
  readonly reopen: (closesAt: number | null) => void;
}

export interface PollActionsAdapter {
  readonly usePollActions: (pollId: () => string, options: PollActionsOptions) => PollActions;
}
