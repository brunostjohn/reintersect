import { Skeleton } from "@reintersect/ui-react-native";
import { View } from "react-native";

export const PostPreviewSkeleton = () => (
  <View className="px-4 pt-5 pb-4">
    <View className="flex-row items-center gap-3">
      <Skeleton className="size-9 rounded-full" />
      <View className="gap-1.5">
        <Skeleton className="h-3.5 w-40 rounded-md" />
        <Skeleton className="h-3 w-24 rounded-md" />
      </View>
    </View>
    <Skeleton className="mt-3 h-[18px] w-3/4 rounded-md" />
    <Skeleton className="mt-2.5 h-3.5 w-full rounded-md" />
    <Skeleton className="mt-2 h-3.5 w-11/12 rounded-md" />
    <Skeleton className="mt-2 h-3.5 w-2/3 rounded-md" />
  </View>
);

export const ReplySkeleton = () => (
  <View
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    className="px-3 py-1.5"
  >
    <View className="gap-1.5 rounded-3xl border border-border bg-muted/50 py-2.5">
      <View className="flex-row items-center gap-2 px-3">
        <Skeleton className="size-6 rounded-full" />
        <Skeleton className="h-3.5 w-24 rounded-md" />
        <Skeleton className="h-3 w-12 rounded-md" />
      </View>
      <View className="my-0.5 px-3">
        <Skeleton className="h-4 w-full rounded-md" />
        <Skeleton className="mt-2 h-4 w-full rounded-md" />
        <Skeleton className="mt-2 h-4 w-4/5 rounded-md" />
      </View>
      <View className="min-h-7 flex-row items-center px-3">
        <Skeleton className="size-7 rounded-md" />
      </View>
    </View>
  </View>
);

export const PostBlockSkeleton = () => (
  <View
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    className="px-4 pt-4 pb-3"
  >
    <View className="flex-row items-center gap-2">
      <Skeleton className="h-4 w-24 rounded-md" />
      <Skeleton className="h-4 w-40 rounded-md" />
    </View>
    <View className="mt-4 gap-6">
      <View className="flex-row items-center gap-2">
        <Skeleton className="size-8 rounded-full" />
        <View className="gap-1">
          <Skeleton className="h-3.5 w-28 rounded-md" />
          <Skeleton className="h-3 w-16 rounded-md" />
        </View>
        <Skeleton className="ml-auto h-3.5 w-24 rounded-md" />
      </View>
      <Skeleton className="h-8 w-4/5 rounded-md" />
      <View>
        <Skeleton className="h-4 w-full rounded-md" />
        <Skeleton className="mt-2.5 h-4 w-11/12 rounded-md" />
        <Skeleton className="mt-2.5 h-4 w-2/3 rounded-md" />
      </View>
    </View>
  </View>
);
