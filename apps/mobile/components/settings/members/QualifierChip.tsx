import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";

export const QualifierChip = ({ label }: { label: string }) => (
  <View className="h-4 shrink-0 justify-center rounded-full border border-border px-1.5">
    <Text className="font-medium text-[11px] text-muted-foreground leading-[14px]">{label}</Text>
  </View>
);
