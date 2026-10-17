import type { ConversationMark } from "@/components/chat/model/chatGrouping";
import type { ChatRow } from "@/components/chat/model/types";
import type { ChatRowCallbacks, ChatRowFlash, ChatRowLookups, ChatRowSlots } from "./types";
import { chatRowKey } from "@/components/chat/model/chatGrouping";
import { sameWithin } from "@/components/lists/rowEquality";

const INPUT_DEPTH = 5;

const sameInputs = sameWithin(INPUT_DEPTH);

export interface ChatRowState {
  readonly callbacks: ChatRowCallbacks;
  readonly lookups?: ChatRowLookups;
  readonly slots?: ChatRowSlots;
  readonly replyTargetId: string | null;
  readonly flash: ChatRowFlash | null;
  readonly marks?: ReadonlyMap<string, ConversationMark>;
  readonly firstUnreadKey?: string | null;
  readonly inputsOf: (row: ChatRow) => ReadonlyArray<unknown>;
}

export interface ChatRowPlacement {
  readonly listKey: string;
  readonly isFirstUnread: boolean;
}

export interface ChatRowSnapshot {
  readonly mark: ConversationMark;
  readonly isFirstUnread: boolean;
  readonly replyTargetId: string | null;
  readonly flash: ChatRowFlash | null;
  readonly inputs: ReadonlyArray<unknown>;
  readonly state: ChatRowState;
}

export interface ChatRowStore {
  readonly subscribe: (listener: () => void) => () => void;
  readonly set: (state: ChatRowState) => void;
  readonly snapshotOf: (row: ChatRow, placement: ChatRowPlacement) => ChatRowSnapshot;
}

interface CachedSnapshot extends ChatRowPlacement {
  readonly version: number;
  readonly snapshot: ChatRowSnapshot;
}

interface StoreState {
  state: ChatRowState;
  version: number;
}

interface DeriveOptions {
  readonly state: ChatRowState;
  readonly row: ChatRow;
  readonly placement: ChatRowPlacement;
}

const deriveSnapshot = ({ state, row, placement }: DeriveOptions): ChatRowSnapshot => {
  const { replyTargetId, flash, marks, firstUnreadKey } = state;

  return {
    mark: marks?.get(placement.listKey) ?? "none",
    isFirstUnread:
      firstUnreadKey === undefined ? placement.isFirstUnread : firstUnreadKey === placement.listKey,
    replyTargetId: row.kind === "message" && row.messageId === replyTargetId ? replyTargetId : null,
    flash: flash !== null && flash.key === chatRowKey(row) ? flash : null,
    inputs: state.inputsOf(row),
    state,
  };
};

const sameSnapshot = (first: ChatRowSnapshot, second: ChatRowSnapshot) =>
  first.mark === second.mark &&
  first.isFirstUnread === second.isFirstUnread &&
  first.replyTargetId === second.replyTargetId &&
  first.flash === second.flash &&
  first.state.callbacks === second.state.callbacks &&
  sameInputs(first.inputs, second.inputs);

export const createChatRowStore = (initial: ChatRowState): ChatRowStore => {
  const current: StoreState = { state: initial, version: 0 };
  const listeners = new Set<() => void>();
  const cache = new WeakMap<ChatRow, CachedSnapshot>();

  return {
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    set: (state) => {
      if (state === current.state) return;

      current.state = state;
      current.version += 1;
      for (const listener of listeners) listener();
    },
    snapshotOf: (row, placement) => {
      const cached = cache.get(row);
      const { listKey, isFirstUnread } = placement;

      if (
        cached !== undefined &&
        cached.version === current.version &&
        cached.listKey === listKey &&
        cached.isFirstUnread === isFirstUnread
      ) {
        return cached.snapshot;
      }

      const next = deriveSnapshot({ state: current.state, row, placement });
      const snapshot =
        cached !== undefined && sameSnapshot(cached.snapshot, next) ? cached.snapshot : next;

      cache.set(row, { version: current.version, listKey, isFirstUnread, snapshot });

      return snapshot;
    },
  };
};
