import { Skeleton } from "@reintersect/ui-react-native";
import { View } from "react-native";

export const MessageGroupSkeleton = () => (
  <View className="flex-row gap-3 px-4 pt-3 pb-1">
    <Skeleton className="size-8 rounded-full" />
    <View className="flex-1 gap-1.5 pt-0.5">
      <View className="flex-row items-center gap-1.5">
        <Skeleton className="h-3.5 w-24 rounded-full" />
        <Skeleton className="h-3 w-10 rounded-full" />
      </View>
      <Skeleton className="h-4 w-3/5 rounded-full" />
      <Skeleton className="h-4 w-2/5 rounded-full" />
    </View>
  </View>
);
