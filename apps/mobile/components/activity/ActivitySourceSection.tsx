import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";

export interface ActivitySourceSectionProps {
  readonly note: string | null;
  readonly children?: ReactNode;
}

export const ActivitySourceSection = ({ note, children }: ActivitySourceSectionProps) => (
  <View testID="activitySource" className="gap-2">
    <Text
      accessibilityRole="header"
      className="font-semibold text-muted-foreground text-xs uppercase leading-6"
    >
      {m.activity_source_heading()}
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
