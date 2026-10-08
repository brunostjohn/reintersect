import type { ReactNode } from "react";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";

export interface SearchSectionProps {
  title: string;
  trailing?: ReactNode;
  children: ReactNode;
  testID?: string;
}

export const SearchSection = ({ title, trailing, children, testID }: SearchSectionProps) => (
  <View testID={testID} className="pt-5">
    <View className="min-h-7 flex-row items-end gap-2 px-4 pb-1.5">
      <Text
        accessibilityRole="header"
        className="flex-1 font-semibold text-footnote text-muted-foreground uppercase"
      >
        {title}
      </Text>
      {trailing}
    </View>
    {children}
  </View>
);
