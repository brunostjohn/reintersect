import type { ReactNode } from "react";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";

export interface AgentSuggestionHeadingProps {
  title: string;
  trailing?: ReactNode;
}

export const AgentSuggestionHeading = ({ title, trailing }: AgentSuggestionHeadingProps) => (
  <View className="min-h-8 flex-row items-center justify-between gap-4 px-1">
    <Text accessibilityRole="header" className="font-medium text-footnote text-muted-foreground">
      {title}
    </Text>
    {trailing}
  </View>
);
