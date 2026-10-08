import type { RefObject } from "react";
import type { View } from "react-native";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Platform } from "react-native";

const measureOffsetInWindow = (
  rootRef: RefObject<View | null>,
  setOffset: (offset: number) => void,
) => {
  rootRef.current?.measureInWindow((_x, y) => {
    if (Number.isFinite(y)) setOffset(y);
  });
};

export const useModalKeyboardOffset = () => {
  const rootRef = useRef<View>(null);
  const [keyboardVerticalOffset, setKeyboardVerticalOffset] = useState(0);
  const [keyboardShown, setKeyboardShown] = useState(false);

  const measureOffset = () => measureOffsetInWindow(rootRef, setKeyboardVerticalOffset);

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => {
        measureOffsetInWindow(rootRef, setKeyboardVerticalOffset);
        setKeyboardShown(true);
      },
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboardShown(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return { keyboardShown, keyboardVerticalOffset, measureOffset, rootRef };
};
