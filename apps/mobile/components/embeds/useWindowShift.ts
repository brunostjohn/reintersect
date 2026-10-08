import type { RefObject } from "react";
import type { View } from "react-native";
import { useEffect, useRef, useState } from "react";

const CHECK_INTERVAL_MS = 500;
const SETTLE_WINDOW_MS = 10_000;
const SHIFT_THRESHOLD = 1;

export const useWindowShift = (ref: RefObject<View | null>, active: boolean) => {
  const [shifts, setShifts] = useState(0);
  const lastY = useRef<number | null>(null);

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      ref.current?.measureInWindow((_x, y) => {
        const previous = lastY.current;
        lastY.current = y;
        if (previous !== null && Math.abs(previous - y) > SHIFT_THRESHOLD) {
          setShifts((count) => count + 1);
        }
      });
    }, CHECK_INTERVAL_MS);
    const stop = setTimeout(() => clearInterval(timer), SETTLE_WINDOW_MS);

    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [ref, active]);

  return shifts;
};
