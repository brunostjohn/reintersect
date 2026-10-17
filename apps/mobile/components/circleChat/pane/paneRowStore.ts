import type { CircleChatPaneEventRow } from "@reintersect/zero";
import type { ChatExtrasRowData } from "@/components/chat/extras/useChatExtrasState";
import type { StatusHistoryItem } from "@/components/chat/model/cardTypes";
import type { ChatMessageRow } from "@/components/chat/model/types";
import type { ChatRowFlash, ChatRowSlots } from "@/components/chat/rows/types";
import type { PaneAgreement, PaneDecisionBody, PaneOpening } from "./paneRows";
import { chatExtrasRowInputs } from "@/components/chat/extras/chatExtrasRowInputs";
import { NO_ROW_INPUTS } from "@/components/chat/rows/rowInputs";
import { sameWithin } from "@/components/lists/rowEquality";
import { paneEdgeNeighbour, paneEventView, paneRowKey } from "./paneTimeline";

type PaneEvent = CircleChatPaneEventRow;

const INPUT_DEPTH = 5;

const sameInputs = sameWithin(INPUT_DEPTH);

export interface PaneRowState {
  readonly teamId: string;
  readonly postId: string;
  readonly history: ReadonlyArray<StatusHistoryItem>;
  readonly opening: PaneOpening | null;
  readonly decision: PaneDecisionBody | null;
  readonly agreement: PaneAgreement | null;
  readonly replyTargetId: string | null;
  readonly flash: ChatRowFlash | null;
  readonly headPresent: boolean;
  readonly endProven: boolean;
  readonly slots: ChatRowSlots;
  readonly dismissedHints: ReadonlyArray<string>;
  readonly extras: ChatExtrasRowData;
  readonly messageOf: (event: PaneEvent) => ChatMessageRow | null;
}

export interface PaneRowPlacement {
  readonly previous: PaneEvent | undefined;
  readonly next: PaneEvent | undefined;
}

export interface PaneRowSnapshot {
  readonly before: PaneEvent | null | undefined;
  readonly after: PaneEvent | null | undefined;
  readonly flash: ChatRowFlash | null;
  readonly replyTarget: boolean;
  readonly inputs: ReadonlyArray<unknown>;
  readonly state: PaneRowState;
}

export interface PaneRowStore {
  readonly subscribe: (listener: () => void) => () => void;
  readonly set: (state: PaneRowState) => void;
  readonly snapshotOf: (event: PaneEvent, placement: PaneRowPlacement) => PaneRowSnapshot;
}

interface CachedSnapshot extends PaneRowPlacement {
  readonly version: number;
  readonly snapshot: PaneRowSnapshot;
}

interface StoreState {
  state: PaneRowState;
  version: number;
}

interface DeriveOptions {
  readonly state: PaneRowState;
  readonly event: PaneEvent;
  readonly placement: PaneRowPlacement;
}

const messageInputs = (state: PaneRowState, message: ChatMessageRow | null) => {
  if (message === null) return NO_ROW_INPUTS;

  const hintDismissed = message.hint !== null && state.dismissedHints.includes(message.messageId);

  return [hintDismissed, ...chatExtrasRowInputs(state.extras, message)];
};

const deriveSnapshot = ({ state, event, placement }: DeriveOptions): PaneRowSnapshot => {
  const message = state.messageOf(event);
  const before = paneEdgeNeighbour({ neighbour: placement.previous, known: state.headPresent });
  const after = paneEdgeNeighbour({ neighbour: placement.next, known: state.endProven });

  return {
    before,
    after,
    flash: state.flash !== null && state.flash.key === paneRowKey(event) ? state.flash : null,
    replyTarget: message !== null && message.messageId === state.replyTargetId,
    inputs: [
      state.teamId,
      state.postId,
      state.history,
      state.opening,
      state.agreement,
      state.messageOf,
      paneEventView(event) === "decision" ? state.decision : null,
      ...messageInputs(state, message),
    ],
    state,
  };
};

const sameSnapshot = (first: PaneRowSnapshot, second: PaneRowSnapshot) =>
  first.before === second.before &&
  first.after === second.after &&
  first.flash === second.flash &&
  first.replyTarget === second.replyTarget &&
  sameInputs(first.inputs, second.inputs);

export const createPaneRowStore = (initial: PaneRowState): PaneRowStore => {
  const current: StoreState = { state: initial, version: 0 };
  const listeners = new Set<() => void>();
  const cache = new WeakMap<PaneEvent, CachedSnapshot>();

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
    snapshotOf: (event, placement) => {
      const cached = cache.get(event);
      const { previous, next } = placement;

      if (
        cached !== undefined &&
        cached.version === current.version &&
        cached.previous === previous &&
        cached.next === next
      ) {
        return cached.snapshot;
      }

      const fresh = deriveSnapshot({ state: current.state, event, placement });
      const snapshot =
        cached !== undefined && sameSnapshot(cached.snapshot, fresh) ? cached.snapshot : fresh;

      cache.set(event, { version: current.version, previous, next, snapshot });

      return snapshot;
    },
  };
};
