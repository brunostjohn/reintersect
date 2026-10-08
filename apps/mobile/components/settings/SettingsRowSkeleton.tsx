import { Skeleton } from "@reintersect/ui-react-native";
import { View } from "react-native";

export const SettingsRowSkeleton = () => (
  <View className="flex-row items-center gap-3 px-4 py-3">
    <Skeleton className="size-9 rounded-full" />
    <View className="gap-1.5">
      <Skeleton className="h-4 w-32 rounded-md" />
      <Skeleton className="h-3 w-44 rounded-md" />
    </View>
  </View>
);
