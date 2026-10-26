import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";

export type SourceLoad = "unknown" | "cached" | "complete" | "error";

export const sourceNoteOf = (
  type: SourceLoad,
  unavailable: () => string = m.activity_source_unavailable,
) => {
  if (type === "error") return m.activity_source_failed();

  return type === "complete" ? unavailable() : null;
};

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
