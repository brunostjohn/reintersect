import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";

export interface AboutSectionHeaderProps {
  label: string;
  count?: number;
  capped?: boolean;
  testID?: string;
}

export const AboutSectionHeader = ({
  label,
  count,
  capped = false,
  testID,
}: AboutSectionHeaderProps) => (
  <View className="h-6 flex-row items-center gap-2" testID={testID}>
    <Text
      accessibilityRole="header"
      className="font-semibold text-muted-foreground text-xs uppercase"
    >
      {label}
    </Text>
    {count !== undefined && count > 0 ? (
      <Text className="text-muted-foreground text-xs tabular-nums">
        {capped ? m.common_counts_capped({ count }) : String(count)}
      </Text>
    ) : null}
  </View>
);

export interface AboutSectionProps extends AboutSectionHeaderProps {
  children: ReactNode;
}

export const AboutSection = ({ label, count, capped, testID, children }: AboutSectionProps) => (
  <View className="gap-1" testID={testID}>
    <AboutSectionHeader label={label} count={count} capped={capped} />
    {children}
  </View>
);
