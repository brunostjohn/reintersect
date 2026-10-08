import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform } from "react-native";

export interface KeyboardScreenProps {
  children: ReactNode;
  keyboardVerticalOffset?: number;
}

export const KeyboardScreen = ({ children, keyboardVerticalOffset }: KeyboardScreenProps) => (
  <KeyboardAvoidingView
    behavior={Platform.OS === "ios" ? "padding" : undefined}
    keyboardVerticalOffset={keyboardVerticalOffset}
    className="flex-1"
  >
    {children}
  </KeyboardAvoidingView>
);
