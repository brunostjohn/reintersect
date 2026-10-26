import type { ReactNode } from "react";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";

export interface ActivitySourceSectionProps {
  readonly label: string;
  readonly note: string | null;
  readonly children?: ReactNode;
}

export const ActivitySourceSection = ({ label, note, children }: ActivitySourceSectionProps) => (
  <View testID="activitySource" className="gap-2 pt-6">
    <Text accessibilityRole="header" className="font-medium text-[13px] text-muted-foreground">
      {label}
    </Text>
    {note === null ? (
      children
    ) : (
      <Text testID="activitySourceNote" className="text-[13px] text-muted-foreground">
        {note}
      </Text>
    )}
  </View>
);
