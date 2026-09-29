import type { PollAttrs } from "@reintersect/tiptap/isomorphic";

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
