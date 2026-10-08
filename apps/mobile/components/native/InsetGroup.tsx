import type { ReactNode } from "react";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";

export interface InsetGroupProps {
  header?: string;
  footer?: string;
  children: ReactNode;
  className?: string;
  testID?: string;
}

export const InsetGroup = ({ header, footer, children, className, testID }: InsetGroupProps) => (
  <View testID={testID} className={cn("mx-4 mt-8", className)}>
    {header === undefined ? null : (
      <Text accessibilityRole="header" className="mb-3 font-medium text-[15px] leading-5">
        {header}
      </Text>
    )}
    <View className="overflow-hidden rounded-xl border border-border">{children}</View>
    {footer === undefined ? null : (
      <Text className="mt-2 text-muted-foreground text-sm">{footer}</Text>
    )}
  </View>
);
