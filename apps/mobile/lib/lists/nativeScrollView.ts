import type { LegendListRef } from "@legendapp/list/react-native";
import type { ScrollView } from "react-native";

export const nativeScrollView = (list: LegendListRef | null) =>
  list?.getNativeScrollRef() as ScrollView | undefined;
