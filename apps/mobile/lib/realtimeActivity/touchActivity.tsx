import type { ReactNode } from "react";
import { View } from "react-native";
import { useRealtimeActivityStore } from "./context";

export const TouchActivityTracker = ({ children }: { children: ReactNode }) => {
  const store = useRealtimeActivityStore();

  return (
    <View
      className="flex-1"
      onStartShouldSetResponderCapture={() => {
        store?.markActivity();
        return false;
      }}
    >
      {children}
    </View>
  );
};
