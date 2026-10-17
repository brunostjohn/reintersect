import type { SharedValue } from "react-native-reanimated";
import { useDerivedValue } from "react-native-reanimated";

export interface ScrollRevealProgressOptions {
  readonly offset: SharedValue<number>;
  readonly start: number | undefined;
  readonly distance: number;
}

export const scrollRevealProgress = (offset: number, start: number, distance: number) => {
  "worklet";
  if (distance <= 0) return offset >= start ? 1 : 0;

  return Math.min(Math.max((offset - start) / distance, 0), 1);
};

export const useScrollRevealProgress = ({ offset, start, distance }: ScrollRevealProgressOptions) =>
  useDerivedValue(
    () => (start === undefined ? 0 : scrollRevealProgress(offset.get(), start, distance)),
    [offset, start, distance],
  );
