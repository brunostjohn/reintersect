import type { FocusCells, FocusRowItem } from "@/components/circleChat/machine/focusDepth";
import type { ChatFocus, ChatFocusSource } from "@/components/circleChat/machine/types";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSharedValue } from "react-native-reanimated";
import {
  FOCUS_RETURN_SETTLE_MS,
  focusCells,
  NO_FOCUS_CELLS,
  returningCells,
} from "@/components/circleChat/machine/focusDepth";
import { captureMobileEvent } from "@/lib/analytics";

const NO_CONVERSATIONS: ReadonlyArray<string> = [];

interface AppLogFocusOptions {
  readonly teamId: string;
  readonly order: ReadonlyArray<FocusRowItem>;
}

export const useAppLogFocus = ({ teamId, order }: AppLogFocusOptions): ChatFocus => {
  const [focused, setFocused] = useState<ReadonlyArray<string>>(NO_CONVERSATIONS);
  const cells = useSharedValue<FocusCells>(NO_FOCUS_CELLS);
  const shown = useRef<FocusCells>(NO_FOCUS_CELLS);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(focused);
  const [listeners] = useState(() => new Set<() => void>());

  useLayoutEffect(() => {
    latest.current = focused;
    for (const listener of listeners) listener();
  }, [focused, listeners]);

  const orderKey = order.map(({ key, conversationId }) => `${key}:${conversationId}`).join("|");

  // biome-ignore lint/correctness/useExhaustiveDependencies: orderKey is the row order's identity; the order array is rebuilt on every render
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
  }, [cells, focused, orderKey]);

  useEffect(() => () => clearTimeout(settle.current), []);

  return useMemo(() => {
    const focus = (conversationIds: ReadonlyArray<string>, via: ChatFocusSource) => {
      setFocused(conversationIds.length === 0 ? NO_CONVERSATIONS : conversationIds);

      if (conversationIds.length > 0) {
        captureMobileEvent("circle_chat_focus_used", { target_circle_id: teamId, via });
      }
    };

    return {
      focusedConversationIds: focused,
      cells,
      subscribe: (listener: () => void) => {
        listeners.add(listener);

        return () => {
          listeners.delete(listener);
        };
      },
      snapshot: () => latest.current,
      focus,
      toggle: (conversationId: string, via: ChatFocusSource) => {
        const only = focused.length === 1 && focused[0] === conversationId;

        focus(only ? NO_CONVERSATIONS : [conversationId], via);
      },
      clear: () => setFocused(NO_CONVERSATIONS),
      isDimmed: (conversationId: string | null) =>
        focused.length > 0 && (conversationId === null || !focused.includes(conversationId)),
    };
  }, [cells, focused, listeners, teamId]);
};
