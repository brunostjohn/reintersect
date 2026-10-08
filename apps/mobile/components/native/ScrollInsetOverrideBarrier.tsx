import { View } from "react-native";

export const ScrollInsetOverrideBarrier = () => (
  <View collapsable={false} pointerEvents="none" style={{ height: 0, position: "absolute" }} />
);
