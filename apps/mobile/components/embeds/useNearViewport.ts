import { useEffect, useRef, useState } from "react";
import { useWindowDimensions, type View } from "react-native";

const CHECK_INTERVAL_MS = 600;
const LOOKAHEAD_SCREENS = 1.5;

export const useNearViewport = () => {
  const ref = useRef<View>(null);
  const { height: screenHeight } = useWindowDimensions();
  const [near, setNear] = useState(false);

  const check = () => {
    ref.current?.measureInWindow((_x, y, _width, height) => {
      if (height > 0 && y < screenHeight * LOOKAHEAD_SCREENS && y + height > -screenHeight) {
        setNear(true);
      }
    });
  };

  useEffect(() => {
    if (near) return;
    const timer = setInterval(check, CHECK_INTERVAL_MS);
    return () => clearInterval(timer);
  });

  return { ref, near, onLayout: check };
};
