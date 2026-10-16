import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { View } from "react-native";

export const FooterNode = ({ children }: NodeRendererProps) => (
  <View className="min-w-0">{children}</View>
);

export const DividerNode = () => <View className="border-border/70 border-t" />;
