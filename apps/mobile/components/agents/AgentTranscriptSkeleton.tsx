import { m } from "@reintersect/copy/messages";
import { cn, Skeleton } from "@reintersect/ui-react-native";
import { useHeaderHeight } from "expo-router/react-navigation";
import { View } from "react-native";

const SKELETON_TURNS = [0, 1];

interface AgentTranscriptSkeletonProps {
  glass?: boolean;
}

export const AgentTranscriptSkeleton = ({ glass = false }: AgentTranscriptSkeletonProps) => {
  const tone = glass ? "bg-foreground/10" : undefined;

  return (
    <View
      testID="agentTranscriptSkeleton"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={m.common_status_loading()}
      className="gap-12 py-4"
    >
      {SKELETON_TURNS.map((turn) => (
        <View key={turn} className="gap-8">
          <Skeleton className={cn("ml-auto h-11 w-3/5 rounded-3xl", tone)} />
          <View className="gap-3">
            <Skeleton className={cn("h-4 w-4/5", tone)} />
            <Skeleton className={cn("h-4 w-full", tone)} />
            <Skeleton className={cn("h-4 w-2/3", tone)} />
          </View>
        </View>
      ))}
    </View>
  );
};

export const AgentScreenSkeleton = () => {
  const headerHeight = useHeaderHeight();

  return (
    <View className="flex-1 bg-background px-4" style={{ paddingTop: headerHeight + 12 }}>
      <AgentTranscriptSkeleton />
    </View>
  );
};
