import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { useEffect, useRef, useState } from "react";

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

const MOMENTUM_GRACE_MS = 150;

const stillAfterDrag = ({ nativeEvent: { velocity } }: ScrollEvent) =>
  velocity === undefined || (velocity.x === 0 && velocity.y === 0);

export const useScrollCalm = () => {
  const [moving, setMoving] = useState(false);
  const grace = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (grace.current !== null) clearTimeout(grace.current);
    },
    [],
  );

  const settleWith = (next: boolean) => {
    if (grace.current !== null) clearTimeout(grace.current);

    grace.current = null;
    setMoving(next);
  };

  return {
    calm: !moving,
    calmHandlers: {
      onScrollBeginDrag: () => settleWith(true),
      onMomentumScrollBegin: () => settleWith(true),
      onScrollEndDrag: (event: ScrollEvent) => {
        if (stillAfterDrag(event)) {
          settleWith(false);
          return;
        }
        if (grace.current !== null) clearTimeout(grace.current);

        grace.current = setTimeout(() => settleWith(false), MOMENTUM_GRACE_MS);
      },
      onMomentumScrollEnd: () => settleWith(false),
    },
  };
};
