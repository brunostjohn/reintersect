import { m } from "@reintersect/copy/messages";
import { cn, Skeleton } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { useShownAfter } from "./useShownAfter";

const SKELETON_DELAY_MS = 500;
const MEMBER_ROWS = ["w-3/5", "w-2/5", "w-1/2"];

export const CircleAboutSkeleton = () => {
  const shown = useShownAfter(SKELETON_DELAY_MS);

  return (
    <View
      accessible
      accessibilityLabel={m.common_status_loading()}
      className="gap-6"
      style={{ opacity: shown ? 1 : 0 }}
    >
      <View className="gap-2">
        <View className="flex-row items-center gap-2.5">
          <View className="size-9 shrink-0 items-center justify-center">
            <Skeleton className="size-7 rounded-md" />
          </View>
          <View className="min-w-0 flex-1">
            <View className="h-5 justify-center">
              <Skeleton className="h-3.5 w-32" />
            </View>
            <View className="mt-0.5 h-4 justify-center">
              <Skeleton className="h-3 w-14" />
            </View>
          </View>
        </View>
        <Skeleton className="h-3 w-4/5" />
        <Skeleton className="h-3 w-3/5" />
      </View>
      <View className="gap-3">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </View>
      <View className="gap-3">
        <Skeleton className="h-3 w-16" />
        {MEMBER_ROWS.map((width) => (
          <View key={width} className="flex-row items-center gap-2.5">
            <Skeleton className="size-6 shrink-0 rounded-full" />
            <Skeleton className={cn("h-3", width)} />
          </View>
        ))}
      </View>
    </View>
  );
};
