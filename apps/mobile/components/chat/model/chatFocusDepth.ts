import { Array, Option } from "effect";

export const FOCUS_DEPTH_MAX = 5;

export type ChatFocusSide = "above" | "below";

export interface ChatFocusDepth {
  readonly depth: number;
  readonly side: ChatFocusSide | null;
}

const FOCUSED: ChatFocusDepth = { depth: 0, side: null };

const stepsSinceFocused = (focusedAt: ReadonlyArray<boolean>) =>
  Array.scan(focusedAt, Option.none<number>(), (steps, focused) =>
    focused ? Option.some(0) : Option.map(steps, (count) => count + 1),
  ).slice(1);

const sideOf = (up: number, down: number): ChatFocusSide | null => {
  if (up < down) return "below";
  if (down < up) return "above";

  return null;
};

export const focusDepths = (focusedAt: ReadonlyArray<boolean>) => {
  const fromAbove = stepsSinceFocused(focusedAt);
  const fromBelow = Array.reverse(stepsSinceFocused(Array.reverse(focusedAt)));
  const far = () => Number.POSITIVE_INFINITY;

  return Array.map(focusedAt, (focused, index): ChatFocusDepth => {
    if (focused) return FOCUSED;

    const up = Option.getOrElse(fromAbove[index] ?? Option.none(), far);
    const down = Option.getOrElse(fromBelow[index] ?? Option.none(), far);

    return { depth: Math.min(up, down, FOCUS_DEPTH_MAX), side: sideOf(up, down) };
  });
};
