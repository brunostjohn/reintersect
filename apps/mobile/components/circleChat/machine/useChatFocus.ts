import type { ChatRow } from "@/components/chat/model/types";
import type { FocusCells } from "./focusDepth";
import type { ChatFocus, ChatFocusSource } from "./types";
import { Array } from "effect";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSharedValue } from "react-native-reanimated";
import { chatRowConversationId, chatRowKey } from "@/components/chat/model/chatGrouping";
import { captureMobileEvent } from "@/lib/analytics";
import { FOCUS_RETURN_SETTLE_MS, focusCells, NO_FOCUS_CELLS, returningCells } from "./focusDepth";

interface ChatFocusOptions {
  readonly teamId: string;
  readonly rows: ReadonlyArray<ChatRow>;
}

interface FocusStoreState {
  focused: ReadonlyArray<string>;
}

const NO_CONVERSATIONS: ReadonlyArray<string> = [];

const sameConversations = (first: ReadonlyArray<string>, second: ReadonlyArray<string>) =>
  first.length === second.length && Array.every(first, (id, index) => second[index] === id);

const createFocusStore = () => {
  const state: FocusStoreState = { focused: NO_CONVERSATIONS };
  const listeners = new Set<() => void>();

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => state.focused,
    set: (conversationIds: ReadonlyArray<string>) => {
      if (sameConversations(state.focused, conversationIds)) return;

      state.focused = conversationIds.length === 0 ? NO_CONVERSATIONS : conversationIds;
      for (const listener of listeners) listener();
    },
  };
};

export const useChatFocus = ({ teamId, rows }: ChatFocusOptions): ChatFocus => {
  const [store] = useState(createFocusStore);
  const focused = useSyncExternalStore(store.subscribe, store.snapshot);
  const cells = useSharedValue<FocusCells>(NO_FOCUS_CELLS);
  const shown = useRef<FocusCells>(NO_FOCUS_CELLS);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const circle = useRef(teamId);
  const order = useMemo(
    () =>
      Array.map(rows, (row) => ({
        key: chatRowKey(row),
        conversationId: chatRowConversationId(row),
      })),
    [rows],
  );

  useLayoutEffect(() => {
    circle.current = teamId;
    store.set(NO_CONVERSATIONS);
  }, [store, teamId]);

  useLayoutEffect(() => {
    if (focused.length > 0) {
      clearTimeout(settle.current);
      shown.current = focusCells({ order, focused });
      cells.set(shown.current);
      return;
    }
    if (shown.current === NO_FOCUS_CELLS) return;

    cells.set(returningCells(shown.current));
    shown.current = NO_FOCUS_CELLS;
    settle.current = setTimeout(() => cells.set(NO_FOCUS_CELLS), FOCUS_RETURN_SETTLE_MS);
  }, [cells, focused, order]);

  useEffect(() => () => clearTimeout(settle.current), []);

  const actions = useMemo(() => {
    const focus = (conversationIds: ReadonlyArray<string>, via: ChatFocusSource) => {
      store.set(conversationIds);

      if (conversationIds.length > 0) {
        captureMobileEvent("circle_chat_focus_used", { target_circle_id: circle.current, via });
      }
    };

    return {
      subscribe: store.subscribe,
      snapshot: store.snapshot,
      focus,
      toggle: (conversationId: string, via: ChatFocusSource) => {
        const current = store.snapshot();
        const only = current.length === 1 && current[0] === conversationId;

        focus(only ? NO_CONVERSATIONS : [conversationId], via);
      },
      clear: () => store.set(NO_CONVERSATIONS),
      isDimmed: (conversationId: string | null) => {
        const current = store.snapshot();

        return current.length > 0 && (conversationId === null || !current.includes(conversationId));
      },
    };
  }, [store]);

  return useMemo(
    () => ({ ...actions, cells, focusedConversationIds: focused }),
    [actions, cells, focused],
  );
};

export const useFocusedConversations = (focus: Pick<ChatFocus, "subscribe" | "snapshot">) =>
  useSyncExternalStore(focus.subscribe, focus.snapshot);

export const useConversationFocused = (
  focus: Pick<ChatFocus, "subscribe" | "snapshot">,
  conversationId: string,
) => useSyncExternalStore(focus.subscribe, () => focus.snapshot().includes(conversationId));
