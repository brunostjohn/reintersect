import { useEffect, useState } from "react";
import { Keyboard, LayoutAnimation, TextInput } from "react-native";

const LATE_FOCUS_MS = 150;

const focusedInScreen = () => TextInput.State.currentlyFocusedInput() !== null;

const animateLift = (duration: number) =>
  LayoutAnimation.configureNext(
    LayoutAnimation.create(duration, LayoutAnimation.Types.keyboard, "opacity"),
  );

export const useInScreenKeyboard = () => {
  const [inScreen, setInScreen] = useState(false);

  useEffect(() => {
    const pending = { frame: 0, lifted: false };
    const settle = (duration: number) => {
      if (pending.lifted || !focusedInScreen()) return;
      pending.lifted = true;
      animateLift(duration);
      setInScreen(true);
    };
    const willShow = Keyboard.addListener("keyboardWillShow", ({ duration }) => {
      cancelAnimationFrame(pending.frame);
      pending.lifted = focusedInScreen();
      setInScreen(pending.lifted);
      pending.frame = requestAnimationFrame(() => settle(duration));
    });
    const didShow = Keyboard.addListener("keyboardDidShow", () => settle(LATE_FOCUS_MS));
    const willHide = Keyboard.addListener("keyboardWillHide", () => {
      cancelAnimationFrame(pending.frame);
      pending.lifted = false;
      setInScreen(false);
    });

    return () => {
      cancelAnimationFrame(pending.frame);
      willShow.remove();
      didShow.remove();
      willHide.remove();
    };
  }, []);

  return inScreen;
};
