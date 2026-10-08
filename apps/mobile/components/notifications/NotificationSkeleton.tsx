import { Skeleton } from "@reintersect/ui-react-native";
import { View } from "react-native";

const SKELETON_ROWS = [0, 1, 2, 3, 4];

export const NotificationSkeleton = () => (
  <View testID="notificationSkeleton" accessibilityElementsHidden>
    <View className="min-h-11 justify-center px-4 pt-1">
      <Skeleton className="h-5 w-20 rounded-md" />
    </View>
    {SKELETON_ROWS.map((index) => (
      <View key={index} className="flex-row items-start gap-3 px-4 py-2.5">
        <Skeleton className="size-10 rounded-full" />
        <View className="flex-1 gap-1.5 pt-1">
          <View className="flex-row items-center gap-3">
            <Skeleton className="h-4 flex-1 rounded-md" />
            <Skeleton className="h-3 w-8 rounded-md" />
          </View>
          <Skeleton className="h-3.5 w-11/12 rounded-md" />
          <Skeleton className="h-3.5 w-3/5 rounded-md" />
        </View>
      </View>
    ))}
  </View>
);
